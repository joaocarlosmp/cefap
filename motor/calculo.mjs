// Motor de cálculo de débitos da Fazenda Pública (SP).
// Uso: calcular(entrada, dados) -> resultado. `dados` = indices.json com `tjsp` e `ufesp` de tjsp.json.

import { mesDe, intervaloMeses, mesBR, dataBR, somaMeses } from './datas.mjs';
import { TABELAS, OPCOES_PADRAO, MODELOS_JUROS, MARCOS, modeloJuros, descreverJuros, tabelaPersonalizada, validarIndices, descreverIndices } from './regras-sp.mjs';
import { periodoSuspensao } from './graca.mjs';
import { evoluir, resumirMemoria } from './nucleo.mjs';
import { honorariosArt85 } from './honorarios.mjs';
import { irrfRRA, CONTRIBUICOES, aliquotaEm } from './tributos.mjs';
import { calcularPreMulti, calcularPosMulti, compararPre, tetoRPV, avisoTetoRPV, codigoVerificacao } from './extras.mjs';

export const VERSAO = '0.9.1';
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
function exigir(c, msg) { if (!c) throw new Error(msg); }

// ---------------------------------------------------------------------------
// Tipos de verba
// ---------------------------------------------------------------------------
export const TIPOS_VERBA = {
  principal: { nome: 'Principal', classe: 'credito', juros: true, componente: 'P' },
  juros: { nome: 'Juros moratórios (já apurados)', classe: 'credito', juros: false, componente: 'J' },
  honorarios: { nome: 'Honorários de sucumbência', classe: 'credito', juros: false, componente: 'P' },
  custas: { nome: 'Custas / despesas', classe: 'credito', juros: false, componente: 'P' },
  outro: { nome: 'Outra verba', classe: 'credito', juros: false, componente: 'P' },
  spprev: { nome: 'SPPREV', classe: 'deducao', previdencia: true, componente: 'P' },
  ipesp: { nome: 'IPESP', classe: 'deducao', previdencia: true, componente: 'P' },
  iamspe: { nome: 'IAMSPE', classe: 'deducao', componente: 'P' },
  cbpm: { nome: 'CBPM', classe: 'deducao', componente: 'P' },
  patronal: { nome: 'Contribuição patronal (SPPREV/IPESP)', classe: 'patronal', componente: 'P' }
};

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------
const somaDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ultimoDia = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
const dia = (d) => Number(d.slice(8, 10));
const reMes = /^\d{4}-(0[1-9]|1[0-2])$/;
const reData = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CONV_GLOBAL = { '1967-01': 1000, '1986-02': 1000, '1988-12': 1000, '1993-07': 1000, '1994-06': 2750 };
const EXTENSAO = { inpc_ipca: 'ipca', inpc_ipcae: 'ipcae', ipcae_9201: 'ipcae', fazendas_tr: 'tr', modulada: 'ipcae', cnj303: 'ipcae', ec113: 'ipcae' };

// ---------------------------------------------------------------------------
// Séries de correção
// ---------------------------------------------------------------------------
function indice(idx, serie, mes) {
  const v = idx.series?.[serie]?.[mes];
  if (v === undefined || v === null || Number.isNaN(v)) {
    throw new Error(`Índice ${serie.toUpperCase()} indisponível para ${mesBR(mes)}. Atualize a base de índices ou escolha data de cálculo anterior.`);
  }
  return v / 100;
}
function variacao(idx, spec, mes) {
  if (spec.startsWith('tjsp:')) {
    const nome = spec.slice(5);
    const t = idx.tjsp?.[nome];
    if (t && t.var[mes] !== undefined) return t.var[mes] / 100;
    if (t && mes < t.inicio) throw new Error(`A tabela começa em ${mesBR(t.inicio)}.`);
    return indice(idx, EXTENSAO[nome], mes);
  }
  if (spec === 'ufesp') {
    const v = idx.ufesp?.var?.[mes];
    if (v === undefined) throw new Error(`UFESP indisponível para ${mesBR(mes)}.`);
    return v / 100;
  }
  return indice(idx, spec, mes);
}
function conversao(idx, spec, mes) {
  if (spec.startsWith('tjsp:')) { const t = idx.tjsp?.[spec.slice(5)]; return t ? t.conv[mes] : CONV_GLOBAL[mes]; }
  if (spec === 'ufesp') return idx.ufesp?.conv?.[mes] ?? CONV_GLOBAL[mes];
  return CONV_GLOBAL[mes];
}

// ---------------------------------------------------------------------------
// Juros: modelo pronto ou lista de períodos por data
// ---------------------------------------------------------------------------
const TIPOS_JUROS = ['fixo', 'poupanca', 'poupanca_total', 'taxa_legal', 'selic', 'nenhum'];
function normalizarData(v, fim) {
  if (!v) return null;
  if (reData.test(v)) return v;
  if (reMes.test(v)) return fim ? `${v}-${String(ultimoDia(v)).padStart(2, '0')}` : `${v}-01`;
  throw new Error(`Data "${v}" inválida (use AAAA-MM-DD ou AAAA-MM).`);
}
export function resolverJuros(juros, tabela) {
  let lista, modelo = null;
  const idTabela = tabela;
  if (juros == null) juros = (typeof tabela === 'string' ? TABELAS[tabela] : tabela)?.jurosPadrao ?? 'padrao';
  if (typeof juros === 'string') {
    const alias = { poupanca: 'padrao', '0.5': 'fixo6', '1': 'fixo12' }[juros] ?? juros;
    exigir(MODELOS_JUROS[alias], `Modelo de juros desconhecido: ${juros}.`);
    modelo = alias;
    lista = modeloJuros(alias, idTabela);
  } else {
    exigir(Array.isArray(juros), 'Juros: informe um modelo ou uma lista de períodos.');
    lista = juros.map((p) => ({ ...p }));
  }
  lista.forEach((p, i) => {
    const n = `Juros, período ${i + 1}`;
    exigir(TIPOS_JUROS.includes(p.tipo), `${n}: critério "${p.tipo}" desconhecido.`);
    p.de = normalizarData(p.de, false); p.ate = normalizarData(p.ate, true);
    exigir(!p.de || !p.ate || p.de <= p.ate, `${n}: o início é posterior ao fim.`);
    if (p.tipo === 'fixo') {
      exigir(typeof p.taxa === 'number' && p.taxa >= 0 && !Number.isNaN(p.taxa), `${n}: informe a taxa.`);
      exigir(p.unidade === 'am' || p.unidade === 'aa', `${n}: unidade deve ser "am" (% ao mês) ou "aa" (% ao ano).`);
    }
  });
  const ord = [...lista].sort((a, b) => (a.de ?? '0000').localeCompare(b.de ?? '0000'));
  for (let i = 1; i < ord.length; i++) {
    const a = ord[i - 1], b = ord[i];
    exigir(a.ate !== null && a.ate < (b.de ?? '0000'), `Juros: os períodos ${a.de ? dataBR(a.de) : 'início'} a ${a.ate ? dataBR(a.ate) : 'em diante'} e ${b.de ? dataBR(b.de) : 'início'} a ${b.ate ? dataBR(b.ate) : 'em diante'} se sobrepõem.`);
  }
  return { modelo, periodos: ord.map((p) => ({ ...p, descricao: descreverJuros(p) })) };
}
const dentro = (d, de, ate) => (!de || d >= de) && (!ate || d <= ate);
// Intervalos de Selic e de trava: um objeto { de, ate } ou uma lista deles
const listaInt = (x) => (x == null ? [] : [].concat(x).filter(Boolean));
const emAlgum = (d, xs) => xs.some((x) => dentro(d, x.de, x.ate));

// Calculadora de juros diários (dias 30/360, como no demonstrativo oficial da PGE).
function criarJuros({ idx, periodos, trava, suspensao }) {
  const travas = listaInt(trava);
  const metas = idx.selic_meta ?? [];
  const metaEm = (d) => { let lo = 0, hi = metas.length - 1, v = null; while (lo <= hi) { const mid = (lo + hi) >> 1; if (metas[mid][0] <= d) { v = metas[mid][1]; lo = mid + 1; } else hi = mid - 1; } return v; };
  const periodoEm = (d) => periodos.find((p) => dentro(d, p.de, p.ate)) ?? null;
  const flags = { lacuna: false };
  const taxaDia = (d) => {
    if (emAlgum(d, travas)) return 0;
    if (suspensao && dentro(d, suspensao.de, suspensao.ate)) return 0;
    const p = periodoEm(d);
    if (!p) { flags.lacuna = true; return 0; }
    if (p.tipo === 'fixo') return p.taxa / 100 / (p.unidade === 'aa' ? 360 : 30);
    if (p.tipo === 'poupanca') {
      // Convenção 'mensal': taxa de juros da poupança do mês (série do BCB), como em planilhas de contadoria
      if (p.convencao === 'mensal') return indice(idx, 'poupanca_juros', d.slice(0, 7)) / 30;
      if (d < MARCOS.mp567) return 0.005 / 30;
      const mt = metaEm(d);
      if (mt === null) return (idx.series?.poupanca_juros?.[d.slice(0, 7)] ?? 0.5) / 100 / 30;
      return mt > 8.5 ? 0.005 / 30 : 0.7 * mt / 100 / 12 / 30;
    }
    // Poupança com TR: rendimento do período que começa no mês (padrão) ou o creditado no mês ('credito': período
    // iniciado no mês anterior, convenção das planilhas de contadoria)
    if (p.tipo === 'poupanca_total') return indice(idx, 'poupanca_total', p.convencao === 'credito' ? somaMeses(d.slice(0, 7), -1) : d.slice(0, 7)) / 30;
    if (p.tipo === 'taxa_legal') return indice(idx, 'taxa_legal', d.slice(0, 7)) / 30;
    return 0;
  };
  const cache = new Map();
  // Soma das taxas diárias do mês `m`, dias ini..fim (escala 30/360: dia 31 não conta; fevereiro completa 30).
  const doMes = (m, ini = 1, fim = 30) => {
    ini = Math.min(ini, 31); fim = Math.min(fim, 30);
    if (ini > fim) return { taxa: 0, dias: 0 };
    const k = `${m}|${ini}|${fim}`;
    if (cache.has(k)) return cache.get(k);
    const ult = ultimoDia(m);
    let taxa = 0, dias = 0;
    for (let d = ini; d <= fim; d++) {
      const t = taxaDia(`${m}-${String(Math.min(d, ult)).padStart(2, '0')}`);
      if (t > 0) { taxa += t; dias++; }
    }
    const r = { taxa, dias };
    cache.set(k, r);
    return r;
  };
  return { doMes, periodoEm, flags };
}

// Segmentos de juros efetivamente aplicados (para os demonstrativos), incluindo trava da Selic e graça.
function jurosEfetivos({ inicio, fim, periodos, trava, suspensao, rotuloSuspensao }) {
  if (!inicio || inicio > fim) return [];
  const cortes = new Set([inicio, somaDias(fim, 1)]);
  const add = (d) => { if (d && d > inicio && d <= fim) cortes.add(d); };
  for (const p of periodos) { add(p.de); if (p.ate) add(somaDias(p.ate, 1)); }
  const travas = listaInt(trava);
  for (const x of [...travas, suspensao]) if (x) { add(x.de); if (x.ate) add(somaDias(x.ate, 1)); }
  const ds = [...cortes].sort();
  const segs = [];
  for (let i = 0; i < ds.length - 1; i++) {
    const de = ds[i], ate = somaDias(ds[i + 1], -1);
    let rot, tipo;
    if (emAlgum(de, travas)) { rot = 'sem juros em separado: Selic (engloba correção e juros)'; tipo = 'trava'; }
    else if (suspensao && dentro(de, suspensao.de, suspensao.ate)) { rot = `${rotuloSuspensao}: juros suspensos (0%)`; tipo = 'graca'; }
    else { const p = periodos.find((x) => dentro(de, x.de, x.ate)); rot = p ? p.descricao : 'sem juros (nenhum período definido)'; tipo = p?.tipo ?? 'nenhum'; }
    const ult = segs.at(-1);
    if (ult && ult.descricao === rot) ult.ate = ate; else segs.push({ de, ate, descricao: rot, tipo });
  }
  return segs;
}

// ---------------------------------------------------------------------------
// Construção dos passos mensais de um item
// ---------------------------------------------------------------------------
function construtor({ tabela, o, idx, juros, ctx, mesFinal, dataFinal, natureza, mesSuspenso = () => false }) {
  const selicComposta = !tabela.selicSimples && o.selic_modo !== 'simples';
  const selics = listaInt(tabela.selic);
  const naSelic = (m) => selics.some((x) => m >= x.de && (!x.ate || m <= x.ate));
  const ec136Em = (m) => !!tabela.ec136 && m >= tabela.ec136.deMes && (!tabela.ec136.ateMes || m <= tabela.ec136.ateMes);
  const correcaoBase = (m) => {
    const c = tabela.correcao(m, ctx);
    return { correcao: c.taxa != null ? c.taxa / 100 : variacao(idx, c.serie, m), rotulo: c.rotulo, divisor: conversao(idx, c.serie ?? '', m) };
  };
  // Selic só sobre o principal: correção dos juros anteriores no mês m (0 = congelados)
  const jaLista = o.juros_anteriores === 'indice' ? validarIndices(o.juros_anteriores_indices ?? [], { semEc136: true }) : null;
  const corrJurosAnt = (m) => {
    if (o.juros_anteriores === 'ipcae') return indice(idx, 'ipcae', m);
    if (!jaLista) return 0;
    const q = jaLista.find((x) => (!x.de || m >= x.de) && (!x.ate || m <= x.ate));
    if (!q || q.indice === 'nenhum') return 0;
    if (q.indice === 'tabela') return correcaoBase(m).correcao;
    if (q.indice === 'ipcae_sd2020') { const v = indice(idx, 'ipcae', m); return m >= '2020-01' && m <= '2020-12' && v < 0 ? 0 : v; }
    return variacao(idx, q.indice, m);
  };
  return ({ mesInicio, inicioJuros, selicBase }) => {
    const passos = [];
    const iniJ = inicioJuros && inicioJuros <= dataFinal ? inicioJuros : null;
    const mesJ = iniJ ? mesDe(iniJ) : null;
    const jurosDoMes = (m, fim = 30) => {
      if (!iniJ || m < mesJ) return { taxa: 0, dias: 0 };
      return juros.doMes(m, m === mesJ ? dia(iniJ) : 1, fim);
    };
    const passoSelic = (m, extra = {}) => ({
      tipo: 'selic', mes: m, selic: indice(idx, 'selic', m), composta: selicComposta,
      sobreJuros: tabela.fase === 'pos' || selicBase !== 'principal', jurosAnteriores: o.juros_anteriores,
      ipcae: tabela.fase === 'pre' && selicBase === 'principal' ? corrJurosAnt(m) : 0,
      rotulo: 'Selic (EC 113/2021)', ...extra
    });
    for (const m of intervaloMeses(mesInicio, mesFinal)) {
      const mora = !!mesJ && m >= mesJ;
      const susp = mesSuspenso(m);
      const jm = jurosDoMes(m);
      const jr = { jurosTaxa: jm.taxa, jurosDias: jm.dias, jurosRotulo: jm.dias ? `juros ${jm.dias} dia(s)` : null };
      const per = juros.periodoEm(`${m}-15`);
      let p;
      if (tabela.receita) {
        if (!mora) { const c = correcaoBase(m); p = { tipo: 'indice', mes: m, correcao: c.correcao, rotulo: `${c.rotulo} (antes do pagamento indevido)` }; }
        else if (m === somaMeses(mesFinal, -1)) p = { ...passoSelic(m), selic: 0.01, composta: false, sobreJuros: true, rotulo: '1% no mês do cálculo (art. 39, §4º, Lei 9.250/95)' };
        else p = { ...passoSelic(m), selic: indice(idx, 'selic', somaMeses(m, 1)), composta: false, sobreJuros: true, rotulo: `Selic de ${mesBR(somaMeses(m, 1))} (mês seguinte)` };
      } else if (natureza === 'tributaria') {
        const c = correcaoBase(m);
        p = susp ? { tipo: 'indice', mes: m, correcao: c.correcao, rotulo: `${c.rotulo} (período de graça)`, divisor: c.divisor }
          : { ...passoSelic(m), rotulo: 'Selic (crédito tributário)' };
      } else if (naSelic(m) || (per && per.tipo === 'selic' && mora)) {
        const c = correcaoBase(m);
        if (tabela.fase === 'pos' && susp) p = { tipo: 'indice', mes: m, correcao: c.correcao, rotulo: `${c.rotulo} (período de graça, Tema 1335/STF)`, divisor: c.divisor, ...jr };
        else if (tabela.fase === 'pre' && !mora && o.selic_sem_mora === 'ipcae') p = { tipo: 'indice', mes: m, correcao: indice(idx, 'ipcae', m), rotulo: 'IPCA-E (período Selic, antes do termo inicial)' };
        else p = { ...passoSelic(m, per && per.tipo === 'selic' && !naSelic(m) ? { rotulo: 'Selic (juros e correção, vedada cumulação)' } : {}), ...jr };
      } else if (ec136Em(m)) {
        p = { tipo: 'indice', mes: m, ec136: true, correcao: indice(idx, tabela.ec136.serie ?? 'ipca', m), rotulo: tabela.ec136.rotulo ?? 'IPCA (EC 136/2025)', teto: !!o.teto_selic, suspenso: susp,
          composta: selicComposta, selicTeto: indice(idx, 'selic', m), ...jr };
      } else {
        const c = correcaoBase(m);
        p = { tipo: 'indice', mes: m, correcao: c.correcao, rotulo: c.rotulo, divisor: c.divisor, ...jr };
      }
      passos.push(p);
    }
    // Dias do mês do cálculo: só juros (sem correção)
    const jf = jurosDoMes(mesFinal, dia(dataFinal));
    if (jf.taxa > 0) passos.push({ tipo: 'juros', mes: mesFinal, ec136: ec136Em(mesFinal), jurosTaxa: jf.taxa, jurosDias: jf.dias, rotulo: 'Mês do cálculo (só juros)', jurosRotulo: `juros ${jf.dias} dia(s)` });
    return passos;
  };
}

function textoJurosAnteriores(o) {
  if (o.juros_anteriores === 'ipcae') return 'corrigidos pelo IPCA-E';
  if (o.juros_anteriores === 'indice') { const l = o.juros_anteriores_indices ?? []; return l.length ? `corrigidos por índice (${descreverIndices(l)})` : 'congelados (sem correção)'; }
  return 'congelados (sem correção)';
}
function parametros(id, t, jur, o, extra = {}) {
  return {
    tabela: id, tabela_nome: t.nome, tabela_resumo: t.resumo, periodos: t.periodos,
    juros_modelo: jur.modelo, juros_modelo_nome: jur.modelo ? MODELOS_JUROS[jur.modelo].nome : 'Períodos definidos pelo usuário',
    juros_periodos: jur.periodos, usa_juros: !t.semJuros, usa_selic: !!t.selic || !!t.receita,
    selic_modo: t.selicSimples || t.receita ? 'simples' : o.selic_modo, selic_modo_auto: !!o.selic_modo_auto, selic_sem_mora: o.selic_sem_mora,
    juros_anteriores: o.juros_anteriores, juros_anteriores_texto: textoJurosAnteriores(o), teto_selic: o.teto_selic, tem_ec136: !!t.ec136, tributaria: !!t.receita,
    trava: t.trava ?? null, correcao_personalizada: !!t.personalizada, correcao_indices: t.personalizada ? t.indices : null,
    travar_juros_selic: o.travar_juros_selic !== false, ...extra
  };
}

// ---------------------------------------------------------------------------
// Despacho
// ---------------------------------------------------------------------------
export function calcular(entrada, dados) {
  exigir(entrada && typeof entrada === 'object', 'Entrada inválida.');
  const f = {
    pre: () => preQualquer(entrada, dados), pos: () => posQualquer(entrada, dados), simulacao: () => simularPre(entrada, dados),
    complementacao: () => complementarPos(entrada, dados), estorno: () => calcularEstorno(entrada, dados), comparacao: () => compararPre(entrada, dados)
  }[entrada.fase];
  exigir(f, 'Informe fase: "pre", "pos", "simulacao", "comparacao", "complementacao" ou "estorno".');
  const r = f();
  // Dados do processo (opcionais) e código de verificação do cálculo
  r.identificacao = entrada.identificacao ?? null;
  r.codigo = codigoVerificacao(entrada, r);
  return r;
}
// Um ou vários credores
export const preQualquer = (e, idx) => (Array.isArray(e.credores) ? calcularPreMulti(e, idx) : calcularPre(e, idx));
export const posQualquer = (e, idx) => (Array.isArray(e.credores) ? calcularPosMulti(e, idx) : calcularPos(e, idx));

const NOME_FASE = { pre: 'pré-requisitorial', pos: 'pós-requisitorial', estorno: 'de estorno' };
function obterTabela(id, fases) {
  fases = [].concat(fases);
  const t = TABELAS[id];
  exigir(t, `Tabela desconhecida: ${id}.`);
  exigir(fases.includes(t.fase), `A tabela "${t.nome}" é de cálculo ${NOME_FASE[t.fase]} e não pode ser usada em cálculo ${NOME_FASE[fases[0]]}.`);
  return t;
}

const resultadoLinha = (l) => ({ principal: r2(l.P), juros_corrigidos: r2(l.J), juros_adicionados: r2(l.A), total: r2(r2(l.P) + r2(l.J) + r2(l.A)) });
const somar = (l, k = 'total') => r2(l.reduce((s, x) => s + (x[k] ?? 0), 0));
const pad2 = (n) => String(n).padStart(2, '0');
const validarData = (d, nome) => exigir(d && reData.test(d), `Informe ${nome} (AAAA-MM-DD).`);
const numero = (v) => typeof v === 'number' && !Number.isNaN(v);

// Prepara a atualização por uma tabela até `dataFinal` (qualquer fase).
// Tabela efetiva: a escolhida, com os índices personalizados por período (lista [{ de, ate, indice }]) e sem a trava
// dos juros se o usuário a retirar (opções.travar_juros_selic = false).
export function tabelaEfetiva(idTab, fases, { correcao = null, opcoes = {}, ajusteTabela = null } = {}) {
  const travar = opcoes?.travar_juros_selic !== false;
  let tabela = obterTabela(idTab, fases);
  if (Array.isArray(correcao) && correcao.length) tabela = tabelaPersonalizada(tabela, correcao, { travar });
  if (ajusteTabela) tabela = ajusteTabela(tabela);
  // Trava retirada: juros em separado correm também nos meses de Selic (tabelas com juros)
  if (!travar && tabela.trava && !tabela.semJuros) tabela = { ...tabela, trava: null };
  return tabela;
}

function preparar({ idx, idTab, fases, juros, opcoes, dataFinal, natureza, ctx = {}, suspensao = null, mesSuspenso, ajusteTabela = null, correcao = null }) {
  const o = { ...OPCOES_PADRAO, ...opcoes };
  const tabela = tabelaEfetiva(idTab, fases, { correcao, opcoes: o, ajusteTabela });
  // Selic automática: composta até 18/06/2024 (tabelas do TJSP com Selic capitalizada); simples desde 19/06/2024
  if (o.selic_modo === 'auto') { o.selic_modo = dataFinal < MARCOS.selicSimples ? 'composta' : 'simples'; o.selic_modo_auto = true; }
  const jur = tabela.semJuros ? { modelo: 'nenhum', periodos: [] } : resolverJuros(juros, tabela);
  const trava = tabela.trava ?? null;
  const jc = criarJuros({ idx, periodos: jur.periodos, trava, suspensao });
  const passosDe = construtor({ tabela, o, idx, juros: jc, ctx: { opcoes: o, idx, ...ctx }, mesFinal: mesDe(dataFinal), dataFinal, natureza, mesSuspenso });
  return { idTab, tabela, o, jur, trava, juros: jc, passosDe, dataFinal };
}

// Atualiza um valor isolado (uma linha) e devolve o resultado com a memória mês a mês.
function atualizarLinha(prep, { tipo = 'outro', descricao, data, valor, comJuros = false, inicioJuros = null, selicBase = 'total', extra = {} }) {
  const t = TIPOS_VERBA[tipo] ?? TIPOS_VERBA.outro;
  exigir(mesDe(data) >= prep.tabela.mesMin, `${descricao}: a tabela "${prep.tabela.nome}" começa em ${mesBR(prep.tabela.mesMin)}.`);
  exigir(data <= prep.dataFinal, `${descricao}: data (${dataBR(data)}) posterior à data final (${dataBR(prep.dataFinal)}).`);
  const l = { P: 0, J: 0, A: 0, juros: !!comJuros };
  l[t.componente] = valor;
  const detalhe = [];
  evoluir([l], prep.passosDe({ mesInicio: mesDe(data), inicioJuros: comJuros ? inicioJuros : null, selicBase }), detalhe);
  return { tipo, tipo_nome: t.nome, classe: t.classe, descricao, data, valor_original: valor, juros_desde: comJuros ? inicioJuros : null,
    ...resultadoLinha(l), memoria: resumirMemoria(detalhe), detalhe, ...extra };
}

// Fator de atualização de uma tabela entre duas datas (só correção, sem juros), para valores avulsos.
function atualizarAvulso({ idx, idTab, fases, opcoes, de, ate, valor, descricao, correcao = null }) {
  if (de >= ate || mesDe(de) === mesDe(ate)) return { valor_original: valor, total: r2(valor), fator: 1, detalhe: [], memoria: [] };
  const prep = preparar({ idx, idTab, fases, juros: 'nenhum', opcoes, dataFinal: ate, correcao });
  const it = atualizarLinha(prep, { descricao, data: de, valor });
  return { ...it, fator: valor ? it.total / valor : 1, tabela_nome: prep.tabela.nome };
}

// ---------------------------------------------------------------------------
// Verbas: lançamentos avulsos ou grupos mensais
//   grupo mensal: { de, ate (AAAA-MM), valor, valores: { 'AAAA-MM': valor | null (mês excluído) },
//                   vencimento_mes: 'proprio' | 'seguinte' (salário pago no mês seguinte), dia: n | 'ultimo',
//                   decimo: { ativo, base: 'media' | 'dezembro', proporcional }, valores_13: { AAAA: valor },
//                   ferias: { ativo, mes: 1..12 }, valores_ferias: { AAAA: valor } }
// ---------------------------------------------------------------------------
export function expandirVerbas(lista) {
  const itens = [], grupos = [];
  lista.forEach((v, gi) => {
    const tipo = v.tipo ?? 'principal';
    const nome = v.descricao || TIPOS_VERBA[tipo]?.nome || `Verba ${gi + 1}`;
    const flags = { incide_juros: v.incide_juros, base_honorarios: v.base_honorarios, base_contribuicoes: v.base_contribuicoes, juros_desde: v.juros_desde, fls: v.fls };
    if (v.de || v.ate || v.valores) {
      exigir(v.de && reMes.test(v.de) && v.ate && reMes.test(v.ate), `${nome}: informe o mês inicial e o mês final (AAAA-MM).`);
      exigir(v.de <= v.ate, `${nome}: o mês inicial é posterior ao final.`);
      const meses = intervaloMeses(v.de, somaMeses(v.ate, 1));
      exigir(meses.length <= 1200, `${nome}: período longo demais.`);
      const d = v.dia ?? 'ultimo';
      exigir(d === 'ultimo' || (Number(d) >= 1 && Number(d) <= 31), `${nome}: dia do vencimento inválido.`);
      const seguinte = v.vencimento_mes === 'seguinte';
      const venc = (comp) => { const m = seguinte ? somaMeses(comp, 1) : comp; return `${m}-${pad2(d === 'ultimo' ? ultimoDia(m) : Math.min(Number(d), ultimoDia(m)))}`; };
      const vals = [], porAno = {};
      let n = 0;
      for (const m of meses) {
        if (v.valores && v.valores[m] === null) continue; // mês excluído
        const valor = v.valores?.[m] ?? v.valor;
        exigir(numero(valor) && valor >= 0, `${nome}: informe o valor de ${mesBR(m)} (zero ou positivo).`);
        itens.push({ ...flags, tipo, descricao: `${nome} – ${mesBR(m)}`, competencia: m, vencimento: venc(m), valor, grupo: gi, espec: 'mensal' });
        vals.push(valor); n++;
        (porAno[m.slice(0, 4)] ??= []).push([m, valor]);
      }
      // 13º salário: média dos meses do ano (ou valor de dezembro), proporcional aos meses no período
      if (v.decimo?.ativo) {
        for (const [ano, ms] of Object.entries(porAno)) {
          const dez = ms.find(([m]) => m.endsWith('-12'));
          const base = v.decimo.base === 'dezembro' ? (dez ?? ms.at(-1))[1] : ms.reduce((s, [, x]) => s + x, 0) / ms.length;
          let valor = r2(base * (v.decimo.proporcional === false ? 1 : ms.length / 12));
          if (v.valores_13 && v.valores_13[ano] !== undefined) valor = v.valores_13[ano];
          if (valor === null) continue;
          exigir(numero(valor) && valor >= 0, `${nome}: 13º de ${ano} inválido.`);
          const comp = dez ? `${ano}-12` : ms.at(-1)[0];
          itens.push({ ...flags, tipo, descricao: `${nome} – 13º salário/${ano}`, competencia: comp, vencimento: venc(comp), valor, grupo: gi, espec: 'decimo' });
        }
      }
      // 1/3 de férias no mês escolhido de cada ano
      if (v.ferias?.ativo) {
        const mf = pad2(Number(v.ferias.mes ?? 1));
        for (const [ano, ms] of Object.entries(porAno)) {
          const alvo = ms.find(([m]) => m === `${ano}-${mf}`);
          let valor = alvo ? r2(alvo[1] / 3) : null;
          if (v.valores_ferias && v.valores_ferias[ano] !== undefined) valor = v.valores_ferias[ano];
          if (valor === null || valor === undefined) continue;
          exigir(numero(valor) && valor >= 0, `${nome}: 1/3 de férias de ${ano} inválido.`);
          const comp = alvo ? alvo[0] : `${ano}-${mf}`;
          itens.push({ ...flags, tipo, descricao: `${nome} – 1/3 de férias/${ano}`, competencia: comp, vencimento: venc(comp), valor, grupo: gi, espec: 'ferias' });
        }
      }
      const uniforme = vals.every((x) => x === vals[0]);
      grupos.push({ indice: gi, mensal: true, tipo, descricao: nome, de: v.de, ate: v.ate, dia: d, vencimento_mes: seguinte ? 'seguinte' : 'proprio', meses: n,
        valor_mensal: uniforme ? vals[0] : null, decimo: !!v.decimo?.ativo, ferias: !!v.ferias?.ativo, fls: v.fls ?? null });
    } else {
      itens.push({ ...v, ...flags, tipo, grupo: gi, competencia: v.competencia ?? (v.vencimento ? mesDe(v.vencimento) : null), espec: 'avulsa' });
      grupos.push({ indice: gi, mensal: false, tipo, descricao: nome, de: v.vencimento ? mesDe(v.vencimento) : null, ate: v.vencimento ? mesDe(v.vencimento) : null, meses: 1, valor_mensal: v.valor, fls: v.fls ?? null });
    }
  });
  return { itens, grupos };
}

// Índices oficiais da tabela (fatores do TJSP) num mês, quando a correção usa uma única coluna do TJSP
function fatorTabela(idx, tabela, ctx, mes) {
  try {
    const c = tabela.correcao(mes, ctx);
    if (!c.serie || !c.serie.startsWith('tjsp:')) return null;
    const t = idx.tjsp?.[c.serie.slice(5)];
    const f = (t?.fat ?? t?.fatores_amostra)?.[mes];
    return f ? { serie: c.serie, fator: f } : null;
  } catch (e) { return null; }
}

// Índices mês a mês (fator da tabela, variação, Selic e regime), do mês da verba mais antiga ao mês do cálculo
function tabelaDeIndices(prep, idx, itens, mesFinal) {
  const datas = itens.filter((x) => x.valor_original).map((x) => mesDe(x.data)).sort();
  if (!datas.length) return [];
  const ctx = { opcoes: prep.o };
  const passos = prep.passosDe({ mesInicio: datas[0], inicioJuros: null, selicBase: 'total' }).filter((p) => p.tipo !== 'juros');
  const linhas = passos.map((p) => ({ mes: p.mes, rotulo: p.rotulo, correcao: (p.correcao ?? 0) * 100, selic: p.tipo === 'selic' ? p.selic * 100 : (p.teto ? p.selicTeto * 100 : 0),
    fator: fatorTabela(idx, prep.tabela, ctx, p.mes)?.fator ?? null, divisor: p.divisor ?? null }));
  linhas.push({ mes: mesFinal, rotulo: 'Mês do cálculo', correcao: 0, selic: 0, fator: fatorTabela(idx, prep.tabela, ctx, mesFinal)?.fator ?? null, final: true });
  return linhas;
}

// Tabela de juros mês a mês, com a taxa acumulada de cada mês até a data do cálculo
function tabelaDeJuros(juros, termo, dataFinal) {
  if (!termo || termo > dataFinal) return [];
  const mesTermo = mesDe(termo), mesFinal = mesDe(dataFinal);
  const linhas = [];
  for (const m of intervaloMeses(mesTermo, somaMeses(mesFinal, 1))) {
    const r = juros.doMes(m, m === mesTermo ? dia(termo) : 1, m === mesFinal ? dia(dataFinal) : 30);
    const p = juros.periodoEm(`${m}-15`);
    linhas.push({ mes: m, dias: r.dias, taxa: r.taxa * 100, criterio: r.dias ? (p?.descricao ?? '') : 'sem juros em separado' });
  }
  let acc = 0;
  for (let i = linhas.length - 1; i >= 0; i--) { acc += linhas[i].taxa; linhas[i].acumulado = acc; }
  return linhas;
}

// ---------------------------------------------------------------------------
// PRÉ-REQUISITORIAL
// ---------------------------------------------------------------------------
export function calcularPre(e, idx) {
  const idTab = e.tabela ?? 'padrao-ec136';
  validarData(e.data_calculo, 'a data do cálculo');
  const selicBase = e.selic_base ?? 'principal';
  exigir(['total', 'principal'].includes(selicBase), 'Base da Selic deve ser "total" ou "principal".');
  const prep = preparar({ idx, idTab, fases: 'pre', juros: e.juros, opcoes: e.opcoes, dataFinal: e.data_calculo, correcao: e.correcao });
  const { tabela, o, jur, trava, juros } = prep;
  const mesFinal = mesDe(e.data_calculo);
  const avisos = [];

  // Verbas (aceita o formato antigo: parcelas sem "tipo" = principal)
  const { itens: verbas, grupos } = expandirVerbas(e.verbas ?? e.parcelas ?? []);
  verbas.forEach((v, i) => {
    const nome = v.descricao || `Verba ${i + 1}`;
    exigir(TIPOS_VERBA[v.tipo] && TIPOS_VERBA[v.tipo].classe !== 'patronal', `${nome}: tipo "${v.tipo}" inválido no pré-requisitorial.`);
    exigir(numero(v.valor) && v.valor >= 0, `${nome}: informe o valor (zero ou positivo).`);
    exigir(v.vencimento && reData.test(v.vencimento), `${nome}: informe o vencimento.`);
    exigir(v.vencimento <= e.data_calculo, `${nome}: vencimento posterior à data do cálculo.`);
    exigir(mesDe(v.vencimento) >= tabela.mesMin, `${nome}: a tabela "${tabela.nome}" começa em ${mesBR(tabela.mesMin)}.`);
  });
  const temHon = (e.honorarios ?? []).some((h) => h && h.criterio && h.criterio !== 'nenhum');
  exigir(verbas.some((v) => v.valor > 0) || (e.custas ?? []).length || (e.despesas ?? []).length || temHon,
    'Informe ao menos uma verba com valor, uma custa, uma despesa ou honorários.');

  let termo = e.termo_inicial_juros ?? e.citacao ?? null;
  const comValor = verbas.filter((v) => v.valor > 0 && TIPOS_VERBA[v.tipo].classe === 'credito');
  if (!termo && comValor.length) {
    termo = comValor.map((v) => v.vencimento).sort()[0];
    if (!tabela.semJuros || tabela.receita) avisos.push(`Termo inicial dos juros não informado: adotada a data da verba mais antiga (${dataBR(termo)}).`);
  }
  if (termo) validarData(termo, 'o termo inicial dos juros');

  const ctxTab = { opcoes: o };
  const fatFinal = fatorTabela(idx, tabela, ctxTab, mesFinal);
  // Complementa cada linha com o quadro por competência: índices da tabela, fator, juros acumulados (%) e dias
  const quadro = (it) => {
    const meses = it.detalhe.filter((d) => d.tipo === 'mes');
    const soCorrecao = !it.detalhe.some((d) => d.tipo === 'teto' || (d.tipo === 'mes' && d.selic));
    const fi = soCorrecao && fatFinal ? fatorTabela(idx, tabela, ctxTab, mesDe(it.data)) : null;
    const base = it.principal || 0;
    return { ...it, fator_correcao: it.valor_original ? it.principal / it.valor_original : null,
      indice_inicial: fi && fi.serie === fatFinal.serie ? fi.fator : null, indice_final: fi && fi.serie === fatFinal.serie ? fatFinal.fator : null,
      juros_dias: it.juros_desde ? meses.reduce((s, d) => s + (d.juros_dias || 0), 0) : 0,
      juros_pct: it.juros_desde ? meses.reduce((s, d) => s + (d.juros || 0), 0) * 100 : 0 };
  };
  const itens = verbas.map((v) => {
    const t = TIPOS_VERBA[v.tipo];
    const comJuros = !!termo && t.classe === 'credito' && (v.incide_juros ?? t.juros) && v.tipo !== 'juros';
    const inicio = v.juros_desde ?? (termo > v.vencimento ? termo : v.vencimento);
    return quadro(atualizarLinha(prep, { tipo: v.tipo, descricao: v.descricao || t.nome, data: v.vencimento, valor: v.valor, comJuros, inicioJuros: inicio, selicBase,
      extra: { grupo: v.grupo, competencia: v.competencia, espec: v.espec, fls: v.fls ?? null, base_honorarios: t.classe === 'credito' && v.base_honorarios !== false,
        base_contribuicoes: v.tipo === 'principal' && v.base_contribuicoes !== false } }));
  });
  const creditos = itens.filter((x) => x.classe === 'credito');
  const deducoesInf = itens.filter((x) => x.classe === 'deducao');

  // Contribuições calculadas: alíquota da época × (principal + juros) de cada verba (padrão), ou só sobre o
  // principal (base "principal", orientação anterior), atualizadas com a verba.
  const contribuicoes = [];
  for (const [chave, cfg] of Object.entries(e.contribuicoes ?? {})) {
    if (!cfg || cfg.ativo === false) continue;
    const tipo = chave === 'assistencia' ? (cfg.tipo ?? 'iamspe') : chave;
    if (tipo === 'nenhuma') continue;
    exigir(CONTRIBUICOES[tipo], `Contribuição desconhecida: ${tipo}.`);
    const base = cfg.base ?? 'principal_juros';
    exigir(['principal', 'principal_juros'].includes(base), `${CONTRIBUICOES[tipo].nome}: base deve ser "principal" ou "principal_juros".`);
    const periodos = (cfg.periodos ?? CONTRIBUICOES[tipo].periodos).map((p) => ({ ...p, de: normalizarData(p.de, false), ate: normalizarData(p.ate, true) }));
    const linhas = creditos.filter((x) => x.base_contribuicoes && x.valor_original > 0).map((x) => {
      const aliq = aliquotaEm(periodos, x.data);
      const comJ = base === 'principal_juros' && !!x.juros_desde;
      const it = atualizarLinha(prep, { tipo, descricao: `${CONTRIBUICOES[tipo].nome} s/ ${x.descricao}`, data: x.data, valor: r2(x.valor_original * aliq / 100),
        comJuros: comJ, inicioJuros: x.juros_desde, selicBase });
      return { ...it, verba: x.descricao, competencia: x.competencia, grupo: x.grupo, aliquota: aliq, base: x.valor_original, valor: it.total };
    });
    contribuicoes.push({ tipo, nome: CONTRIBUICOES[tipo].nome, base, periodos, linhas, valor_original: somar(linhas, 'valor_original'), total: somar(linhas) });
  }

  // Custas e despesas: a tabela do cálculo ou tabela e índices próprios (acessorios: { tabela?, juros?, correcao?,
  // custas: { tabela?, juros?, correcao? }, despesas: { ... } }; os campos de custas/despesas prevalecem sobre os comuns)
  const ac = e.acessorios ?? {};
  const prepDe = (x = {}) => {
    const tabela = x.tabela ?? ac.tabela, correcao = x.correcao ?? ac.correcao, jurosAc = x.juros ?? ac.juros;
    const temCorr = Array.isArray(correcao) && correcao.length > 0;
    if ((!tabela || tabela === idTab) && !temCorr && jurosAc == null) return prep;
    return preparar({ idx, idTab: tabela || idTab, fases: 'pre', juros: jurosAc ?? e.juros, opcoes: e.opcoes, dataFinal: e.data_calculo,
      correcao: temCorr ? correcao : (!tabela || tabela === idTab ? e.correcao : null) });
  };
  const prepCustas = prepDe(ac.custas), prepDesp = prepDe(ac.despesas);
  const nomeAc = (pp) => (pp === prep ? null : pp.tabela.personalizada ? `${pp.tabela.nome} (${descreverIndices(pp.tabela.indices)})` : pp.tabela.nome);
  const acessorio = (lista, grupo, prepAc) => (lista ?? []).map((c, i) => {
    const nome = c.descricao || `${grupo} ${i + 1}`;
    exigir(c.data && reData.test(c.data) && c.data <= e.data_calculo, `${nome}: data inválida ou posterior ao cálculo.`);
    exigir(numero(c.valor), `${nome}: valor inválido.`);
    return atualizarLinha(prepAc, { tipo: 'custas', descricao: nome, data: c.data, valor: c.valor, comJuros: !!c.juros_desde && !prepAc.tabela.semJuros, inicioJuros: c.juros_desde,
      extra: { grupo, fls: c.fls ?? null } });
  });
  const custas = acessorio(e.custas, 'Custas', prepCustas);
  const despesas = acessorio(e.despesas, 'Despesa', prepDesp);

  const baseCondenacao = e.base_honorarios_externa ?? creditos.filter((x) => x.base_honorarios).reduce((s, x) => s + x.total, 0);
  const honorarios = (e.honorarios ?? []).filter((h) => h && h.criterio && h.criterio !== 'nenhum')
    .map((h, i) => calcularHonorario(h, i, { idx, e, baseCondenacao, avisos }));

  const totais = {
    principal: somar(creditos, 'principal'), juros_corrigidos: somar(creditos, 'juros_corrigidos'), juros_adicionados: somar(creditos, 'juros_adicionados'),
    condenacao: somar(creditos), descontos_informados: somar(deducoesInf), contribuicoes: r2(contribuicoes.reduce((s, c) => s + c.total, 0)),
    custas: somar(custas), despesas: somar(despesas), honorarios: somar(honorarios)
  };
  totais.juros = r2(totais.juros_corrigidos + totais.juros_adicionados);
  totais.descontos = r2(totais.descontos_informados + totais.contribuicoes);
  totais.liquido_credor = r2(totais.condenacao - totais.descontos);
  totais.geral = r2(totais.condenacao + totais.custas + totais.despesas + totais.honorarios);

  // Resumo por verba lançada (grupos mensais "encolhidos")
  for (const g of grupos) {
    const its = itens.filter((x) => x.grupo === g.indice);
    Object.assign(g, { tipo_nome: TIPOS_VERBA[g.tipo]?.nome, classe: TIPOS_VERBA[g.tipo]?.classe, valor_original: somar(its, 'valor_original'), principal: somar(its, 'principal'),
      juros_corrigidos: somar(its, 'juros_corrigidos'), juros_adicionados: somar(its, 'juros_adicionados'), total: somar(its),
      incide_juros: its.some((x) => x.juros_desde), base_honorarios: its.some((x) => x.base_honorarios) });
  }

  if (juros.flags.lacuna) avisos.push('Há dias com mora sem período de juros definido: neles não foram aplicados juros.');
  if (verbas.some((v) => mesDe(v.vencimento) < '1994-07')) avisos.push('Valores anteriores a 07/1994 considerados na moeda da época e convertidos para R$ conforme a tabela.');
  if (tabela.selic && selicBase === 'principal') avisos.push(`Selic só sobre o principal: os juros apurados antes da Selic ficaram ${textoJurosAnteriores(o)} durante a Selic.`);
  if (contribuicoes.some((c) => c.base === 'principal')) avisos.push('Contribuições calculadas só sobre o principal de cada verba (sem os juros), atualizadas pela mesma tabela.');

  return {
    versao: VERSAO, fase: 'pre', ...parametros(idTab, tabela, jur, o, { selic_base: selicBase }),
    data_calculo: e.data_calculo, atualizado_ate: mesBR(mesFinal), termo_inicial_juros: termo,
    juros_efetivos: termo && itens.some((x) => x.juros_desde) ? jurosEfetivos({ inicio: termo, fim: e.data_calculo, periodos: jur.periodos, trava }) : [],
    indices_gerados_em: idx.gerado_em ?? null, acessorios_tabela: nomeAc(prepCustas) && nomeAc(prepCustas) === nomeAc(prepDesp) ? nomeAc(prepCustas) : null,
    custas_tabela: nomeAc(prepCustas), despesas_tabela: nomeAc(prepDesp),
    tabela_juros: itens.some((x) => x.juros_desde) ? tabelaDeJuros(juros, termo, e.data_calculo) : [],
    tabela_indices: tabelaDeIndices(prep, idx, itens, mesFinal),
    indice_serie: fatFinal?.serie ?? null, indice_final: fatFinal?.fator ?? null,
    grupos, itens, creditos, deducoes: deducoesInf, contribuicoes, custas, despesas, honorarios, totais, avisos
  };
}

// ---------------------------------------------------------------------------
// Honorários de sucumbência
//   criterio: 'art85' (escalonado sobre a condenação), 'percentual', 'valor_fixo' (§8º),
//             'proveito' (proveito econômico = diferença entre o valor do autor e o do réu)
//   polo: 're' (Fazenda ré: IPCA-E + juros; Selic só no período da EC 113; depois EC 136; correção
//         desde o arbitramento, juros desde o trânsito) ou 'autora' (Selic desde o arbitramento)
//   majoracoes: [{ descricao, pp }] (art. 85, §11), somadas em cada faixa até o teto
// ---------------------------------------------------------------------------
const fmtPct = (v) => String(v).replace('.', ',');
export function padraoHonorarios(polo) {
  return polo === 'autora' ? { tabela: 'selic-pura', juros: 'nenhum' } : { tabela: 'padrao-ec136', juros: 'padrao' };
}
function calcularHonorario(h, i, { idx, e, baseCondenacao, avisos }) {
  const descricao = h.descricao || `Honorários ${i + 1}`;
  const polo = h.polo === 'autora' ? 'autora' : 're';
  const pad = padraoHonorarios(polo);
  const idT = h.tabela ?? pad.tabela;
  const jurosH = h.juros ?? (h.tabela ? TABELAS[h.tabela]?.jurosPadrao : pad.juros) ?? 'nenhum';
  const opc = { ...e.opcoes, selic_sem_mora: 'selic', ...h.opcoes };
  const majs = (h.majoracoes ?? (h.majoracao_pp ? [{ descricao: 'Majoração recursal', pp: h.majoracao_pp }] : [])).filter((m) => m && Number(m.pp));
  const somaMaj = majs.reduce((s, m) => s + Number(m.pp), 0);
  const txtMaj = majs.length ? ' + majoração recursal (§11): ' + majs.map((m) => `${fmtPct(m.pp)} p.p.${m.descricao ? ` (${m.descricao})` : ''}`).join(' + ') : '';
  const comum = { descricao, polo, polo_nome: polo === 'autora' ? 'Fazenda autora' : 'Fazenda ré', majoracoes: majs };
  const escalonar = (base, dataSm) => honorariosArt85({ base, data_sm: dataSm ?? e.data_calculo, percentuais: h.percentuais, majoracoes: majs });

  if (h.criterio === 'art85' || h.criterio === 'percentual') {
    const base = h.base_valor ?? baseCondenacao;
    exigir(base > 0, `${descricao}: não há base de cálculo (informe verbas ou o valor da base).`);
    const origem = h.base_valor != null ? 'base informada' : 'condenação atualizada';
    if (h.criterio === 'art85') {
      const det = escalonar(base, h.data_sm);
      return { ...comum, criterio: `Art. 85, §§3º e 5º, CPC (escalonado sobre a ${origem})${txtMaj}`, base: r2(base), detalhe_faixas: det, total: r2(det.total) };
    }
    exigir(numero(h.percentual) && h.percentual >= 0, `${descricao}: informe o percentual.`);
    const pct = h.percentual + somaMaj;
    return { ...comum, criterio: `${fmtPct(h.percentual)}% sobre a ${origem}${txtMaj}${somaMaj ? ` = ${fmtPct(r2(pct))}%` : ''}`, base: r2(base), percentual: pct, total: r2(base * pct / 100) };
  }

  if (h.criterio === 'valor_fixo') {
    validarData(h.data_arbitramento, `${descricao}: a data do arbitramento`);
    exigir(numero(h.valor) && h.valor > 0, `${descricao}: informe o valor.`);
    const prep = preparar({ idx, idTab: idT, fases: 'pre', juros: jurosH, opcoes: opc, dataFinal: e.data_calculo, correcao: h.correcao });
    let jd = prep.tabela.semJuros ? null : (h.data_transito ?? h.juros_desde ?? null);
    if (jd) { validarData(jd, `${descricao}: a data do trânsito em julgado`); if (jd < h.data_arbitramento) jd = h.data_arbitramento; }
    if (!jd && !prep.tabela.semJuros && jurosH !== 'nenhum') avisos.push(`${descricao}: sem a data do trânsito em julgado, não foram aplicados juros moratórios (art. 85, §16).`);
    const it = atualizarLinha(prep, { tipo: 'honorarios', descricao, data: h.data_arbitramento, valor: h.valor, comJuros: !!jd, inicioJuros: jd });
    return { ...it, ...comum, tabela_nome: prep.tabela.nome, juros_modelo_nome: prep.jur.modelo ? MODELOS_JUROS[prep.jur.modelo].nome : 'períodos definidos',
      criterio: `Valor fixo (art. 85, §8º) · ${comum.polo_nome} · ${prep.tabela.nome}, desde o arbitramento (${dataBR(h.data_arbitramento)})` +
        (jd ? `; juros desde ${dataBR(jd)} (trânsito, §16)` : '; sem juros moratórios') };
  }

  if (h.criterio === 'proveito') {
    const A = h.autor ?? {}, R = h.reu ?? {};
    for (const [x, n] of [[A, 'do autor'], [R, 'do réu']]) {
      exigir(numero(x.valor) && x.valor >= 0, `${descricao}: informe o valor ${n}.`);
      validarData(x.data, `${descricao}: a data-base do valor ${n}`);
      exigir(x.data <= e.data_calculo, `${descricao}: data-base do valor ${n} posterior ao cálculo.`);
    }
    const dataComum = h.data_base_comum ?? (A.data > R.data ? A.data : R.data);
    validarData(dataComum, `${descricao}: a data-base comum`);
    const fases = 'pre';
    const eqA = atualizarAvulso({ idx, idTab: idT, fases, opcoes: opc, correcao: h.correcao, de: A.data, ate: dataComum, valor: A.valor, descricao: 'Valor do autor' });
    const eqR = atualizarAvulso({ idx, idTab: idT, fases, opcoes: opc, correcao: h.correcao, de: R.data, ate: dataComum, valor: R.valor, descricao: 'Valor do réu' });
    const diferenca = r2(Math.abs(eqA.total - eqR.total));
    exigir(diferenca > 0, `${descricao}: não há diferença entre os valores do autor e do réu.`);
    const at = atualizarAvulso({ idx, idTab: idT, fases, opcoes: opc, correcao: h.correcao, de: dataComum, ate: e.data_calculo, valor: diferenca, descricao: 'Proveito econômico (diferença)' });
    const base = at.total;
    const proveito = { autor: { ...A, equalizado: eqA.total }, reu: { ...R, equalizado: eqR.total }, data_base_comum: dataComum, diferenca, base_atualizada: base,
      tabela_nome: at.tabela_nome ?? TABELAS[idT].nome, atualizacao: { descricao: 'Proveito econômico (diferença)', data: dataComum, valor_original: diferenca, principal: at.principal ?? base,
        juros_corrigidos: 0, juros_adicionados: 0, total: base, juros_desde: null, detalhe: at.detalhe, memoria: at.memoria } };
    const txtBase = `proveito econômico (${moedaTxt(eqA.total)} − ${moedaTxt(eqR.total)} em ${dataBR(dataComum)} = ${moedaTxt(diferenca)}, atualizado pela ${at.tabela_nome ?? TABELAS[idT].nome} até ${dataBR(e.data_calculo)})`;
    if (numero(h.percentual) && h.calculo === 'percentual') {
      const pct = h.percentual + somaMaj;
      return { ...comum, criterio: `${fmtPct(h.percentual)}% sobre o ${txtBase}${txtMaj}`, base: r2(base), percentual: pct, proveito, total: r2(base * pct / 100) };
    }
    const det = escalonar(base, h.data_sm);
    return { ...comum, criterio: `Art. 85, §§3º e 5º, CPC (escalonado sobre o ${txtBase})${txtMaj}`, base: r2(base), detalhe_faixas: det, proveito, total: r2(det.total) };
  }
  throw new Error(`${descricao}: critério deve ser art85, percentual, valor_fixo, proveito ou nenhum.`);
}
const moedaTxt = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------------------------------------------------------------------------
// PÓS-REQUISITORIAL
// ---------------------------------------------------------------------------
export function calcularPos(e, idx) {
  const nat = e.natureza ?? 'geral';
  exigir(['geral', 'tributaria'].includes(nat), `Natureza "${nat}" inválida.`);
  // Crédito de natureza tributária: Tabela Selic em todo o período
  const idTab = nat === 'tributaria' ? 'pos-selic' : (e.tabela ?? 'pos-cnj303');
  const tabela = obterTabela(idTab, 'pos');
  for (const [c, n] of [['data_base', 'a data-base da conta'], ['apresentacao', 'a data de apresentação'], ['data_calculo', 'a data do cálculo'], ['requisitorio', 'a espécie de requisitório']]) exigir(e[c], `Informe ${n}.`);
  exigir(e.apresentacao >= e.data_base || e._apresentacao_anterior, 'A apresentação não pode ser anterior à data-base da conta.');
  exigir(e.data_calculo >= e.data_base, 'A data do cálculo não pode ser anterior à data-base da conta.');
  exigir(mesDe(e.data_base) >= tabela.mesMin, `A tabela começa em ${mesBR(tabela.mesMin)}.`);
  const susp = periodoSuspensao({ requisitorio: e.requisitorio, apresentacao: e.apresentacao, exercicio: e.exercicio, prazo_rpv: e.opcoes?.prazo_rpv });
  // Meses-índice sem Selic (só correção) na suspensão: como nos demonstrativos da PGE, a conversão de índice ocorre
  // na véspera do início (fator do mês dessa data) e no último dia (fator do mês dessa data)
  const suspDe = mesDe(somaDias(susp.de, -1)), suspAte = mesDe(susp.ate);
  const mesSuspenso = (m) => m >= suspDe && m < suspAte;
  // Requisitório expedido antes de 01/08/2025 e pago depois: EC 136 desde 08/2025 (padrão) ou Selic até o pagamento
  const o0 = { ...OPCOES_PADRAO, ...e.opcoes };
  const personal = Array.isArray(e.correcao) && e.correcao.length > 0;
  const selicAtePagamento = !personal && o0.ec136_anteriores === 'selic' && e.apresentacao < MARCOS.ec136pos && !!tabela.ec136 && !!tabela.selic && e.data_calculo >= MARCOS.ec136pos;
  const abrir = (x) => { const xs = listaInt(x); return xs.length ? [...xs.slice(0, -1), { ...xs.at(-1), ate: null }] : x; };
  const ajusteTabela = selicAtePagamento ? (t) => ({ ...t, selic: abrir(t.selic), trava: t.trava ? abrir(t.trava) : null, ec136: null }) : null;
  const prep = preparar({ idx, idTab, fases: 'pos', juros: e.juros, opcoes: e.opcoes, dataFinal: e.data_calculo, natureza: nat,
    ctx: { apresentacao: e.apresentacao }, suspensao: susp, mesSuspenso, ajusteTabela, correcao: e.correcao });
  const { o, jur, trava, juros, passosDe } = prep;
  exigir(['nao', 'principal', 'ec136'].includes(o.juros_honorarios), 'Juros sobre honorários e despesas: use "nao", "principal" ou "ec136".');

  // Valores requisitados (aceita o formato antigo {principal, juros})
  let valores = [];
  for (const v of e.valores ?? []) {
    if (v.tipo) valores.push(v);
    else {
      if (v.principal) valores.push({ tipo: 'principal', descricao: v.descricao ? `${v.descricao} (principal)` : 'Principal', valor: v.principal });
      if (v.juros) valores.push({ tipo: 'juros', descricao: v.descricao ? `${v.descricao} (juros)` : 'Juros moratórios', valor: v.juros });
    }
  }
  valores = valores.map((v, i) => {
    const t = TIPOS_VERBA[v.tipo];
    exigir(t, `Valor ${i + 1}: tipo "${v.tipo}" inválido.`);
    exigir(numero(v.valor) && v.valor >= 0, `${v.descricao || t.nome}: valor inválido.`);
    return { ...v, descricao: v.descricao || t.nome, t };
  });
  exigir(valores.some((v) => v.t.classe === 'credito' && v.valor > 0), 'Informe ao menos um valor requisitado.');

  const mesFinal = mesDe(e.data_calculo);
  const inicioJuros = somaDias(e.data_base, 1);
  const acessorio = (v) => ['honorarios', 'custas'].includes(v.tipo);
  const linhas = valores.map((v) => {
    const jurosLinha = acessorio(v) ? (v.incide_juros ?? o.juros_honorarios !== 'nao') : (v.incide_juros ?? v.t.juros);
    const l = { P: 0, J: 0, A: 0, juros: v.t.classe === 'credito' && v.tipo !== 'juros' && !!jurosLinha, memoria: v.t.classe === 'credito',
      soEC136: acessorio(v) && o.juros_honorarios === 'ec136' };
    l[v.t.componente] = v.valor;
    return l;
  });
  const todos = passosDe({ mesInicio: mesDe(e.data_base), inicioJuros, selicBase: 'total' });
  const detalhe = [];
  detalhe.porLinha = true;
  // Eventos na data em que ocorrem: renúncia ao excedente e pagamentos (proporcionais ou por rubrica)
  const grupos = new Map();
  for (const pg of e.pagamentos ?? []) {
    validarData(pg.data, 'a data do pagamento');
    exigir(numero(pg.valor) && pg.valor >= 0, `Pagamento de ${dataBR(pg.data)}: valor inválido.`);
    const chave = `${pg.data}|${pg.rubrica ? 'r' : 'p'}|${pg.rubrica ? '' : grupos.size}`;
    if (!grupos.has(chave)) grupos.set(chave, { tipo: 'pagamento', data: pg.data, porRubrica: !!pg.rubrica, itens: [] });
    grupos.get(chave).itens.push(pg);
  }
  const eventos = [...grupos.values()];
  if (e.renuncia && e.renuncia.data) {
    validarData(e.renuncia.data, 'a data da renúncia');
    exigir(e.requisitorio === 'rpv', 'A renúncia ao excedente só se aplica a RPV/OPV.');
    eventos.push({ tipo: 'renuncia', data: e.renuncia.data });
  }
  eventos.sort((x, y) => x.data.localeCompare(y.data) || (x.tipo === 'renuncia' ? -1 : 1));
  const pagos = [];
  const avisos0 = [];
  let renuncia = null;
  let k = 0;
  const totalCredito = () => linhas.reduce((s, l) => s + (l.memoria ? l.P + l.J + l.A : 0), 0);
  const escalar = (l, f) => { l.P *= f; l.J *= f; l.A *= f; };
  const marcar = (tipo, ev, extra) => detalhe.push({ tipo, data: ev.data, ...extra,
    P: linhas.reduce((s, l) => s + (l.memoria ? l.P : 0), 0), J: linhas.reduce((s, l) => s + (l.memoria ? l.J : 0), 0), A: linhas.reduce((s, l) => s + (l.memoria ? l.A : 0), 0),
    L: linhas.map((l) => [l.P, l.J, l.A]) });
  const iniJ = inicioJuros;
  for (const ev of eventos) {
    exigir(ev.data > e.data_base && ev.data <= e.data_calculo, `${ev.tipo === 'renuncia' ? 'Renúncia' : 'Pagamento'} de ${dataBR(ev.data)} fora do intervalo entre a data-base e a data do cálculo.`);
    const mesEv = mesDe(ev.data);
    const ate = todos.findIndex((p, i) => i >= k && (p.mes >= mesEv));
    const fim = ate < 0 ? todos.length : ate;
    evoluir(linhas, todos.slice(k, fim), detalhe); k = fim;
    // Juros dos dias do mês do evento até a data (o restante do mês fica para o saldo). Como no sistema da PGE,
    // o pagamento leva os juros do próprio dia; na renúncia, o dia já corre sobre o crédito reduzido.
    const dEv = Math.min(30, Number(ev.data.slice(8, 10))) - (ev.tipo === 'renuncia' ? 1 : 0);
    const passoMes = todos[k] && todos[k].mes === mesEv ? todos[k] : null;
    if (passoMes && passoMes.jurosTaxa && linhas.some((l) => l.juros)) {
      const ini = mesDe(iniJ) === mesEv ? Number(iniJ.slice(8, 10)) : (iniJ <= `${mesEv}-01` ? 1 : 31);
      const fimMes = passoMes.tipo === 'juros' ? Math.min(30, Number(e.data_calculo.slice(8, 10))) : 30;
      if (ini <= Math.max(dEv, 1) && dEv < fimMes + 1) {
        const antes = dEv >= ini ? juros.doMes(mesEv, ini, Math.min(dEv, fimMes)) : { taxa: 0, dias: 0 };
        for (const l of linhas) if (l.juros && (!l.soEC136 || passoMes.ec136)) l.A += l.P * antes.taxa;
        const depois = dEv < fimMes ? juros.doMes(mesEv, Math.max(ini, dEv + 1), fimMes) : { taxa: 0, dias: 0 };
        todos[k] = { ...passoMes, jurosTaxa: depois.taxa, jurosDias: depois.dias, jurosRotulo: depois.dias ? `juros ${depois.dias} dia(s)` : null };
      }
    }
    // Rubrica de juros: na renúncia e nos pagamentos por rubrica, os juros adicionados ao principal passam para ela
    const iJur = valores.findIndex((v) => v.tipo === 'juros');
    const juntarJuros = () => { if (iJur >= 0) for (let i = 0; i < linhas.length; i++) if (i !== iJur && valores[i].t.classe === 'credito' && !acessorio(valores[i])) { linhas[iJur].J += linhas[i].A; linhas[i].A = 0; } };
    if (ev.tipo === 'renuncia') {
      juntarJuros();
      const base = linhas.map((l, i) => (valores[i].t.classe === 'credito' && !acessorio(valores[i]) ? l.P + l.J + l.A : 0)).reduce((s, x) => s + x, 0);
      const criterio = e.renuncia.criterio === 'tema792' ? 'tema792' : 'apj';
      const tApj = tetoRPV(e.data_base, idx, { dataLei: ev.data, dataUfesp: ev.data });
      const t792 = tetoRPV(e.data_base, idx, { transito: e.transito_julgado ?? null, dataUfesp: e.data_base });
      const conta = (t) => (t && t.teto ? { ...t, valor_antes: r2(base), excede: base > t.teto + 0.004, valor_depois: r2(Math.min(base, t.teto)), renunciado: r2(Math.max(0, base - t.teto)),
        fator: base > t.teto ? t.teto / base : 1 } : null);
      const op = { apj: conta(tApj), tema792: conta(t792) };
      const esc = op[criterio];
      exigir(esc, 'Renúncia: não há UFESP para a data escolhida.');
      if (esc.excede) for (let i = 0; i < linhas.length; i++) if (!acessorio(valores[i])) escalar(linhas[i], esc.fator);
      renuncia = { data: ev.data, criterio, ...esc, opcoes: op, sem_trânsito: !e.transito_julgado };
      marcar('renuncia', ev, { descricao: `Renúncia ao excedente (${criterio === 'apj' ? 'tese da APJ' : 'Tema 792/STF'})`, valor: esc.renunciado, saldo_antes: base, fator: esc.fator });
      continue;
    }
    if (!ev.porRubrica) {
      for (const pg of ev.itens) {
        const saldo = totalCredito();
        exigir(pg.valor <= saldo + 0.005, `Pagamento de ${dataBR(pg.data)} maior que o saldo (${r2(saldo)}).`);
        const f = saldo ? 1 - pg.valor / saldo : 1;
        for (const l of linhas) escalar(l, f);
        pagos.push({ data: pg.data, valor: pg.valor, descricao: pg.descricao ?? 'Pagamento', forma: 'proporcional', saldo_antes: r2(saldo), saldo_depois: r2(saldo - pg.valor) });
        marcar('pagamento', ev, { valor: pg.valor, descricao: pg.descricao ?? 'Pagamento', saldo_antes: saldo, fator: f, forma: 'proporcional' });
      }
      continue;
    }
    // Por rubrica (como o sistema da PGE)
    juntarJuros();
    const saldo = totalCredito();
    const rub = [];
    for (const pg of ev.itens) {
      const alvo = String(pg.rubrica).trim().toLowerCase();
      const i = valores.findIndex((v) => v.descricao.trim().toLowerCase() === alvo);
      exigir(i >= 0, `Pagamento de ${dataBR(pg.data)}: rubrica "${pg.rubrica}" não está na conta requisitada.`);
      const l = linhas[i], tot = l.P + l.J + l.A;
      // Pago a maior na rubrica: o saldo fica negativo (excesso), atualizado pelos mesmos critérios
      if (pg.valor > tot + 0.005) avisos0.push(`Pagamento de ${dataBR(pg.data)}: ${valores[i].descricao} pago a maior (${moedaTxt(pg.valor)} para saldo de ${moedaTxt(tot)}); saldo negativo de ${moedaTxt(tot - pg.valor)}.`);
      if (tot) escalar(l, 1 - pg.valor / tot); else l.P -= pg.valor;
      rub.push({ rubrica: valores[i].descricao, valor: pg.valor, saldo_antes: r2(tot), saldo_depois: r2(tot - pg.valor) });
    }
    const pagoCred = rub.filter((x) => valores.find((v) => v.descricao === x.rubrica).t.classe === 'credito').reduce((s, x) => s + x.valor, 0);
    pagos.push({ data: ev.data, valor: r2(pagoCred), descricao: ev.itens[0].descricao ?? 'Pagamento', forma: 'rubrica', rubricas: rub, saldo_antes: r2(saldo), saldo_depois: r2(totalCredito()) });
    marcar('pagamento', ev, { valor: pagoCred, descricao: ev.itens[0].descricao ?? 'Pagamento por rubrica', saldo_antes: saldo, fator: saldo ? totalCredito() / saldo : 1, forma: 'rubrica', rubricas: rub });
  }
  evoluir(linhas, todos.slice(k), detalhe);

  // Memória por rubrica (deduções e patronais: só correção, mostradas mês a mês como o principal)
  const detalheDe = (i) => detalhe.map((d) => (d.L ? { ...d, P: d.L[i][0], J: d.L[i][1], A: d.L[i][2], L: undefined } : d));
  const itens = valores.map((v, i) => ({ tipo: v.tipo, tipo_nome: v.t.nome, classe: v.t.classe, descricao: v.descricao, valor_original: v.valor,
    incide_juros: linhas[i].juros, ...resultadoLinha(linhas[i]), ...(v.t.classe !== 'credito' ? { detalhe: detalheDe(i) } : {}) }));
  for (const d of detalhe) delete d.L;
  const creditos = itens.filter((x) => x.classe === 'credito');
  const deducoes = itens.filter((x) => x.classe === 'deducao');
  const patronais = itens.filter((x) => x.classe === 'patronal');

  // IRRF (RRA): base = principal + juros moratórios atualizados na data do depósito ("total", padrão)
  // ou só o principal ("principal"), menos a contribuição previdenciária
  let irrf = null;
  const irrfBase = e.irrf_base ?? 'total';
  exigir(['total', 'principal'].includes(irrfBase), 'Base do IRRF deve ser "total" ou "principal".');
  if (e.irrf !== false && nat !== 'tributaria') {
    const tributaveis = creditos.filter((x) => x.tipo === 'principal' || (irrfBase === 'total' && x.tipo === 'juros'));
    const basePrincipal = somar(creditos.filter((x) => x.tipo === 'principal'), 'principal');
    const baseBruta = irrfBase === 'total' ? somar(tributaveis) : basePrincipal;
    const prev = somar(deducoes.filter((x) => TIPOS_VERBA[x.tipo].previdencia));
    const base = Math.max(0, baseBruta - prev);
    irrf = { ...irrfRRA({ base, meses: e.rra_meses ?? 1, mesPagamento: mesFinal }), base_tipo: irrfBase, base_bruta: r2(baseBruta), base_principal: basePrincipal,
      base_juros: r2(baseBruta - basePrincipal), base_previdencia: prev };
  }

  const totais = {
    principal: somar(creditos, 'principal'), juros_corrigidos: somar(creditos, 'juros_corrigidos'), juros_adicionados: somar(creditos, 'juros_adicionados'),
    requisitado: somar(creditos), deducoes: somar(deducoes), irrf: irrf ? irrf.imposto : 0, patronal: somar(patronais)
  };
  totais.juros = r2(totais.juros_corrigidos + totais.juros_adicionados);
  totais.total_atualizado = r2(totais.requisitado + totais.patronal);
  totais.total_pago = r2(totais.requisitado - totais.deducoes - totais.irrf);
  totais.geral = totais.total_atualizado;

  const avisos = [...avisos0];
  if (nat === 'tributaria' && e.tabela && e.tabela !== 'pos-selic') avisos.push('Natureza tributária: aplicada a Tabela Selic em todo o período (a tabela escolhida foi desconsiderada).');
  if (e.data_calculo > susp.ate) avisos.push(`Cálculo posterior ao fim do ${susp.rotulo.charAt(0).toLowerCase() + susp.rotulo.slice(1)}: juros retomados em ${dataBR(somaDias(susp.ate, 1))}.`);
  if (idTab === 'sp-pos' && e.apresentacao <= o.limite_modulacao_tr) avisos.push('Requisitório expedido até 25/03/2015: TR de 12/2009 a 03/2015 (modulação das ADIs 4357/4425).');
  if (juros.flags.lacuna) avisos.push('Há dias com mora sem período de juros definido: neles não foram aplicados juros.');
  if (irrf && creditos.some((x) => x.tipo === 'honorarios' && x.total > 0)) avisos.push('IRRF calculado sobre o crédito do credor; honorários não incluídos.');

  // Teto da RPV (UFESP do ano da data-base): crédito do credor, sem honorários e custas
  if (selicAtePagamento) avisos.push('Requisitório expedido antes de 01/08/2025: Selic até o pagamento, sem a EC 136 (opção escolhida).');
  if (linhas.some((l) => l.soEC136)) avisos.push('Honorários e despesas: só os juros de 2% a.a. da EC 136 (desde 01/08/2025).');
  else if (valores.some((v, i) => acessorio(v) && linhas[i].juros)) avisos.push('Honorários e despesas com os mesmos juros do principal.');
  // Teto da RPV: lei vigente no trânsito em julgado da fase de conhecimento (Tema 792/STF), UFESP do ano da data-base;
  // crédito do credor, sem honorários e custas
  const teto = tetoRPV(e.data_base, idx, { transito: e.transito_julgado ?? null });
  const valorRPV = r2(valores.filter((v) => v.t.classe === 'credito' && !acessorio(v)).reduce((s, v) => s + v.valor, 0));
  const avTeto = avisoTetoRPV(teto, valorRPV, e.requisitorio);
  const alertas = avTeto?.alerta && !(renuncia) ? [avTeto.texto] : [];
  if (avTeto && avTeto.excede && (!avTeto.alerta || renuncia)) avisos.push(avTeto.texto);
  if (renuncia) avisos.push(renuncia.excede
    ? `Renúncia ao excedente em ${dataBR(renuncia.data)} (${renuncia.criterio === 'apj' ? 'tese da APJ: lei e UFESP da data da renúncia' : 'Tema 792/STF: lei do trânsito e UFESP da data-base'}): crédito de ${moedaTxt(renuncia.valor_antes)} reduzido ao teto de ${moedaTxt(renuncia.teto)}; renunciados ${moedaTxt(renuncia.renunciado)}.`
    : `Renúncia em ${dataBR(renuncia.data)}: o crédito (${moedaTxt(renuncia.valor_antes)}) não passava do teto (${moedaTxt(renuncia.teto)}); nada a cortar.`);
  if (e.requisitorio === 'rpv' && !e.transito_julgado) avisos.push('Trânsito em julgado da fase de conhecimento não informado: a lei do teto de RPV foi escolhida pela data-base da conta.');
  return {
    versao: VERSAO, fase: 'pos', ...parametros(idTab, prep.tabela, jur, o, { selic_base: 'total' }),
    requisitorio: e.requisitorio, natureza: nat, data_base: e.data_base, apresentacao: e.apresentacao, data_calculo: e.data_calculo,
    atualizado_ate: mesBR(mesFinal), indices_gerados_em: idx.gerado_em ?? null, rra_meses: irrf ? irrf.meses : null,
    periodo_suspensao: susp, juros_efetivos: tabela.semJuros || !linhas.some((l) => l.juros) ? [] : jurosEfetivos({ inicio: inicioJuros, fim: e.data_calculo, periodos: jur.periodos, trava, suspensao: susp, rotuloSuspensao: susp.rotulo }),
    itens, creditos, deducoes, patronais, irrf, pagamentos: pagos, renuncia, transito_julgado: e.transito_julgado ?? null, selic_ate_pagamento: selicAtePagamento,
    valores_originais: { requisitado: r2(valores.filter((v) => v.t.classe === 'credito').reduce((s, v) => s + v.valor, 0)) },
    totais, memoria: resumirMemoria(detalhe), detalhe, avisos,
    teto_rpv: teto ? { ...teto, valor: valorRPV, excede: !!avTeto?.excede, texto: avTeto?.texto ?? null } : null, alertas
  };
}

// ---------------------------------------------------------------------------
// Comparação de cenários (simulação pré e complementação pós)
// ---------------------------------------------------------------------------
const diferencas = (valores) => valores.map((v) => r2(v - valores[0]));
const pctDif = (valores) => valores.map((v) => (valores[0] ? (v / valores[0] - 1) * 100 : null));
function linhaComparacao(chave, rotulo, valores, extra = {}) {
  return { chave, rotulo, valores, diferencas: diferencas(valores), percentuais: pctDif(valores), ...extra };
}
function avisosCenarios(cenarios) {
  const todos = cenarios.map((c) => c.resultado.avisos);
  const comuns = todos[0].filter((a) => todos.every((l) => l.includes(a)));
  return [...comuns, ...cenarios.flatMap((c, i) => todos[i].filter((a) => !comuns.includes(a)).map((a) => `${c.nome}: ${a}`))];
}
function juntarCenario(base, c, fase) {
  const out = { ...base, ...c, fase, opcoes: { ...(base.opcoes ?? {}), ...(c.opcoes ?? {}) } };
  delete out.cenarios; delete out.nome;
  return out;
}
function textoJuros(r) {
  if (!r.usa_juros) return 'Não se aplicam (a tabela engloba os juros)';
  return r.juros_efetivos.length ? r.juros_efetivos.map((s) => `${dataBR(s.de)} a ${dataBR(s.ate)}: ${s.descricao}`).join('; ') : r.juros_modelo_nome;
}
function criteriosComparados(rs) {
  const linha = (rotulo, f) => ({ rotulo, valores: rs.map(f) });
  const out = [
    linha('Tabela', (r) => `${r.tabela_nome}: ${r.tabela_resumo}`),
    linha('Modelo de juros', (r) => (r.usa_juros ? r.juros_modelo_nome : '—')),
    linha('Juros aplicados', textoJuros),
    linha('Selic', (r) => (r.usa_selic ? `${r.selic_base === 'principal' ? 'só sobre o principal' : 'sobre a totalidade'}; ${r.selic_modo}` : 'não se aplica')),
    linha('Teto Selic (EC 136)', (r) => (r.tem_ec136 ? (r.teto_selic ? 'sim' : 'não') : 'não se aplica')),
    linha('Data do cálculo', (r) => dataBR(r.data_calculo))
  ];
  if (rs[0].fase === 'pre') out.splice(3, 0, linha('Termo inicial dos juros', (r) => (r.termo_inicial_juros ? dataBR(r.termo_inicial_juros) : '—')));
  else out.splice(3, 0, linha('Requisitório', (r) => `${r.requisitorio === 'rpv' ? 'RPV' : 'Precatório'} · data-base ${dataBR(r.data_base)} · ${r.periodo_suspensao.rotulo.toLowerCase()}: ${dataBR(r.periodo_suspensao.de)} a ${dataBR(r.periodo_suspensao.ate)}`),
    linha('IRRF (RRA)', (r) => (r.irrf ? `${r.irrf.meses} mês(es)` : 'não')));
  for (const l of out) l.diferente = l.valores.some((v) => v !== l.valores[0]);
  return out;
}

export function simularPre(e, idx) {
  const cen = e.cenarios ?? [];
  exigir(cen.length >= 2, 'Simulação: informe ao menos dois cenários.');
  const base = { ...e }; delete base.cenarios;
  const cenarios = cen.map((c, i) => {
    const nome = c.nome || `Cenário ${i + 1}`;
    try { return { nome, resultado: preQualquer(juntarCenario(base, c, 'pre'), idx) }; } catch (err) { throw new Error(`${nome}: ${err.message}`); }
  });
  const rs = cenarios.map((c) => c.resultado);
  const ROT = [['principal', 'Principal corrigido'], ['juros_corrigidos', 'Juros já apurados (corrigidos)'], ['juros_adicionados', 'Juros adicionados'],
    ['condenacao', 'Condenação (bruto)'], ['descontos', 'Descontos e contribuições'], ['liquido_credor', 'Líquido ao credor'], ['custas', 'Custas'],
    ['despesas', 'Despesas'], ['honorarios', 'Honorários'], ['geral', 'Total geral']];
  const totais = ROT.map(([k, rot]) => linhaComparacao(k, rot, rs.map((r) => r.totais[k]), { destaque: ['condenacao', 'liquido_credor', 'geral'].includes(k) }))
    .filter((l) => l.destaque || l.valores.some((v) => v));
  const verbas = rs[0].grupos.map((g, gi) => linhaComparacao(`g${gi}`, g.descricao, rs.map((r) => r.grupos[gi]?.total ?? 0),
    { periodo: g.de ? (g.de === g.ate ? mesBR(g.de) : `${mesBR(g.de)} a ${mesBR(g.ate)}`) : '', valor_original: g.valor_original, classe: g.classe }));
  return {
    versao: VERSAO, fase: 'simulacao', data_calculo: e.data_calculo, indices_gerados_em: idx.gerado_em ?? null,
    cenarios: cenarios.map((c) => ({ nome: c.nome, tabela_nome: c.resultado.tabela_nome, totais: c.resultado.totais, resultado: c.resultado })),
    comparacao: { criterios: criteriosComparados(rs), totais, verbas },
    avisos: avisosCenarios(cenarios)
  };
}

export function complementarPos(e, idx) {
  const cen = e.cenarios ?? [];
  exigir(cen.length === 2, 'Complementação: informe o cálculo pago e o cálculo devido.');
  const base = { ...e }; delete base.cenarios; delete base.saldo;
  const cenarios = cen.map((c, i) => {
    const nome = c.nome || (i ? 'Cálculo devido' : 'Cálculo pago');
    try { return { nome, resultado: posQualquer(juntarCenario(base, c, 'pos'), idx) }; } catch (err) { throw new Error(`${nome}: ${err.message}`); }
  });
  const rs = cenarios.map((c) => c.resultado);
  const [pago, devido] = rs;
  const ROT = [['principal', 'Principal corrigido'], ['juros_corrigidos', 'Juros já apurados (corrigidos)'], ['juros_adicionados', 'Juros adicionados'],
    ['requisitado', 'Total requisitado atualizado'], ['deducoes', 'Deduções legais (SPPREV, IAMSPE etc.)'], ['irrf', 'IRRF (RRA)'], ['patronal', 'Contribuições patronais'],
    ['total_atualizado', 'Total atualizado (desembolso do Estado)'], ['total_pago', 'Total pago (líquido ao credor)']];
  const totais = ROT.map(([k, rot]) => linhaComparacao(k, rot, rs.map((r) => r.totais[k]), { destaque: ['total_atualizado', 'total_pago'].includes(k) }))
    .filter((l) => l.destaque || l.valores.some((v) => v));
  // Rubricas da conta (casadas pela descrição; a conta pode ter sido alterada em um dos cenários)
  const nomes = [...new Set(rs.flatMap((r) => r.itens.map((x) => x.descricao)))];
  const rubricas = nomes.map((n) => {
    const its = rs.map((r) => r.itens.find((x) => x.descricao === n));
    const ref = its.find(Boolean);
    const sinal = ref.classe === 'deducao' ? -1 : 1;
    return linhaComparacao(n, n, its.map((x) => (x ? sinal * x.total : 0)), { classe: ref.classe, presenca: its.map(Boolean),
      valores_originais: its.map((x) => (x ? x.valor_original : null)) });
  });
  const dif = (k) => r2(devido.totais[k] - pago.totais[k]);
  const saldo = {};
  for (const k of ['principal', 'juros_corrigidos', 'juros_adicionados', 'juros', 'requisitado', 'deducoes', 'irrf', 'patronal', 'total_atualizado', 'total_pago']) saldo[k] = dif(k);
  const sit = (v) => (v > 0.004 ? 'a pagar (complementação)' : v < -0.004 ? 'a restituir pelo credor' : 'sem diferença');
  saldo.situacao = sit(saldo.total_atualizado);
  saldo.situacao_credor = sit(saldo.total_pago);
  // Quadro do saldo: o que é principal, o que é juros, deduções e patronais (devido - pago)
  const q = (chave, rotulo, op, k) => ({ chave, rotulo, op, pago: pago.totais[k], devido: devido.totais[k], saldo: saldo[k] });
  saldo.quadro = [
    q('principal', 'Principal corrigido', '', 'principal'),
    q('juros', 'Juros moratórios (já apurados + adicionados)', '+', 'juros'),
    q('requisitado', 'Total requisitado atualizado', '=', 'requisitado'),
    q('deducoes', 'Deduções legais (SPPREV, IAMSPE etc.)', '-', 'deducoes'),
    q('irrf', 'IRRF (RRA)', '-', 'irrf'),
    q('total_pago', 'Líquido ao credor', '=', 'total_pago'),
    q('patronal', 'Contribuições patronais', '+', 'patronal'),
    q('total_atualizado', 'Total (desembolso do Estado)', '=', 'total_atualizado')
  ].filter((l) => !['deducoes', 'irrf', 'patronal'].includes(l.chave) || l.pago || l.devido);

  // Atualização opcional do saldo até outra data: tabela do cálculo devido e continuação dos seus juros
  let saldoAtualizado = null;
  const sa = e.saldo;
  if (sa && sa.ate && sa.ate > e.data_calculo && Math.abs(saldo.total_atualizado) > 0.004) {
    validarData(sa.ate, 'a data de atualização do saldo');
    const idT = sa.tabela ?? devido.tabela;
    const jurosDevido = cen[1].juros ?? e.juros;
    const jurosSpec = sa.juros == null || sa.juros === 'continuar' ? (TABELAS[idT].semJuros ? 'nenhum' : (idT === devido.tabela ? jurosDevido : undefined)) : sa.juros;
    const prep = preparar({ idx, idTab: idT, fases: ['pos', 'estorno'], juros: jurosSpec, opcoes: { ...e.opcoes, ...cen[1].opcoes }, dataFinal: sa.ate, ctx: { apresentacao: e.apresentacao } });
    // Juros só continuam se o cálculo devido aplicava juros sobre o principal
    const comJ = !prep.tabela.semJuros && prep.jur.modelo !== 'nenhum' && devido.creditos.some((x) => x.incide_juros);
    const ini = somaDias(e.data_calculo, 1);
    const at = (tipo, valor, descricao, j = false) => atualizarLinha(prep, { tipo, descricao, data: e.data_calculo, valor, comJuros: j && comJ, inicioJuros: ini });
    const lp = at('principal', saldo.principal, 'Saldo: principal', true);
    const lj = at('juros', saldo.juros, 'Saldo: juros moratórios');
    const lpat = at('patronal', saldo.patronal, 'Saldo: contribuições patronais');
    const lded = at('outro', saldo.deducoes, 'Saldo: deduções legais');
    const lir = at('outro', saldo.irrf, 'Saldo: IRRF');
    const principal = lp.principal, juros = r2(lp.juros_adicionados + lj.total);
    saldoAtualizado = { ate: sa.ate, tabela_nome: prep.tabela.nome, juros_modelo_nome: comJ ? (prep.jur.modelo ? MODELOS_JUROS[prep.jur.modelo].nome : 'continuação dos juros do cálculo devido') : 'sem juros',
      juros_efetivos: comJ ? jurosEfetivos({ inicio: ini, fim: sa.ate, periodos: prep.jur.periodos, trava: prep.trava }) : [],
      principal, juros_anteriores: lj.total, juros_novos: lp.juros_adicionados, juros, requisitado: r2(principal + juros), deducoes: lded.total, irrf: lir.total, patronal: lpat.total,
      total_atualizado: r2(principal + juros + lpat.total), total_pago: r2(principal + juros - lded.total - lir.total), atualizacao: lp, linhas: [lp, lj, lpat, lded, lir] };
    saldoAtualizado.situacao = sit(saldoAtualizado.total_atualizado);
  }
  return {
    versao: VERSAO, fase: 'complementacao', data_calculo: e.data_calculo, indices_gerados_em: idx.gerado_em ?? null,
    requisitorio: e.requisitorio, data_base: e.data_base, apresentacao: e.apresentacao,
    cenarios: cenarios.map((c) => ({ nome: c.nome, tabela_nome: c.resultado.tabela_nome, totais: c.resultado.totais, resultado: c.resultado })),
    comparacao: { criterios: criteriosComparados(rs), totais, rubricas }, saldo, saldo_atualizado: saldoAtualizado,
    avisos: avisosCenarios(cenarios)
  };
}

// ---------------------------------------------------------------------------
// ESTORNOS: IRPF recolhido a maior (RRA) e contribuições
// ---------------------------------------------------------------------------
export function calcularEstorno(e, idx) {
  validarData(e.data_calculo, 'a data de atualização');
  const idTab = e.tabela ?? 'est-ipcae';
  const itensIn = e.itens ?? [];
  exigir(itensIn.length, 'Estorno: informe ao menos um valor (IRPF ou contribuição).');
  const dataRef = itensIn.map((x) => x.data_base).filter(Boolean).sort()[0] ?? e.data_calculo;
  const jurosSpec = e.juros ?? 'nenhum';
  const prep = preparar({ idx, idTab, fases: ['estorno', 'pos'], juros: jurosSpec, opcoes: e.opcoes, dataFinal: e.data_calculo, ctx: { apresentacao: e.apresentacao ?? dataRef } });
  const comJuros = !prep.tabela.semJuros && jurosSpec !== 'nenhum';
  const avisos = [];
  const itens = itensIn.map((it, i) => {
    validarData(it.data_base, `${it.descricao || `Item ${i + 1}`}: a data-base`);
    const inicio = it.juros_desde ?? e.juros_desde ?? somaDias(it.data_base, 1);
    if (it.tipo === 'irpf') {
      const nome = it.descricao || 'IRPF retido a maior (RRA)';
      exigir(numero(it.base) && it.base > 0, `${nome}: informe a base de cálculo do IRPF (rendimento tributável).`);
      const mo = Number(it.rra_original), mc = Number(it.rra_correto);
      exigir(mo >= 1 && mc >= 1, `${nome}: informe o número de meses (RRA) utilizado e o correto.`);
      const mesPg = mesDe(it.data_base);
      const original = irrfRRA({ base: it.base, meses: mo, mesPagamento: mesPg });
      const correto = irrfRRA({ base: it.base, meses: mc, mesPagamento: mesPg });
      const informado = numero(it.imposto_recolhido);
      const recolhido = informado ? it.imposto_recolhido : original.imposto;
      const dif = r2(recolhido - correto.imposto);
      if (dif <= 0) avisos.push(`${nome}: não há imposto retido a maior (diferença de ${moedaTxt(dif)}).`);
      const at = atualizarLinha(prep, { descricao: nome, data: it.data_base, valor: dif, comJuros: comJuros && dif > 0, inicioJuros: inicio });
      return { ...at, tipo: 'irpf', tipo_nome: 'IRPF (RRA)', base: it.base, rra_original: mo, rra_correto: mc, irrf_original: original, irrf_correto: correto,
        imposto_recolhido: recolhido, recolhido_informado: informado, imposto_devido: correto.imposto, diferenca: dif, fls: it.fls ?? null };
    }
    if (it.tipo === 'contribuicao') {
      const nome = it.descricao || 'Contribuição a restituir';
      exigir(numero(it.valor) && it.valor > 0, `${nome}: informe o valor.`);
      const at = atualizarLinha(prep, { descricao: nome, data: it.data_base, valor: it.valor, comJuros: comJuros && !!e.juros_contribuicoes, inicioJuros: inicio });
      return { ...at, tipo: 'contribuicao', tipo_nome: 'Contribuição', diferenca: it.valor, fls: it.fls ?? null };
    }
    throw new Error(`Item ${i + 1}: tipo deve ser "irpf" ou "contribuicao".`);
  });
  const totais = { original: somar(itens, 'diferenca'), correcao: r2(somar(itens, 'principal') - somar(itens, 'diferenca')), juros: somar(itens, 'juros_adicionados'), total: somar(itens) };
  if (prep.juros.flags.lacuna) avisos.push('Há dias sem período de juros definido: neles não foram aplicados juros.');
  return {
    versao: VERSAO, fase: 'estorno', ...parametros(idTab, prep.tabela, prep.jur, prep.o, { selic_base: 'total' }),
    data_calculo: e.data_calculo, atualizado_ate: mesBR(mesDe(e.data_calculo)), indices_gerados_em: idx.gerado_em ?? null,
    juros_efetivos: comJuros ? jurosEfetivos({ inicio: itens.map((x) => x.juros_desde).filter(Boolean).sort()[0], fim: e.data_calculo, periodos: prep.jur.periodos, trava: prep.trava }) : [],
    itens, totais, avisos
  };
}
