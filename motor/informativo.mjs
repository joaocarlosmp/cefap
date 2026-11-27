// Informativo pós-requisitorial no formato dos demonstrativos de pagamento do sistema de requisitórios:
// conta requisitada, (opcional) atualizações intermediárias de índice, renúncia, depósitos (inclusive
// complementares) e estornos de IRRF. Cada seção é um instantâneo do mesmo cálculo numa data.

import { mesDe, somaMeses, dataBR } from './datas.mjs';
import { calcularPos } from './calculo.mjs';
import { codigoVerificacao } from './extras.mjs';

const infR2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const infDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const infFimMes = (m) => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(a, b, 0)).toISOString().slice(0, 10); };
const infIniMes = (m) => `${m}-01`;
const infAcessorio = (t) => ['honorarios', 'custas'].includes(t);

// Nome do indexador de um mês do cálculo, como nos demonstrativos
function infIndexador(d, tabela, selicModo) {
  const rot = d.rotulo || '';
  if (/Selic/i.test(rot) && !/graça/i.test(rot)) return `SELIC (Acumulado mensal ${selicModo === 'composta' ? 'composto' : 'simples'})`;
  if (/graça|EC 136/i.test(rot)) return 'Tabela IPCA-E';
  if (tabela === 'pos-ipcae-jul2009') return /TJSP/.test(rot) ? 'Tabela prática TJSP' : 'IPCA-E A PARTIR DE JULHO DE 2009';
  if (tabela === 'pos-ipcae-mar2015') return /Modulada/.test(rot) ? 'Tabela Modulada (TJSP)' : 'IPCA-E A PARTIR DE MARÇO DE 2015';
  const mapa = { 'IPCA-E (CNJ 303)': 'Tabela TJ CNJ303-2019-IPCA-E', 'Tabela EC 113 (TJSP)': 'Tabela EC113', 'Modulada (TJSP)': 'Tabela Modulada (TJSP)', 'Fazendas-TR (TJSP)': 'Tabela Fazendas - TR (TJSP)' };
  return mapa[rot] ?? rot;
}
const INF_COLUNA = { 'Tabela TJ CNJ303-2019-IPCA-E': 'cnj303', 'Tabela EC113': 'ec113', 'Tabela Modulada (TJSP)': 'modulada', 'Tabela Fazendas - TR (TJSP)': 'fazendas_tr', 'Tabela prática TJSP': 'cnj303' };

// Índice do indexador numa data (só para exibição): fatores do TJSP, índice IPCA-E da PGE, Selic simples acumulada
function infIndice(nome, data, idx) {
  const m = mesDe(data);
  const col = INF_COLUNA[nome];
  if (col) { const t = idx.tjsp?.[col]; return t?.fat?.[m] ?? t?.fatores_amostra?.[m] ?? null; }
  if (nome === 'Tabela IPCA-E') {
    const ind = idx.pge_ipcae_indice ?? {};
    if (ind[m] != null) return ind[m];
    const ks = Object.keys(ind).sort(); const s = idx.series?.ipcae ?? {};
    if (!ks.length) return null;
    let k = ks.at(-1), v = ind[k];
    if (m > k) { while (k < m) { if (s[k] == null) return null; v *= 1 + s[k] / 100; k = somaMeses(k, 1); } return infR2(v * 1e6) / 1e6; }
    k = ks[0]; v = ind[k];
    while (k > m) { const p = somaMeses(k, -1); if (s[p] == null) return null; v /= 1 + s[p] / 100; k = p; }
    return Math.round(v * 1e6) / 1e6;
  }
  if (/^SELIC \(Acumulado mensal simples\)/.test(nome)) {
    const b = idx.pge_selic_base ?? { mes: '2021-12', valor: 4.1613 }; const s = idx.series?.selic ?? {};
    let v = b.valor;
    if (m >= b.mes) for (let k = b.mes; k < m; k = somaMeses(k, 1)) v += (s[k] ?? 0) / 100;
    else for (let k = somaMeses(b.mes, -1); k >= m; k = somaMeses(k, -1)) v -= (s[k] ?? 0) / 100;
    return Math.round(v * 1e4) / 1e4;
  }
  return null;
}

// Segmentos de indexador (para os parâmetros e para as datas de conversão)
function infSegmentos(r, e) {
  const meses = r.detalhe.filter((d) => d.tipo === 'mes' && !d.parcial);
  const segs = [];
  const sp0 = r.periodo_suspensao;
  const sDe = sp0 ? mesDe(infDias(sp0.de, -1)) : null, sAte = sp0 ? mesDe(sp0.ate) : null;
  for (const d of meses) {
    const naGraca = sp0 && d.mes >= sDe && d.mes < sAte;
    const graca = naGraca || /graça/i.test(d.rotulo || '');
    const nome = graca ? 'Tabela IPCA-E' : infIndexador(d, r.tabela, r.selic_modo);
    const u = segs.at(-1);
    if (u && u.nome === nome) { u.ate_mes = d.mes; u.graca = u.graca && graca; } else segs.push({ nome, de_mes: d.mes, ate_mes: d.mes, graca });
  }
  // passo do mês m leva o valor de m para m+1: vale de 1º/(m+1) ao fim de m+1
  const fimCalc = infFimMes(mesDe(e.data_calculo));
  segs.forEach((s, i) => {
    s.de = i === 0 ? e.data_base : infIniMes(somaMeses(s.de_mes, 1));
    s.ate = i === segs.length - 1 ? fimCalc : infFimMes(somaMeses(s.ate_mes, 1));
  });
  // período de graça / prazo da RPV: datas exatas
  const sp = r.periodo_suspensao;
  segs.forEach((s, i) => {
    if (!s.graca || !sp) return;
    s.de = sp.de > e.data_base ? sp.de : s.de; s.ate = sp.ate < fimCalc ? sp.ate : s.ate;
    if (segs[i - 1]) segs[i - 1].ate = infDias(s.de, -1);
    if (segs[i + 1]) segs[i + 1].de = infDias(s.ate, 1);
  });
  return segs.filter((s) => s.de <= s.ate);
}

// Rubricas de um instantâneo, no formato dos demonstrativos (juros adicionados ao principal vão para a rubrica de juros)
function infRubricas(r) {
  const cred = r.creditos;
  const iJ = cred.findIndex((x) => x.tipo === 'juros');
  const linhas = cred.map((x) => ({ nome: x.descricao, tipo: x.tipo, corrigido: x.principal + x.juros_corrigidos, juros: x.juros_adicionados }));
  if (iJ >= 0) for (let i = 0; i < linhas.length; i++) if (i !== iJ && !infAcessorio(linhas[i].tipo)) { linhas[iJ].juros += linhas[i].juros; linhas[i].juros = 0; }
  for (const l of linhas) { l.corrigido = infR2(l.corrigido); l.juros = infR2(l.juros); l.total = infR2(l.corrigido + l.juros); }
  // dias de juros desde o último evento
  let dias = 0;
  for (const d of r.detalhe) { if (d.tipo === 'pagamento' || d.tipo === 'renuncia') dias = 0; else if (d.tipo === 'mes') dias += d.juros_dias ?? 0; }
  if (dias && iJ >= 0) linhas[iJ].dias = dias;
  return {
    creditos: linhas,
    deducoes: r.deducoes.map((x) => ({ nome: x.descricao, total: -infR2(x.total) })),
    patronais: r.patronais.map((x) => ({ nome: x.descricao, total: infR2(x.total) })),
    requisitado: infR2(linhas.reduce((s, l) => s + l.total, 0))
  };
}

export function informativoPos(e, idx, { detalhado = false } = {}) {
  if (e.fase && e.fase !== 'pos') throw new Error('O informativo é do cálculo pós-requisitorial.');
  if (Array.isArray(e.credores) && e.credores.length) {
    const base = { ...e }; delete base.credores;
    return { multi: true, credores: e.credores.map((c, i) => ({ nome: c.nome || `Credor ${i + 1}`,
      informativo: informativoPos({ ...base, valores: c.valores ?? [], rra_meses: c.rra_meses ?? base.rra_meses, pagamentos: c.pagamentos ?? [], renuncia: c.renuncia ?? base.renuncia,
        estornos_ir: c.estornos_ir ?? base.estornos_ir, credor_nome: c.nome }, idx, { detalhado }) })) };
  }
  const final = calcularPos({ ...e, fase: 'pos' }, idx);
  const pagamentos = [...(e.pagamentos ?? [])].sort((a, b) => a.data.localeCompare(b.data));
  const estornos = (e.estornos_ir ?? []).map((x, i) => ({ descricao: x.descricao || 'Estorno de IRRF', ...x, i }));
  const snap = (d, comEventosDoDia = false) => calcularPos({ ...e, fase: 'pos', data_calculo: d, irrf: false,
    pagamentos: pagamentos.filter((p) => (comEventosDoDia ? p.data <= d : p.data < d)),
    renuncia: e.renuncia && e.renuncia.data && e.renuncia.data <= d ? e.renuncia : undefined }, idx);
  const estornoEm = (x, d) => {
    if (!(d > x.data_retencao)) return infR2(x.valor);
    const r = calcularPos({ ...e, fase: 'pos', data_base: x.data_retencao, data_calculo: d, irrf: false, juros: 'nenhum', pagamentos: [], renuncia: undefined, _apresentacao_anterior: true,
      valores: [{ tipo: 'principal', descricao: x.descricao, valor: x.valor, incide_juros: false }] }, idx);
    return r.totais.requisitado;
  };
  const segs = infSegmentos(final, e);
  const indexadorEm = (d) => (segs.find((s) => d >= s.de && d <= s.ate) ?? segs.at(-1))?.nome ?? '';
  const comIndice = (nomes, d) => [...new Set(nomes)].filter(Boolean).map((n) => ({ nome: n, indice: infIndice(n, d, idx) }));
  const totais = (rb, extra = {}) => {
    const ded = rb.deducoes.reduce((s, x) => s + x.total, 0) + (extra.irrf ? -extra.irrf : 0);
    const pat = rb.patronais.reduce((s, x) => s + x.total, 0);
    return { a_depositar: infR2(rb.requisitado + ded), a_pagar: infR2(rb.requisitado + pat) };
  };

  const secoes = [];
  // Conta requisitada
  const conta = { creditos: [], deducoes: [], patronais: [] };
  for (const it of final.itens) {
    const alvo = it.classe === 'credito' ? conta.creditos : it.classe === 'deducao' ? conta.deducoes : conta.patronais;
    alvo.push({ nome: it.descricao, tipo: it.tipo, total: it.classe === 'deducao' ? -infR2(it.valor_original) : infR2(it.valor_original) });
  }
  conta.requisitado = infR2(conta.creditos.reduce((s, x) => s + x.total, 0));
  secoes.push({ tipo: 'conta', titulo: 'Conta', data: e.data_base, indices: comIndice([indexadorEm(e.data_base)], e.data_base), rubricas: conta, totais: totais(conta) });

  // Datas dos eventos e (no detalhado) das conversões de índice
  const ev = [];
  if (detalhado) for (let i = 0; i < segs.length - 1; i++) ev.push({ tipo: 'conversao', data: segs[i].ate, nomes: [segs[i].nome, segs[i + 1].nome] });
  if (e.renuncia && e.renuncia.data) ev.push({ tipo: 'renuncia', data: e.renuncia.data });
  for (const d of [...new Set(pagamentos.map((p) => p.data))].filter((d) => d < e.data_calculo)) ev.push({ tipo: 'deposito', data: d });
  for (const x of estornos) if (x.data_estorno && x.data_estorno <= e.data_calculo) ev.push({ tipo: 'estorno', data: x.data_estorno, x });
  const ordem = { conversao: 0, renuncia: 1, estorno: 2, deposito: 3 };
  ev.sort((a, b) => a.data.localeCompare(b.data) || ordem[a.tipo] - ordem[b.tipo]);

  // No sistema, o depósito de IR estornado também consolida os juros já adicionados (passam a "valor corrigido")
  const eventosMotor = [...pagamentos.map((p) => p.data), ...(e.renuncia?.data ? [e.renuncia.data] : [])];
  const consolidar = (rb, d) => {
    const ultMotor = eventosMotor.filter((x) => x < d).sort().at(-1) ?? '';
    const dEst = estornos.map((x) => x.data_estorno).filter((x) => x && x < d && x > ultMotor && x > e.data_base).sort().at(-1);
    if (!dEst) return rb;
    const an = infRubricas(snap(dEst, true));
    const pAgora = rb.creditos.filter((l) => !infAcessorio(l.tipo) && l.tipo !== 'juros').reduce((s, l) => s + l.corrigido, 0);
    const pAntes = an.creditos.filter((l) => !infAcessorio(l.tipo) && l.tipo !== 'juros').reduce((s, l) => s + l.corrigido, 0);
    const jA = rb.creditos.find((l) => l.tipo === 'juros'), jB = an.creditos.find((l) => l.tipo === 'juros');
    if (!jA || !jB || !pAntes) return rb;
    const mover = infR2(Math.min(jA.juros, jB.juros * (pAgora / pAntes)));
    jA.juros = infR2(jA.juros - mover); jA.corrigido = infR2(jA.corrigido + mover);
    if (jA.dias != null) jA.dias = Math.max(0, jA.dias - (jB.dias ?? 0));
    return rb;
  };
  const estornosAbertos = (d) => estornos.filter((x) => x.data_retencao < d && (!x.data_estorno || x.data_estorno > d)).map((x) => ({ nome: 'Estorno de IRRF', descricao: x.descricao, total: estornoEm(x, d) }));
  for (const v of ev) {
    if (v.data <= e.data_base) continue;
    if (v.tipo === 'conversao') {
      const rb = consolidar(infRubricas(snap(v.data)), v.data);
      secoes.push({ tipo: 'conversao', titulo: 'Atualização de conversão de índice', data: v.data, indices: comIndice(v.nomes, v.data), rubricas: rb, estornos: estornosAbertos(v.data), totais: totais(rb) });
    } else if (v.tipo === 'renuncia') {
      const rr = snap(v.data, false);
      const rs = calcularPos({ ...e, fase: 'pos', data_calculo: v.data, irrf: false, pagamentos: pagamentos.filter((p) => p.data < v.data), renuncia: e.renuncia }, idx);
      const rb = infRubricas(rs);
      secoes.push({ tipo: 'renuncia', titulo: 'Renúncia', data: v.data, indices: comIndice([indexadorEm(v.data)], v.data), rubricas: rb, totais: totais(rb), renuncia: rs.renuncia, antes: infR2(rr.totais.requisitado) });
    } else if (v.tipo === 'estorno') {
      secoes.push({ tipo: 'estorno', titulo: 'Depósito IR estornado', data: v.data, indices: comIndice([indexadorEm(v.data)], v.data),
        estorno: { descricao: v.x.descricao, retencao: v.x.data_retencao, valor_retido: v.x.valor, total: estornoEm(v.x, v.data) } });
    } else {
      const r = snap(v.data);
      const rb = consolidar(infRubricas(r), v.data);
      const doDia = pagamentos.filter((p) => p.data === v.data);
      const porRubrica = doDia.some((p) => p.rubrica);
      const dep = new Map();
      if (porRubrica) for (const p of doDia) { const k = String(p.rubrica).trim().toLowerCase(); dep.set(k, (dep.get(k) ?? 0) + p.valor); }
      const totCred = rb.requisitado || 1, pagoTotal = doDia.reduce((s, p) => s + p.valor, 0);
      const fat = pagoTotal / totCred;
      const comDep = (l, sinal = 1) => {
        const d = porRubrica ? (dep.get(l.nome.trim().toLowerCase()) ?? 0) * sinal : infR2(l.total * fat);
        return { ...l, deposito: infR2(d), saldo: infR2(l.total - d) };
      };
      const cred = rb.creditos.map((l) => comDep(l));
      const ded = rb.deducoes.map((l) => comDep(l, -1));
      const pat = rb.patronais.map((l) => comDep(l));
      const ret = estornos.filter((x) => x.data_retencao === v.data).reduce((s, x) => s + x.valor, 0);
      const irrf = ret ? [{ nome: 'Irrf', total: 0, deposito: -infR2(ret), saldo: infR2(ret) }] : [];
      const soma = (ls, k) => infR2(ls.reduce((s, l) => s + l[k], 0));
      const req = { total: soma(cred, 'total'), deposito: soma(cred, 'deposito') };
      const t = {
        a_depositar: { total: infR2(req.total + soma(ded, 'total')), deposito: infR2(req.deposito + soma(ded, 'deposito') - ret) },
        a_pagar: { total: infR2(req.total + soma(pat, 'total')), deposito: infR2(req.deposito + soma(pat, 'deposito')) }
      };
      t.a_depositar.saldo = infR2(t.a_depositar.total - t.a_depositar.deposito); t.a_pagar.saldo = infR2(t.a_pagar.total - t.a_pagar.deposito);
      secoes.push({ tipo: 'deposito', titulo: 'Depósito devedora', data: v.data, indices: comIndice([indexadorEm(v.data)], v.data),
        linhas: { creditos: cred, deducoes: [...ded, ...irrf], patronais: pat }, requisitado: { ...req, saldo: infR2(req.total - req.deposito) }, totais: t, complementar: secoes.some((s) => s.tipo === 'deposito') });
    }
  }
  // Depósito na data do cálculo: quita o saldo (inclusive o IRRF, se calculado)
  {
    const rb = consolidar(infRubricas(final), e.data_calculo);
    const irrf = final.irrf ? infR2(final.irrf.imposto) : 0;
    const cred = rb.creditos.map((l) => ({ ...l, deposito: l.total, saldo: 0 }));
    const ded = [...rb.deducoes.map((l) => ({ ...l, deposito: l.total, saldo: 0 })), ...(irrf ? [{ nome: 'Irrf', total: -irrf, deposito: -irrf, saldo: 0 }] : [])];
    const pat = rb.patronais.map((l) => ({ ...l, deposito: l.total, saldo: 0 }));
    const sum = (ls) => infR2(ls.reduce((s, l) => s + l.total, 0));
    const req = sum(cred);
    const t = { a_depositar: { total: infR2(req + sum(ded)) }, a_pagar: { total: infR2(req + sum(pat)) } };
    for (const k of ['a_depositar', 'a_pagar']) { t[k].deposito = t[k].total; t[k].saldo = 0; }
    secoes.push({ tipo: 'deposito', titulo: 'Depósito devedora', data: e.data_calculo, final: true, indices: comIndice([indexadorEm(e.data_calculo)], e.data_calculo),
      linhas: { creditos: cred, deducoes: ded, patronais: pat }, requisitado: { total: req, deposito: req, saldo: 0 }, totais: t,
      complementar: secoes.some((s) => s.tipo === 'deposito'), estornos: estornosAbertos(e.data_calculo) });
  }
  const juros = final.juros_efetivos.map((s) => ({ de: s.de, ate: s.ate, regra: s.tipo === 'graca' || s.tipo === 'trava' ? '0,00000 % (sem juros em separado)' : s.descricao, tipo: s.tipo }));
  return {
    tipo: detalhado ? 'detalhado' : 'simples', versao: final.versao, fase: 'pos', identificacao: e.identificacao ?? null, credor: e.credor_nome ?? e.identificacao?.exequente ?? null,
    requisitorio: final.requisitorio, natureza: final.natureza, data_base: e.data_base, apresentacao: e.apresentacao, transito_julgado: e.transito_julgado ?? null,
    data_calculo: e.data_calculo, tabela_nome: final.tabela_nome, indexadores: segs.map((s) => ({ nome: s.nome, de: s.de, ate: s.ate })), juros,
    periodo_suspensao: final.periodo_suspensao, teto_rpv: final.teto_rpv, renuncia: final.renuncia, irrf: final.irrf, alertas: final.alertas, avisos: final.avisos,
    secoes, resultado: final, codigo: (() => { const x = { ...e }; delete x.credor_nome; return codigoVerificacao(x, final); })()
  };
}

export const informativoTexto = (inf) => `${inf.tipo === 'detalhado' ? 'Informativo com atualizações' : 'Informativo'} · ${dataBR(inf.data_base)} → ${dataBR(inf.data_calculo)}`;
