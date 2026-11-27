// Recursos complementares do motor: vários credores (pré e pós), comparação com o cálculo do exequente,
// teto de RPV (Lei estadual 11.377/2003 e Lei estadual 17.205/2019) e código de verificação (SHA-256).

import { mesDe, mesBR, dataBR } from './datas.mjs';
import { calcularPre, calcularPos, VERSAO } from './calculo.mjs';

const arred = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const somaK = (l, k) => arred(l.reduce((s, x) => s + (x?.[k] ?? 0), 0));
function garantir(c, msg) { if (!c) throw new Error(msg); }

// ---------------------------------------------------------------------------
// Teto da RPV (obrigação de pequeno valor) do Estado de São Paulo, em UFESPs do ano da data-base da conta
// ---------------------------------------------------------------------------
export const TETO_RPV = [
  { de: '2003-04-15', ufesps: 1135.2885, lei: 'Lei estadual 11.377/2003' },
  { de: '2019-11-07', ufesps: 440.214851, lei: 'Lei estadual 17.205/2019' }
];
// Lei do teto: a vigente no trânsito em julgado da fase de conhecimento (Tema 792/STF: até 06/11/2019, Lei 11.377/2003;
// desde 07/11/2019, Lei 17.205/2019). Sem trânsito informado, usa a data-base. `dataLei` força outra data (renúncia, tese da APJ).
// UFESP: a do ano da data-base da conta (ou `dataUfesp`).
export function tetoRPV(dataBase, idx, { transito = null, dataLei = null, dataUfesp = null } = {}) {
  if (!dataBase) return null;
  const ref = dataLei ?? transito ?? dataBase;
  const base_lei = dataLei ? 'data da renúncia' : transito ? 'trânsito em julgado' : 'data-base (trânsito não informado)';
  const du = dataUfesp ?? dataBase;
  const regra = [...TETO_RPV].reverse().find((l) => ref >= l.de);
  if (!regra) return { lei: 'art. 87 do ADCT (antes da Lei estadual 11.377/2003)', ufesps: null, ufesp: null, ano: du.slice(0, 4), teto: null, base_lei };
  const mes = mesDe(du);
  const valores = idx.ufesp?.valores ?? {};
  const ufesp = valores[mes] ?? valores[`${du.slice(0, 4)}-01`] ?? null;
  return { lei: regra.lei, ufesps: regra.ufesps, ufesp, ano: du.slice(0, 4), teto: ufesp ? arred(ufesp * regra.ufesps) : null, base_lei, data_lei: ref };
}
export function avisoTetoRPV(teto, valor, requisitorio, quem = '') {
  if (!teto || !teto.teto) return null;
  const excede = valor > teto.teto + 0.004;
  const fmt = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const base = `Teto de RPV (${teto.lei}, pelo ${teto.base_lei ?? 'data-base'}: ${String(teto.ufesps).replace('.', ',')} UFESPs × UFESP de ${teto.ano}, ${fmt(teto.ufesp)}): ${fmt(teto.teto)}`;
  return { excede, alerta: excede && requisitorio === 'rpv',
    texto: excede ? `${quem}${quem ? ': ' : ''}valor requisitado de ${fmt(valor)} ULTRAPASSA o teto de RPV. ${base}.${requisitorio === 'rpv' ? ' Verifique a renúncia ao excedente ou a expedição de precatório.' : ''}` : `${quem}${quem ? ': ' : ''}${base}; valor requisitado de ${fmt(valor)} dentro do teto.` };
}

// ---------------------------------------------------------------------------
// Vários credores
// ---------------------------------------------------------------------------
const NOMES_RET = { spprev: 'SPPREV', ipesp: 'IPESP', iamspe: 'IAMSPE', cbpm: 'CBPM' };
function retencoesDe(r) {
  const out = {};
  for (const c of r.contribuicoes ?? []) out[c.tipo] = arred((out[c.tipo] ?? 0) + c.total);
  for (const d of r.deducoes ?? []) out[d.tipo] = arred((out[d.tipo] ?? 0) + d.total);
  return out;
}
function resumoCredorPre(nome, r) {
  const t = r.totais;
  return { nome, principal: t.principal, juros_corrigidos: t.juros_corrigidos, juros_adicionados: t.juros_adicionados, juros: t.juros,
    juros_pct: t.principal ? (t.juros_adicionados / t.principal) * 100 : 0, condenacao: t.condenacao, retencoes: retencoesDe(r), descontos: t.descontos, liquido: t.liquido_credor };
}

export function calcularPreMulti(e, idx) {
  const cs = e.credores ?? [];
  garantir(cs.length, 'Informe ao menos um credor.');
  const base = { ...e }; delete base.credores;
  const credores = cs.map((c, i) => {
    const nome = c.nome || `Credor ${i + 1}`;
    try {
      const r = calcularPre({ ...base, verbas: c.verbas ?? [], contribuicoes: c.contribuicoes ?? base.contribuicoes,
        termo_inicial_juros: c.termo_inicial_juros ?? base.termo_inicial_juros, custas: [], despesas: [], honorarios: [] }, idx);
      return { nome, documento: c.documento ?? null, resultado: r };
    } catch (err) { throw new Error(`${nome}: ${err.message}`); }
  });
  // Custas, despesas e honorários do processo (base dos honorários = soma das condenações)
  const baseHon = credores.reduce((s, c) => s + c.resultado.creditos.filter((x) => x.base_honorarios).reduce((a, x) => a + x.total, 0), 0);
  const temAcess = (base.custas ?? []).length || (base.despesas ?? []).length || (base.honorarios ?? []).some((h) => h && h.criterio && h.criterio !== 'nenhum');
  const acess = temAcess ? calcularPre({ ...base, verbas: [], base_honorarios_externa: baseHon }, idx) : null;
  const resumo = credores.map((c) => resumoCredorPre(c.nome, c.resultado));
  const ret = {};
  for (const r of resumo) for (const [k, v] of Object.entries(r.retencoes)) ret[k] = arred((ret[k] ?? 0) + v);
  const totais = {
    principal: somaK(resumo, 'principal'), juros_corrigidos: somaK(resumo, 'juros_corrigidos'), juros_adicionados: somaK(resumo, 'juros_adicionados'),
    juros: somaK(resumo, 'juros'), condenacao: somaK(resumo, 'condenacao'), descontos: somaK(resumo, 'descontos'), liquido_credor: somaK(resumo, 'liquido'),
    custas: acess ? acess.totais.custas : 0, despesas: acess ? acess.totais.despesas : 0, honorarios: acess ? acess.totais.honorarios : 0, retencoes: ret
  };
  totais.contribuicoes = arred(credores.reduce((s, c) => s + c.resultado.totais.contribuicoes, 0));
  totais.descontos_informados = arred(credores.reduce((s, c) => s + c.resultado.totais.descontos_informados, 0));
  totais.geral = arred(totais.condenacao + totais.custas + totais.despesas + totais.honorarios);
  const p = credores[0].resultado;
  const avisos = [...new Set(credores.flatMap((c) => c.resultado.avisos.map((a) => (credores.length > 1 && !a.startsWith('Termo') ? a : a))))];
  return { ...p, multi: true, credores, resumo_credores: resumo, itens: [], grupos: [], creditos: [], deducoes: [], contribuicoes: [],
    custas: acess?.custas ?? [], despesas: acess?.despesas ?? [], honorarios: acess?.honorarios ?? [], totais, avisos: [...avisos, ...(acess?.avisos ?? [])] };
}

export function calcularPosMulti(e, idx) {
  const cs = e.credores ?? [];
  garantir(cs.length, 'Informe ao menos um credor.');
  const base = { ...e }; delete base.credores;
  const credores = cs.map((c, i) => {
    const nome = c.nome || `Credor ${i + 1}`;
    try {
      const r = calcularPos({ ...base, valores: c.valores ?? [], rra_meses: c.rra_meses ?? base.rra_meses, pagamentos: c.pagamentos ?? [], renuncia: c.renuncia ?? base.renuncia }, idx);
      return { nome, documento: c.documento ?? null, resultado: r };
    } catch (err) { throw new Error(`${nome}: ${err.message}`); }
  });
  const totalOriginal = credores.reduce((s, c) => s + c.resultado.valores_originais.requisitado, 0);
  const totalAtual = credores.reduce((s, c) => s + c.resultado.totais.total_atualizado, 0);
  for (const c of credores) {
    c.percentual = totalOriginal ? (c.resultado.valores_originais.requisitado / totalOriginal) * 100 : 0;
    c.percentual_atualizado = totalAtual ? (c.resultado.totais.total_atualizado / totalAtual) * 100 : 0;
  }
  const chaves = ['principal', 'juros_corrigidos', 'juros_adicionados', 'juros', 'requisitado', 'deducoes', 'irrf', 'patronal', 'total_atualizado', 'total_pago'];
  const totais = Object.fromEntries(chaves.map((k) => [k, arred(credores.reduce((s, c) => s + (c.resultado.totais[k] ?? 0), 0))]));
  totais.geral = totais.total_atualizado;
  const p = credores[0].resultado;
  const avisos = [];
  for (const c of credores) for (const a of c.resultado.avisos) avisos.push(credores.length > 1 ? `${c.nome}: ${a}` : a);
  return { ...p, multi: true, credores, itens: [], creditos: [], deducoes: [], patronais: [], irrf: null, pagamentos: [],
    valores_originais: { requisitado: arred(totalOriginal) }, totais, avisos: [...new Set(avisos)],
    teto_rpv: p.teto_rpv, alertas: credores.flatMap((c) => (c.resultado.alertas ?? []).map((a) => `${c.nome}: ${a}`)) };
}

// ---------------------------------------------------------------------------
// Comparação com o cálculo do exequente (excesso de execução)
// ---------------------------------------------------------------------------
const difX = (a, b) => (a == null || b == null ? null : arred(a - b));
const pctJ = (j, p) => (p ? (j / p) * 100 : null);
export function compararPre(e, idx) {
  const exe = e.exequente ?? {};
  const entrada = { ...e, fase: 'pre' }; delete entrada.exequente;
  const nosso = entrada.credores ? calcularPreMulti(entrada, idx) : calcularPre(entrada, idx);
  const nossos = nosso.multi ? nosso.credores.map((c) => ({ nome: c.nome, r: c.resultado })) : [{ nome: e.credor_nome || 'Credor', r: nosso }];
  const exCred = exe.credores ?? [];
  const linhas = nossos.map((c, i) => {
    const x = exCred.find((k) => k.nome && k.nome.trim().toLowerCase() === c.nome.trim().toLowerCase()) ?? exCred[i] ?? {};
    const t = c.r.totais;
    const n = { principal: t.principal, juros: t.juros, juros_pct: pctJ(t.juros_adicionados, t.principal), retencoes: t.descontos, total: t.condenacao, liquido: t.liquido_credor };
    const totalX = x.total ?? (x.principal != null && x.juros != null ? arred(x.principal + x.juros) : null);
    const ex = { principal: x.principal ?? null, juros: x.juros ?? null, juros_pct: x.juros_pct ?? (x.principal != null && x.juros != null ? pctJ(x.juros, x.principal) : null),
      retencoes: x.retencoes ?? null, total: totalX, liquido: totalX != null && x.retencoes != null ? arred(totalX - x.retencoes) : null };
    const d = { principal: difX(ex.principal, n.principal), juros: difX(ex.juros, n.juros), juros_pct: ex.juros_pct != null && n.juros_pct != null ? ex.juros_pct - n.juros_pct : null,
      retencoes: difX(ex.retencoes, n.retencoes), total: difX(ex.total, n.total), liquido: difX(ex.liquido, n.liquido) };
    // Por competência, quando o exequente informar as verbas
    let verbas = [];
    if (Array.isArray(x.verbas) && x.verbas.length) {
      const nossosItens = c.r.itens.filter((it) => it.classe === 'credito' && it.tipo !== 'juros');
      verbas = x.verbas.map((v) => {
        const espec = v.tipo ?? 'mensal';
        const its = nossosItens.filter((it) => it.competencia === v.competencia && (it.espec ?? 'mensal') === (espec === 'avulsa' ? 'avulsa' : espec));
        const np = its.length ? arred(its.reduce((s, it) => s + it.principal, 0)) : null;
        const nj = its.length ? arred(its.reduce((s, it) => s + it.juros_adicionados, 0)) : null;
        const tx = v.total ?? (v.principal != null && v.juros != null ? arred(v.principal + v.juros) : null);
        return { competencia: v.competencia, tipo: espec, rotulo: `${espec === 'decimo' ? '13º ' : espec === 'ferias' ? '1/3 férias ' : ''}${mesBR(v.competencia)}`,
          nosso: { principal: np, juros: nj, juros_pct: np ? pctJ(nj, np) : null, total: np != null ? arred(np + nj) : null },
          exequente: { principal: v.principal ?? null, juros: v.juros ?? null, juros_pct: v.juros_pct ?? (v.principal ? pctJ(v.juros ?? 0, v.principal) : null), total: tx },
          diferenca: { principal: difX(v.principal, np), juros: difX(v.juros, nj), total: difX(tx, np != null ? arred(np + nj) : null) } };
      });
    }
    return { nome: c.nome, nosso: n, exequente: ex, diferenca: d, excesso_pct: d.total != null && n.total ? (d.total / n.total) * 100 : null, verbas };
  });
  const acess = [['honorarios', 'Honorários'], ['custas', 'Custas'], ['despesas', 'Despesas']].map(([k, rot]) => {
    const nv = nosso.totais[k] ?? 0, xv = exe[k] ?? null;
    return { chave: k, rotulo: rot, nosso: nv, exequente: xv, diferenca: difX(xv, nv) };
  }).filter((a) => a.nosso || a.exequente != null);
  const soma = (k, lado) => (linhas.every((l) => l[lado][k] != null) ? arred(linhas.reduce((s, l) => s + l[lado][k], 0)) : null);
  const tot = {};
  for (const k of ['principal', 'juros', 'retencoes', 'total', 'liquido']) tot[k] = { nosso: soma(k, 'nosso'), exequente: soma(k, 'exequente') };
  for (const k of Object.keys(tot)) tot[k].diferenca = difX(tot[k].exequente, tot[k].nosso);
  tot.juros_pct = { nosso: pctJ(nosso.totais.juros_adicionados, nosso.totais.principal), exequente: tot.principal.exequente ? pctJ(tot.juros.exequente, tot.principal.exequente) : null };
  const geralN = arred(nosso.totais.geral);
  const geralX = tot.total.exequente != null ? arred(tot.total.exequente + acess.reduce((s, a) => s + (a.exequente ?? 0), 0)) : null;
  const excesso = difX(geralX, geralN);
  return {
    versao: VERSAO, fase: 'comparacao', data_calculo: nosso.data_calculo, atualizado_ate: nosso.atualizado_ate, indices_gerados_em: nosso.indices_gerados_em,
    tabela_nome: nosso.tabela_nome, tabela_resumo: nosso.tabela_resumo, juros_modelo_nome: nosso.juros_modelo_nome, termo_inicial_juros: nosso.termo_inicial_juros,
    nosso, linhas, acessorios: acess, totais: tot, geral: { nosso: geralN, exequente: geralX, excesso, excesso_pct: excesso != null && geralN ? (excesso / geralN) * 100 : null },
    situacao: excesso == null ? 'incompleto' : excesso > 0.004 ? 'excesso' : excesso < -0.004 ? 'a menor' : 'igual',
    exequente_fls: exe.fls ?? null, avisos: nosso.avisos
  };
}

// ---------------------------------------------------------------------------
// Código de verificação: SHA-256 dos dados de entrada e dos totais (integridade, não assinatura)
// ---------------------------------------------------------------------------
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256(texto) {
  const dados = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(texto) : Uint8Array.from(unescape(encodeURIComponent(texto)), (c) => c.charCodeAt(0));
  const len = dados.length, nb = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(nb); buf.set(dados); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(nb - 4, (len * 8) >>> 0); dv.setUint32(nb - 8, Math.floor(len / 0x20000000));
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < nb; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e2, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e2, 6) ^ rot(e2, 11) ^ rot(e2, 25)) + ((e2 & f) ^ (~e2 & g)) + K256[i] + w[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e2; e2 = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e2) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
}
// JSON com chaves em ordem (o mesmo cálculo gera sempre o mesmo código)
export function jsonCanonico(v) {
  if (Array.isArray(v)) return `[${v.map(jsonCanonico).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonCanonico(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
const totaisChave = (r) => {
  if (r.fase === 'comparacao') return r.geral;
  if (r.fase === 'simulacao' || r.fase === 'complementacao') return r.cenarios.map((c) => c.totais);
  return r.totais;
};
export function codigoVerificacao(entrada, r) {
  const ent = { ...entrada }; delete ent.identificacao_impressao;
  const hash = sha256(jsonCanonico({ motor: VERSAO, entrada: ent, totais: totaisChave(r) }));
  return { hash, codigo: hash.slice(0, 16).toUpperCase().match(/.{4}/g).join('-') };
}
export function textoQR(r) {
  const id = r.identificacao ?? {};
  const t = totaisChave(r);
  const total = t && !Array.isArray(t) ? (t.geral ?? t.nosso ?? t.total_atualizado) : null;
  return [`CEFAP ${r.codigo?.codigo ?? ''}`, id.processo ? `Proc. ${id.processo}` : null, `Data ${dataBR(r.data_calculo)}`,
    total != null ? `Total ${Number(total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null, `Motor ${r.versao}`].filter(Boolean).join(' | ');
}

// ---------------------------------------------------------------------------
// Demonstrativo de parte dos credores (selecionados ou um só): refaz os totais do subconjunto
// ---------------------------------------------------------------------------
export function filtrarCredores(r, nomes) {
  if (!r || !r.multi || !Array.isArray(nomes)) return r;
  const sel = r.credores.filter((c) => nomes.includes(c.nome));
  if (!sel.length || sel.length === r.credores.length) return r;
  const aviso = `Demonstrativo parcial: ${sel.length} de ${r.credores.length} credores (${sel.map((c) => c.nome).join('; ')}).`;
  if (r.fase === 'pre') {
    const resumo = r.resumo_credores.filter((c) => nomes.includes(c.nome));
    const ret = {};
    for (const c of resumo) for (const [k, v] of Object.entries(c.retencoes)) ret[k] = arred((ret[k] ?? 0) + v);
    const totais = {
      principal: somaK(resumo, 'principal'), juros_corrigidos: somaK(resumo, 'juros_corrigidos'), juros_adicionados: somaK(resumo, 'juros_adicionados'), juros: somaK(resumo, 'juros'),
      condenacao: somaK(resumo, 'condenacao'), descontos: somaK(resumo, 'descontos'), liquido_credor: somaK(resumo, 'liquido'), custas: 0, despesas: 0, honorarios: 0, retencoes: ret,
      contribuicoes: arred(sel.reduce((s, c) => s + c.resultado.totais.contribuicoes, 0)), descontos_informados: arred(sel.reduce((s, c) => s + c.resultado.totais.descontos_informados, 0))
    };
    totais.geral = totais.condenacao;
    return { ...r, credores: sel, resumo_credores: resumo, totais, custas: [], despesas: [], honorarios: [],
      avisos: [aviso + ' Custas, despesas e honorários do processo não incluídos.', ...r.avisos] };
  }
  if (r.fase === 'pos') {
    const chaves = ['principal', 'juros_corrigidos', 'juros_adicionados', 'juros', 'requisitado', 'deducoes', 'irrf', 'patronal', 'total_atualizado', 'total_pago'];
    const totais = Object.fromEntries(chaves.map((k) => [k, arred(sel.reduce((s, c) => s + (c.resultado.totais[k] ?? 0), 0))]));
    totais.geral = totais.total_atualizado;
    return { ...r, credores: sel, totais, valores_originais: { requisitado: arred(sel.reduce((s, c) => s + c.resultado.valores_originais.requisitado, 0)) },
      alertas: (r.alertas ?? []).filter((a) => sel.some((c) => a.startsWith(`${c.nome}:`))), avisos: [aviso + ' Percentuais em relação ao requisitório inteiro.', ...r.avisos] };
  }
  return r;
}
