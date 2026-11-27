// Testes do motor. Rodar: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcular, resolverJuros } from '../motor/calculo.mjs';
import { periodoSuspensao } from '../motor/graca.mjs';
import { honorariosArt85 } from '../motor/honorarios.mjs';
import { irrfRRA } from '../motor/tributos.mjs';
import { modeloJuros } from '../motor/regras-sp.mjs';
import { intervaloMeses } from '../motor/datas.mjs';
import { carregarDados } from '../dados/carregar.mjs';

const real = carregarDados();
function sint(v = {}, sobrepor = {}) {
  const base = { ipcae: 1, ipca: 1, inpc: 1, tr: 0.1, selic: 1, poupanca_juros: 0.5, taxa_legal: 0.5, ...v };
  const series = {};
  for (const [k, val] of Object.entries(base)) {
    series[k] = Object.fromEntries(intervaloMeses('1980-01', '2028-01').map((m) => [m, val]));
    Object.assign(series[k], sobrepor[k] ?? {});
  }
  return { series, gerado_em: 'teste' };
}
const perto = (a, b, tol = 0.011) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
// Os testes antigos fixam Selic composta e sobre a totalidade (os padrões passaram a ser simples e só sobre o principal)
const pre = (x) => ({ fase: 'pre', tabela: 'tjsp-cnj303', juros: 'nenhum', selic_base: 'total', ...x, opcoes: { selic_modo: 'composta', ...x.opcoes } });
const pos = (x) => ({ fase: 'pos', tabela: 'pos-cnj303', requisitorio: 'precatorio', natureza: 'geral', ...x, opcoes: { selic_modo: 'composta', ...x.opcoes } });

// ---------------------------------------------------------------- Tabelas oficiais do TJSP
test('TJSP: todas as colunas reproduzem os fatores publicados (inclusive nas trocas de moeda)', () => {
  const mapa = { cnj303: 'tjsp-cnj303', modulada: 'tjsp-modulada', fazendas_tr: 'tjsp-fazendas-tr', inpc_ipca: 'tjsp-pratica-ipca', inpc_ipcae: 'tjsp-pratica-ipcae', ipcae_9201: 'ipcae' };
  const pares = [['1970-03', '1985-07'], ['1985-07', '1995-02'], ['1993-05', '1994-11'], ['1994-07', '2009-06'], ['2009-06', '2015-06'], ['2003-07', '2018-05'], ['2010-01', '2026-09']];
  for (const [col, tab] of Object.entries(mapa)) {
    const F = real.tjsp[col].fatores_amostra;
    for (const [a, b] of pares) {
      if (tab === 'ipcae' && a < '1992-01') continue;
      const r = calcular(pre({ tabela: tab, data_calculo: `${b}-15`, verbas: [{ vencimento: `${a}-15`, valor: 1e9 }] }), real);
      const esp = 1e9 * F[b] / F[a];
      assert.ok(Math.abs(r.totais.condenacao - esp) / esp < 2e-6, `${col} ${a}→${b}: ${r.totais.condenacao} vs ${esp}`);
    }
  }
});
test('TJSP: Tabela EC 113 (antes da Selic) e IPCA-E do TJSP onde o BCB diverge', () => {
  const F = real.tjsp.ec113.fatores_amostra;
  const r = calcular(pre({ tabela: 'tjsp-ec113', data_calculo: '2021-11-20', verbas: [{ vencimento: '2009-06-10', valor: 1e6 }] }), real);
  assert.ok(Math.abs(r.totais.condenacao - 1e6 * F['2021-11'] / F['2009-06']) < 3);
  assert.equal(real.series.ipcae['1993-05'], 28.81);
});
test('UFESP: variação pela tabela', () => {
  const r = calcular(pre({ tabela: 'ufesp', data_calculo: '2007-06-10', verbas: [{ vencimento: '2005-06-10', valor: 1000 }] }), real);
  perto(r.totais.condenacao, 1000 * 14.23 / 13.30);
});

// ---------------------------------------------------------------- Cálculo oficial (OPV 4958/2018, PGE/SP)
test('OPV 4958/2018: reproduz o demonstrativo oficial da PGE', () => {
  const r = calcular(JSON.parse(readFileSync(new URL('../exemplos/pos-opv-4958-2018.json', import.meta.url))), real);
  perto(r.creditos[0].principal, 10286.89, 0.02);
  perto(r.creditos[1].juros_corrigidos, 5981.80, 0.02);
  perto(r.totais.juros_adicionados, 10123.54, 0.5);
  perto(r.deducoes[0].total, 822.95, 0.02);
  perto(r.patronais[0].total, 822.95, 0.02);
  perto(r.irrf.imposto, 1717.62, 0.05);
  perto(r.totais.total_atualizado, 27215.18, 0.6);
  perto(r.totais.total_pago, 23851.66, 0.6);
  assert.deepEqual(r.juros_efetivos.map((s) => [s.de, s.ate, s.tipo]), [
    ['2003-07-31', '2009-06-29', 'fixo'], ['2009-06-30', '2018-05-13', 'poupanca'], ['2018-05-14', '2018-07-13', 'graca'],
    ['2018-07-14', '2021-12-08', 'poupanca'], ['2021-12-09', '2023-09-29', 'trava']]);
});

// ---------------------------------------------------------------- Juros
test('juros por dias (30/360): 12% a.a. de 16/01 a 15/03 = 60 dias = 2%', () => {
  const r = calcular(pre({ tabela: 'ipca', juros: 'fixo12', termo_inicial_juros: '2010-01-16', data_calculo: '2010-03-15',
    verbas: [{ vencimento: '2010-01-05', valor: 1000 }] }), sint({ ipca: 0 }));
  perto(r.itens[0].juros_adicionados, 20);
});
test('juros: períodos livres por data, com taxa ao mês ou ao ano', () => {
  const r = calcular(pre({ tabela: 'ipca', termo_inicial_juros: '2002-10-01', data_calculo: '2003-02-28', verbas: [{ vencimento: '2002-10-01', valor: 1000 }],
    juros: [{ de: null, ate: '2002-12-31', tipo: 'fixo', taxa: 6, unidade: 'aa' }, { de: '2003-01-01', ate: null, tipo: 'fixo', taxa: 1, unidade: 'am' }] }), sint({ ipca: 0 }));
  perto(r.itens[0].juros_adicionados, 1000 * (0.005 * 3 + 0.01 + 0.01 * 28 / 30)); // fev/2003 até o dia 28: 28 dias (30/360)
  assert.throws(() => resolverJuros([{ de: '2000-01', ate: '2005-12', tipo: 'fixo', taxa: 1, unidade: 'am' }, { de: '2005-06', tipo: 'nenhum' }], 'ipca'), /se sobrepõem/);
});
test('juros: modelos prontos com datas legais e sugestão por tabela', () => {
  assert.deepEqual(modeloJuros('padrao', 'padrao-ec136').map((p) => [p.de, p.ate, p.tipo]),
    [[null, '2009-06-29', 'fixo'], ['2009-06-30', '2021-12-08', 'poupanca'], ['2025-09-10', null, 'fixo']]);
  assert.equal(modeloJuros('padrao', 'tjsp-cnj303').at(-1).ate, null);
  assert.equal(modeloJuros('padrao', 'pos-cnj303').at(-1).de, '2025-08-01');
  assert.deepEqual(modeloJuros('civil', 'ipca').slice(0, 2).map((p) => [p.ate, p.taxa, p.unidade]), [['2003-01-10', 6, 'aa'], ['2009-06-29', 12, 'aa']]);
});
test('trava: com Selic como correção não há juros em separado, mesmo com período de juros aberto', () => {
  const r = calcular(pre({ tabela: 'tjsp-ec113', juros: 'fixo12', termo_inicial_juros: '2022-01-01', data_calculo: '2023-01-20',
    verbas: [{ vencimento: '2022-01-10', valor: 1000 }] }), sint());
  perto(r.itens[0].juros_adicionados, 0);
  perto(r.totais.condenacao, 1000 * 1.01 ** 12);
});
test('juros só nas verbas marcadas; SPPREV e IAMSPE nunca recebem juros', () => {
  const r = calcular(pre({ tabela: 'ipca', juros: 'fixo12', termo_inicial_juros: '2010-01-01', data_calculo: '2010-06-30', verbas: [
    { tipo: 'principal', vencimento: '2010-01-01', valor: 1000 }, { tipo: 'principal', vencimento: '2010-01-01', valor: 1000, incide_juros: false },
    { tipo: 'spprev', vencimento: '2010-01-01', valor: 110, incide_juros: true }, { tipo: 'iamspe', vencimento: '2010-01-01', valor: 20 }] }), sint({ ipca: 0 }));
  perto(r.itens[0].juros_adicionados, 60);
  perto(r.itens[1].juros_adicionados, 0);
  perto(r.itens[2].juros_adicionados, 0);
  perto(r.totais.descontos_informados, 130);
  perto(r.totais.liquido_credor, 2060 - 130);
});
test('termo inicial vazio: adota a verba mais antiga', () => {
  const r = calcular(pre({ tabela: 'ipca', juros: 'fixo12', data_calculo: '2010-07-15', verbas: [{ vencimento: '2010-05-31', valor: 1000 }, { vencimento: '2010-03-01', valor: 1000 }] }), sint({ ipca: 0 }));
  assert.equal(r.termo_inicial_juros, '2010-03-01');
});

// ---------------------------------------------------------------- Contribuições e IRRF
test('contribuições: alíquota da época de cada verba sobre principal + juros', () => {
  const r = calcular(pre({ tabela: 'ipca', juros: 'nenhum', data_calculo: '2011-01-10', verbas: [{ vencimento: '2003-06-10', valor: 1000 }, { vencimento: '2010-06-10', valor: 1000 }],
    contribuicoes: { spprev: { ativo: true }, assistencia: { ativo: true, tipo: 'cbpm' } } }), sint({ ipca: 0 }));
  assert.deepEqual(r.contribuicoes[0].linhas.map((x) => x.aliquota), [6, 11]);
  assert.deepEqual(r.contribuicoes[1].linhas.map((x) => x.aliquota), [2, 2]);
  perto(r.totais.contribuicoes, 60 + 110 + 40);
});
test('IRRF RRA: tabela da época, base ÷ meses × meses, redução de 2026', () => {
  perto(irrfRRA({ base: 6296.43, meses: 1, mesPagamento: '2018-05' }).imposto, 862.16);
  perto(irrfRRA({ base: 30000, meses: 10, mesPagamento: '2018-05' }).imposto, 10 * (3000 * 0.15 - 354.80));
  perto(irrfRRA({ base: 5000, meses: 1, mesPagamento: '2026-03' }).imposto, 5000 * 0.275 - 908.73 - 312.89); // redução máxima
  perto(irrfRRA({ base: 6000, meses: 1, mesPagamento: '2026-03' }).imposto, 6000 * 0.275 - 908.73 - (978.62 - 0.133145 * 6000));
});
test('pós: honorários sem juros por padrão; total atualizado x total pago', () => {
  const r = calcular(pos({ juros: 'fixo12', data_base: '2016-01-31', apresentacao: '2016-01-31', exercicio: 2030, data_calculo: '2016-07-31', rra_meses: 1, valores: [
    { tipo: 'principal', valor: 1000 }, { tipo: 'honorarios', valor: 100 }, { tipo: 'spprev', valor: 110 }, { tipo: 'patronal', valor: 220 }] }), sint({ ipcae: 0 }));
  perto(r.itens[0].juros_adicionados, 60);
  perto(r.itens[1].juros_adicionados, 0);
  perto(r.totais.requisitado, 1160);
  perto(r.totais.total_atualizado, 1160 + 220);
  perto(r.totais.total_pago, 1160 - 110 - r.totais.irrf);
});

// ---------------------------------------------------------------- Período de graça e RPV
test('graça: datas-limite e linha no quadro de juros', () => {
  for (const [ap, de, ate] of [['2016-03-10', '2016-07-01', '2017-12-31'], ['2016-08-10', '2017-07-01', '2018-12-31'], ['2023-05-01', '2024-04-02', '2025-12-31'], ['2026-03-01', '2027-02-01', '2028-12-31']]) {
    const g = periodoSuspensao({ requisitorio: 'precatorio', apresentacao: ap });
    assert.deepEqual([g.de, g.ate], [de, ate], ap);
  }
  const g = periodoSuspensao({ requisitorio: 'rpv', apresentacao: '2018-05-14' });
  assert.deepEqual([g.de, g.ate], ['2018-05-14', '2018-07-13']);
  const r = calcular(pos({ juros: 'fixo12', data_base: '2016-01-31', apresentacao: '2016-03-10', data_calculo: '2018-03-31', valores: [{ tipo: 'principal', valor: 1000 }] }), sint({ ipcae: 0 }));
  assert.ok(r.juros_efetivos.some((s) => s.tipo === 'graca' && s.de === '2016-07-01' && s.ate === '2017-12-31'));
  perto(r.itens[0].juros_adicionados, 1000 * 0.01 * (5 + 3)); // 01/02 a 30/06/2016 e 01/01 a 31/03/2018
});

// ---------------------------------------------------------------- Selic
test('Selic: composta, simples e só sobre o principal (juros corrigidos ou congelados)', () => {
  const b = { tabela: 'padrao-ec136', data_calculo: '2023-01-01', verbas: [{ vencimento: '2022-01-01', valor: 1000 }] };
  perto(calcular(pre(b), sint()).totais.condenacao, 1000 * 1.01 ** 12);
  perto(calcular(pre({ ...b, opcoes: { selic_modo: 'simples' } }), sint()).totais.condenacao, 1120);
  const c = { tabela: 'padrao-ec136', juros: [{ tipo: 'fixo', taxa: 12, unidade: 'aa', de: null, ate: '2021-12-08' }], termo_inicial_juros: '2021-10-01', data_calculo: '2022-03-01', verbas: [{ vencimento: '2021-10-01', valor: 1000 }] };
  const idx = sint({ ipcae: 1, selic: 2 });
  const A0 = 1000 * 1.01 ** 2 * (0.01 * 2 + 0.01 * 8 / 30);
  perto(calcular(pre({ ...c, selic_base: 'total' }), idx).itens[0].juros_adicionados, A0 * 1.02 ** 3, 0.02);
  // Padrão (tese da PGE): juros anteriores congelados; opções: IPCA-E ou índices por período
  perto(calcular(pre({ ...c, selic_base: 'principal' }), idx).itens[0].juros_adicionados, A0, 0.02);
  perto(calcular(pre({ ...c, selic_base: 'principal', opcoes: { juros_anteriores: 'ipcae' } }), idx).itens[0].juros_adicionados, A0 * 1.01 ** 3, 0.02);
  perto(calcular(pre({ ...c, selic_base: 'principal', opcoes: { juros_anteriores: 'indice', juros_anteriores_indices: [{ de: '2021-12', ate: '2022-01', indice: 'ipcae' }] } }), idx).itens[0].juros_adicionados, A0 * 1.01 ** 2, 0.02);
  perto(calcular(pre({ ...c, selic_base: 'principal', opcoes: { juros_anteriores: 'indice', juros_anteriores_indices: [{ de: null, ate: null, indice: 'selic' }] } }), idx).itens[0].juros_adicionados, A0 * 1.02 ** 3, 0.02);
  assert.match(calcular(pre({ ...c, selic_base: 'principal' }), idx).juros_anteriores_texto, /congelados/);
  assert.throws(() => calcular(pre({ ...c, selic_base: 'principal', opcoes: { juros_anteriores: 'indice', juros_anteriores_indices: [{ de: null, ate: null, indice: 'ec136' }] } }), idx), /EC 136 não se aplica/);
});
test('Selic acumulada TJSP (simples) e indébito tributário (1% no mês do cálculo)', () => {
  perto(calcular(pre({ tabela: 'selic-tjsp', data_calculo: '2023-01-10', verbas: [{ vencimento: '2022-01-15', valor: 1000 }] }), sint()).totais.condenacao, 1120);
  const idx = sint({}, { selic: { '2020-03': 5, '2020-04': 2 } });
  perto(calcular(pre({ tabela: 'selic-tributaria', data_calculo: '2020-08-10', verbas: [{ vencimento: '2020-03-15', valor: 1000 }] }), idx).totais.condenacao, 1060);
  const tj = real.selic_acumulada_tjsp;
  const r = calcular(pre({ tabela: 'selic-tjsp', data_calculo: '2025-08-20', verbas: [{ vencimento: '2023-03-10', valor: 1000 }] }), real);
  perto(r.totais.condenacao, 1000 * (1 + (tj['2025-08'] - tj['2023-03']) / 100), 0.06);
});

// ---------------------------------------------------------------- Validações e honorários
test('validações: fase errada, verba sem valor', () => {
  assert.throws(() => calcular(pre({ tabela: 'pos-cnj303', data_calculo: '2020-01-01', verbas: [{ vencimento: '2019-01-01', valor: 1 }] }), sint()), /pós-requisitorial e não pode/);
  assert.throws(() => calcular(pre({ data_calculo: '2020-01-01', verbas: [{ vencimento: '2019-01-01' }] }), sint()), /informe o valor/);
});
test('honorários art. 85: faixas e majoração', () => {
  perto(honorariosArt85({ base: 1_000_000, data_sm: '2024-01-01' }).total, 282400 * 0.10 + 717600 * 0.08);
  perto(honorariosArt85({ base: 1_000_000, data_sm: '2024-06-01', majoracao_pp: 3 }).total, 282400 * 0.13 + 717600 * 0.10);
});

// ---------------------------------------------------------------- v0.5: verbas mensais, contribuições, honorários
test('verbas mensais agrupadas: mesmo valor, valores por mês, dia do vencimento e resumo', () => {
  const r = calcular(pre({ data_calculo: '2020-07-01', verbas: [{ tipo: 'principal', descricao: 'Diferenças', de: '2020-01', ate: '2020-06', valor: 100, valores: { '2020-03': 50 }, dia: 10 }] }), sint({ ipcae: 0 }));
  assert.equal(r.itens.length, 6);
  assert.equal(r.itens[0].data, '2020-01-10');
  assert.equal(r.itens[1].data, '2020-02-10');
  assert.equal(r.grupos.length, 1);
  assert.equal(r.grupos[0].meses, 6);
  assert.equal(r.grupos[0].valor_mensal, null);
  perto(r.grupos[0].valor_original, 550);
  const u = calcular(pre({ data_calculo: '2020-07-01', verbas: [{ de: '2020-01', ate: '2020-02', valor: 100 }] }), sint({ ipcae: 0 }));
  assert.equal(u.itens[1].data, '2020-02-29');
  assert.equal(u.grupos[0].valor_mensal, 100);
});
test('contribuições: linha própria por verba, corrigida mês a mês, sem juros; opção principal + juros', () => {
  const b = { juros: 'fixo12', termo_inicial_juros: '2020-01-01', data_calculo: '2020-07-01', verbas: [{ vencimento: '2020-01-01', valor: 1000 }] };
  const r = calcular(pre({ ...b, contribuicoes: { spprev: { ativo: true, base: 'principal' }, assistencia: { ativo: false } } }), sint({ ipcae: 1 }));
  const c = r.contribuicoes[0];
  assert.equal(c.tipo, 'spprev');
  assert.equal(r.contribuicoes.length, 1);
  perto(c.linhas[0].valor_original, 110);
  perto(c.total, 110 * 1.01 ** 6);
  assert.equal(c.linhas[0].juros_adicionados, 0);
  assert.ok(c.linhas[0].detalhe.filter((d) => d.tipo === 'mes').length === 6);
  const j = calcular(pre({ ...b, contribuicoes: { spprev: { ativo: false }, assistencia: { ativo: true, tipo: 'cbpm', base: 'principal_juros' } } }), sint({ ipcae: 1 }));
  assert.equal(j.contribuicoes[0].tipo, 'cbpm');
  perto(j.contribuicoes[0].total, r.totais.condenacao * 0.02, 0.02);
});
test('só honorários, só custas: sem verbas principais', () => {
  const h = calcular(pre({ data_calculo: '2020-07-01', honorarios: [{ criterio: 'valor_fixo', valor: 1000, data_arbitramento: '2020-01-01', tabela: 'tjsp-cnj303', juros: 'nenhum' }] }), sint({ ipcae: 1 }));
  perto(h.totais.honorarios, 1000 * 1.01 ** 6);
  perto(h.totais.geral, h.totais.honorarios);
  const c = calcular(pre({ data_calculo: '2020-07-01', custas: [{ descricao: 'Preparo', data: '2020-01-01', valor: 200, fls: '35' }] }), sint({ ipcae: 1 }));
  perto(c.totais.custas, 200 * 1.01 ** 6);
  assert.equal(c.custas[0].fls, '35');
  assert.throws(() => calcular(pre({ data_calculo: '2020-07-01', verbas: [] }), sint()), /ao menos uma verba/);
});
test('honorários: Fazenda ré (juros desde o trânsito) e autora (Selic desde o arbitramento)', () => {
  const idx = sint({ ipcae: 1, selic: 2 });
  const re = calcular(pre({ data_calculo: '2019-07-01', honorarios: [{ criterio: 'valor_fixo', polo: 're', valor: 1000, data_arbitramento: '2019-01-01', data_transito: '2019-04-01', juros: 'fixo12' }] }), idx).honorarios[0];
  perto(re.principal, 1000 * 1.01 ** 6);
  perto(re.juros_adicionados, 1000 * 1.01 ** 6 * 0.01 * (3 + 1 / 30), 0.02); // abr, mai, jun (juros também corrigidos) + 1 dia de julho
  const au = calcular(pre({ data_calculo: '2019-07-01', honorarios: [{ criterio: 'valor_fixo', polo: 'autora', valor: 1000, data_arbitramento: '2019-01-01' }] }), idx).honorarios[0];
  perto(au.total, 1000 * 1.02 ** 6);
  assert.match(au.tabela_nome, /Selic/);
});
test('honorários: várias majorações recursais e proveito econômico (datas-base distintas)', () => {
  const r = calcular(pre({ data_calculo: '2024-06-01', verbas: [{ vencimento: '2024-06-01', valor: 100000 }],
    honorarios: [{ criterio: 'art85', data_sm: '2024-06-01', majoracoes: [{ descricao: 'TJSP', pp: 1 }, { descricao: 'STJ', pp: 1 }] }] }), sint());
  perto(r.honorarios[0].total, 100000 * 0.12);
  assert.equal(r.honorarios[0].majoracoes.length, 2);
  const p = calcular(pre({ data_calculo: '2020-03-01', honorarios: [{ criterio: 'proveito', polo: 're', tabela: 'tjsp-cnj303', data_sm: '2020-03-01',
    autor: { valor: 10000, data: '2020-01-01' }, reu: { valor: 6000, data: '2020-02-01' } }] }), sint({ ipcae: 1 })).honorarios[0];
  perto(p.proveito.autor.equalizado, 10100);
  perto(p.proveito.diferenca, 4100);
  perto(p.base, 4141);
  perto(p.total, 414.1);
});
test('pós: natureza tributária aplica a Tabela Selic em todo o período', () => {
  const r = calcular(pos({ natureza: 'tributaria', tabela: 'pos-cnj303', juros: 'fixo12', data_base: '2016-01-31', apresentacao: '2016-01-31', exercicio: 2030, data_calculo: '2016-07-31',
    valores: [{ tipo: 'principal', valor: 1000 }] }), sint({ ipcae: 0, selic: 1 }));
  assert.equal(r.tabela, 'pos-selic');
  perto(r.totais.requisitado, 1000 * 1.01 ** 6);
  assert.equal(r.irrf, null);
});
test('pós: deduções com memória mês a mês própria', () => {
  const r = calcular(pos({ juros: 'fixo12', data_base: '2016-01-31', apresentacao: '2016-01-31', exercicio: 2030, data_calculo: '2016-07-31',
    valores: [{ tipo: 'principal', valor: 1000 }, { tipo: 'spprev', valor: 110 }] }), sint({ ipcae: 1 }));
  const d = r.deducoes[0].detalhe.filter((x) => x.tipo === 'mes');
  perto(d.at(-1).P, 110 * 1.01 ** 6);
  assert.ok(!r.detalhe.some((x) => x.L));
});

// ---------------------------------------------------------------- v0.5: simulação, complementação e estorno
test('simulação pré: cenários com tabelas distintas e diferenças', () => {
  const r = calcular({ fase: 'simulacao', data_calculo: '2020-07-01', juros: 'nenhum', verbas: [{ vencimento: '2020-01-01', valor: 1000 }],
    cenarios: [{ nome: 'IPCA-E', tabela: 'tjsp-cnj303' }, { nome: 'UFESP', tabela: 'ipca' }, { nome: 'Com juros', tabela: 'tjsp-cnj303', juros: 'fixo12' }] }, sint({ ipcae: 1, ipca: 2 }));
  assert.equal(r.cenarios.length, 3);
  const g = r.comparacao.totais.find((l) => l.chave === 'geral');
  perto(g.valores[1], 1000 * 1.02 ** 6);
  perto(g.diferencas[1], 1000 * (1.02 ** 6 - 1.01 ** 6));
  assert.ok(r.comparacao.criterios.find((c) => c.rotulo === 'Tabela').diferente);
  assert.equal(r.comparacao.verbas.length, 1);
});
test('complementação pós: pago pela TR x devido pelo IPCA-E; saldo a pagar', () => {
  const b = { fase: 'complementacao', requisitorio: 'precatorio', natureza: 'geral', juros: 'nenhum', irrf: false, data_base: '2012-01-31', apresentacao: '2012-01-31', exercicio: 2040,
    data_calculo: '2014-01-31', valores: [{ tipo: 'principal', valor: 1000 }] };
  const r = calcular({ ...b, cenarios: [{ nome: 'Pago (TR)', tabela: 'pos-fazendas-tr' }, { nome: 'Devido', tabela: 'pos-cnj303' }] }, sint({ ipcae: 0.5, tr: 0.1 }));
  perto(r.cenarios[0].totais.total_atualizado, 1000 * 1.001 ** 24);
  perto(r.saldo.total_atualizado, 1000 * (1.005 ** 24 - 1.001 ** 24));
  assert.match(r.saldo.situacao, /a pagar/);
  const inv = calcular({ ...b, cenarios: [{ tabela: 'pos-cnj303' }, { tabela: 'pos-cnj303', valores: [{ tipo: 'principal', valor: 900 }] }], saldo: { ate: '2014-07-31' } }, sint({ ipcae: 0.5 }));
  assert.match(inv.saldo.situacao, /restituir/);
  perto(inv.saldo_atualizado.total_atualizado, inv.saldo.total_atualizado * 1.005 ** 6);
});
test('estorno: IRPF retido a maior pelo RRA e contribuição, IPCA-E puro e Selic', () => {
  const it = [{ tipo: 'irpf', base: 60000, data_base: '2023-03-10', rra_original: 1, rra_correto: 20 }, { tipo: 'contribuicao', descricao: 'SPPREV', valor: 500, data_base: '2023-03-10' }];
  const r = calcular({ fase: 'estorno', data_calculo: '2023-09-10', itens: it }, sint({ ipcae: 1 }));
  const ir = r.itens[0];
  perto(ir.imposto_recolhido, irrfRRA({ base: 60000, meses: 1, mesPagamento: '2023-03' }).imposto);
  perto(ir.diferenca, ir.imposto_recolhido - irrfRRA({ base: 60000, meses: 20, mesPagamento: '2023-03' }).imposto);
  perto(ir.total, ir.diferenca * 1.01 ** 6, 0.02);
  perto(r.itens[1].total, 500 * 1.01 ** 6);
  const s = calcular({ fase: 'estorno', tabela: 'est-selic', data_calculo: '2023-09-10', itens: [it[1]] }, sint({ selic: 1.2 }));
  perto(s.totais.total, 500 * (1 + 0.012 * 6)); // Selic simples (padrão)
  const j = calcular({ fase: 'estorno', juros: 'ctn', juros_contribuicoes: true, data_calculo: '2023-09-10', itens: [{ ...it[1], data_base: '2023-03-31' }] }, sint({ ipcae: 0 }));
  perto(j.totais.juros, 500 * 0.01 * 5.33, 0.2);
});

// ---------------------------------------------------------------- v0.6: demonstrativo oficial de 2026 (RPV 1319/2025)
test('OPV RPV 1319/2025 (PGE, 2026): CNJ 303 até 31/12/2021, Selic simples até 31/07/2025, IPCA-E depois', () => {
  const r = calcular({ fase: 'pos', requisitorio: 'rpv', natureza: 'geral', tabela: 'pos-cnj303', data_base: '2015-04-30', apresentacao: '2025-10-04',
    data_calculo: '2026-04-30', irrf: false, valores: [{ tipo: 'principal', descricao: 'Principal bruto', valor: 5234.54, incide_juros: false }] }, real);
  assert.equal(r.selic_modo, 'simples');
  perto(r.totais.total_atualizado, 11010.59, 0.02);
  const sel = r.detalhe.filter((d) => d.tipo === 'mes' && d.selic && !d.teto).map((d) => d.mes);
  assert.deepEqual([sel[0], sel.at(-1)], ['2021-12', '2025-06']);
});
test('IRRF no pós: base = principal + juros atualizados (padrão) ou só o principal', () => {
  const b = { juros: 'fixo12', data_base: '2016-01-31', apresentacao: '2016-01-31', exercicio: 2030, data_calculo: '2016-07-31', rra_meses: 1,
    valores: [{ tipo: 'principal', valor: 10000 }, { tipo: 'juros', valor: 2000 }, { tipo: 'spprev', valor: 1100 }] };
  const t = calcular(pos(b), sint({ ipcae: 0 }));
  perto(t.irrf.base, 10000 + 600 + 2000 - 1100);
  const p = calcular(pos({ ...b, irrf_base: 'principal' }), sint({ ipcae: 0 }));
  perto(p.irrf.base, 10000 - 1100);
});
test('complementação: quadro do saldo (principal e juros) e atualização com a continuação dos juros', () => {
  const b = { fase: 'complementacao', requisitorio: 'precatorio', natureza: 'geral', juros: 'fixo12', irrf: false, data_base: '2012-01-31', apresentacao: '2012-01-31', exercicio: 2040,
    data_calculo: '2014-01-31', valores: [{ tipo: 'principal', valor: 1000 }] };
  const r = calcular({ ...b, cenarios: [{ tabela: 'pos-fazendas-tr' }, { tabela: 'pos-cnj303' }], saldo: { ate: '2014-07-31' } }, sint({ ipcae: 0.5, tr: 0.1 }));
  const q = Object.fromEntries(r.saldo.quadro.map((l) => [l.chave, l.saldo]));
  perto(q.principal + q.juros, q.requisitado, 0.02);
  perto(q.principal, 1000 * (1.005 ** 24 - 1.001 ** 24));
  const a = r.saldo_atualizado;
  perto(a.principal, q.principal * 1.005 ** 6, 0.02);
  assert.ok(a.juros_novos > 0, 'continua os juros do cálculo devido');
  perto(a.total_atualizado, a.principal + a.juros, 0.02);
});
test('OPV 5935/2022 (PGE, 12/2022): Selic composta (prática anterior) e só IPCA-E no prazo da RPV', () => {
  const r = calcular(JSON.parse(readFileSync(new URL('../exemplos/pos-opv-5935-2022.json', import.meta.url))), real);
  assert.equal(r.selic_modo, 'composta');
  perto(r.creditos[0].principal, 5945.30, 0.02);
  perto(r.creditos[1].juros_corrigidos, 1728.35, 0.02);
  perto(r.totais.juros_adicionados, 2314.81, 0.15);
  perto(r.deducoes[0].total, 109.14, 0.02);
  perto(r.totais.total_atualizado, 9988.46, 0.15);
  perto(r.totais.total_atualizado - r.totais.deducoes, 9879.32, 0.15);
});
test('Selic: padrão simples; automática escolhe composta até 18/06/2024', () => {
  const b = { fase: 'pos', requisitorio: 'rpv', natureza: 'geral', tabela: 'pos-cnj303', data_base: '2013-09-30', apresentacao: '2022-11-18', data_calculo: '2022-12-29', irrf: false,
    valores: [{ tipo: 'principal', valor: 1000, incide_juros: false }] };
  assert.equal(calcular(b, real).selic_modo, 'simples');
  assert.equal(calcular({ ...b, opcoes: { selic_modo: 'auto' } }, real).selic_modo, 'composta');
  assert.equal(calcular({ ...b, data_calculo: '2024-07-10', apresentacao: '2024-05-10', opcoes: { selic_modo: 'auto' } }, real).selic_modo, 'simples');
});

// ---------------------------------------------------------------- v0.7: cálculo de contadoria (caso real anonimizado)
test('contadoria: correção igual linha a linha; juros acumulados estáveis até a citação e decrescentes depois', () => {
  const rows = JSON.parse(readFileSync(new URL('./contador-servidora.json', import.meta.url)));
  const sm = (m) => { let [a, x] = m.split('-').map(Number); x++; if (x > 12) { x = 1; a++; } return `${a}-${String(x).padStart(2, '0')}`; };
  const verbas = rows.map((r) => ({ tipo: 'principal', descricao: r.comp, competencia: r.comp, vencimento: `${sm(r.comp)}-01`, valor: r.devido }));
  const res = calcular({ fase: 'pre', tabela: 'ipcae', juros: 'contadoria', termo_inicial_juros: '2007-10-04', data_calculo: '2013-09-01', verbas,
    contribuicoes: { assistencia: { ativo: true, tipo: 'iamspe', base: 'principal' } } }, real);
  res.itens.forEach((it, k) => {
    perto(it.principal, rows[k].corr, 0.011);
    perto(it.indice_inicial, rows[k].ini, 1e-6);
    // diferença residual: regra antiga da poupança usada pelo contador em 06 a 11/2012 (0,31 p.p.)
    assert.ok(Math.abs(it.juros_pct - rows[k].jpct) < 0.33, `${rows[k].comp}: ${it.juros_pct} x ${rows[k].jpct}`);
  });
  const antes = res.itens.filter((it) => it.competencia < '2007-10').map((it) => it.juros_pct.toFixed(6));
  assert.equal(new Set(antes).size, 1);
  perto(res.totais.principal, 19039.50, 0.05);
  perto(res.totais.contribuicoes, 380.79, 0.05);
});
test('verbas mensais: vencimento no mês seguinte, 13º proporcional, 1/3 de férias e meses excluídos', () => {
  const r = calcular(pre({ data_calculo: '2021-07-01', verbas: [{ de: '2020-09', ate: '2021-03', valor: 300, vencimento_mes: 'seguinte', dia: 1,
    valores: { '2020-11': null }, decimo: { ativo: true }, ferias: { ativo: true, mes: 1 } }] }), sint({ ipcae: 0 }));
  const m = r.itens.filter((x) => x.espec === 'mensal');
  assert.equal(m.length, 6);
  assert.equal(m[0].data, '2020-10-01');
  const d = r.itens.find((x) => x.espec === 'decimo' && x.descricao.includes('2020'));
  perto(d.valor_original, 300 * 3 / 12);
  const f = r.itens.find((x) => x.espec === 'ferias');
  perto(f.valor_original, 100);
});
test('vários credores (pré e pós), % de cada credor e teto da RPV', () => {
  const r = calcular({ fase: 'pre', tabela: 'tjsp-cnj303', juros: 'nenhum', data_calculo: '2020-07-01',
    credores: [{ nome: 'A', verbas: [{ vencimento: '2020-01-01', valor: 1000 }] }, { nome: 'B', verbas: [{ vencimento: '2020-01-01', valor: 3000 }] }],
    honorarios: [{ criterio: 'percentual', percentual: 10 }] }, sint({ ipcae: 1 }));
  assert.equal(r.credores.length, 2);
  perto(r.totais.condenacao, 4000 * 1.01 ** 6);
  perto(r.totais.honorarios, 400 * 1.01 ** 6);
  const p = calcular({ fase: 'pos', requisitorio: 'rpv', natureza: 'geral', tabela: 'pos-cnj303', juros: 'nenhum', irrf: false, data_base: '2013-09-30',
    apresentacao: '2022-11-18', data_calculo: '2022-12-29', credores: [{ nome: 'A', valores: [{ tipo: 'principal', valor: 1000 }] }, { nome: 'B', valores: [{ tipo: 'principal', valor: 30000 }] }] }, real);
  perto(p.credores[0].percentual, 1000 / 31000 * 100, 1e-6);
  assert.ok(p.credores[1].resultado.teto_rpv.excede);
  assert.ok(p.alertas.some((a) => a.startsWith('B:')));
  assert.ok(!p.credores[0].resultado.teto_rpv.excede);
  perto(p.credores[0].resultado.teto_rpv.teto, 19.37 * 1135.2885, 0.01);
});
test('comparação com o cálculo do exequente: excesso por credor e no total', () => {
  const r = calcular({ fase: 'comparacao', tabela: 'tjsp-cnj303', juros: 'fixo12', termo_inicial_juros: '2020-01-01', data_calculo: '2020-07-01',
    verbas: [{ vencimento: '2020-01-01', valor: 1000 }], exequente: { credores: [{ nome: 'Credor', principal: 1100, juros: 100 }] } }, sint({ ipcae: 0 }));
  perto(r.linhas[0].diferenca.principal, 100);
  perto(r.linhas[0].diferenca.juros, 100 - 1000 * 0.01 * (6 + 1 / 30)); // 6 meses e 1 dia de juros
  assert.equal(r.situacao, 'excesso');
  assert.ok(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(r.codigo.codigo));
});

// ---------------------------------------------------------------------------
// v0.9: correção por período (índices personalizados), tabela IPCA-E + Selic e trava dos juros
// ---------------------------------------------------------------------------
const D = real;
import { indicesDaTabela, tabelaPersonalizada, TABELAS as TABS09 } from '../motor/regras-sp.mjs';

test('correção personalizada: os índices de cada tabela reproduzem a própria tabela', () => {
  assert.deepEqual(indicesDaTabela('padrao-ec136'), [{ de: null, ate: '2021-11', indice: 'tjsp:cnj303' }, { de: '2021-12', ate: '2025-08', indice: 'selic' }, { de: '2025-09', ate: null, indice: 'ec136' }]);
  for (const id of ['padrao-ec136', 'tjsp-ec113', 'pos-cnj303', 'sp-pos', 'pos-ec113']) {
    const t = tabelaPersonalizada(TABS09[id], indicesDaTabela(id));
    assert.deepEqual(t.trava, [].concat(TABS09[id].trava), `trava de ${id}`);
    assert.deepEqual(modeloJuros('padrao', t), modeloJuros('padrao', id), `juros de ${id}`);
  }
  const e = { fase: 'pre', data_calculo: '2025-12-15', termo_inicial_juros: '2010-03-01', verbas: [{ tipo: 'principal', descricao: 'P', vencimento: '2010-01-10', valor: 1000, incide_juros: true }] };
  const a = calcular(e, D), b = calcular({ ...e, correcao: indicesDaTabela('padrao-ec136') }, D);
  assert.deepEqual(b.totais, a.totais);
  assert.equal(b.correcao_personalizada, true);
  assert.match(b.tabela_nome, /índices personalizados/);
});

test('tabela IPCA-E + Selic (sem EC 136): Selic até o cálculo, sem os 2% a.a.', () => {
  const e = { fase: 'pre', data_calculo: '2025-12-15', termo_inicial_juros: '2010-03-01', selic_base: 'total', verbas: [{ tipo: 'principal', descricao: 'P', vencimento: '2010-01-10', valor: 1000, incide_juros: true }] };
  const s = calcular({ ...e, tabela: 'ipcae-selic' }, D);
  assert.ok(!s.juros_periodos.some((p) => p.fundamento === 'EC 136/2025'));
  assert.equal(s.juros_efetivos.at(-1).tipo, 'trava');
  const p = calcular({ ...e, correcao: [{ de: null, ate: '2021-11', indice: 'tjsp:cnj303' }, { de: '2021-12', ate: null, indice: 'selic' }] }, D);
  assert.equal(p.totais.geral, s.totais.geral);
});

test('trava dos juros na Selic: automática, e removível pelo usuário', () => {
  const e = { fase: 'pre', tabela: 'ipcae-selic', data_calculo: '2024-12-31', termo_inicial_juros: '2015-01-01', verbas: [{ tipo: 'principal', descricao: 'P', vencimento: '2015-01-01', valor: 1000, incide_juros: true }] };
  const com = calcular(e, D), sem = calcular({ ...e, opcoes: { travar_juros_selic: false } }, D);
  assert.ok(sem.totais.geral > com.totais.geral);
  assert.ok(!sem.juros_efetivos.some((x) => x.tipo === 'trava'));
  // Selic num período só do meio: a trava acompanha o período e os juros voltam depois
  const meio = calcular({ ...e, tabela: 'tjsp-cnj303', correcao: [{ de: null, ate: '2019-12', indice: 'tjsp:cnj303' }, { de: '2020-01', ate: '2020-12', indice: 'selic' }, { de: '2021-01', ate: null, indice: 'ipcae' }] }, D);
  const trava = meio.juros_efetivos.find((x) => x.tipo === 'trava');
  assert.deepEqual([trava.de, trava.ate], ['2020-01-01', '2020-12-31']);
  assert.equal(meio.juros_efetivos.at(-1).tipo, 'poupanca');
  assert.throws(() => calcular({ ...e, correcao: [{ de: null, ate: '2020-12', indice: 'ipca' }, { de: '2020-06', ate: null, indice: 'selic' }] }, D), /se sobrepõem/);
});

test('conta de contador credenciado (caso real anonimizado): reproduz o total com IPCA-E/1992, Selic até o fim e poupança mensal', () => {
  const e = JSON.parse(readFileSync(new URL('../exemplos/pre-correcao-personalizada-contador.json', import.meta.url), 'utf8'));
  const r = calcular(e, D);
  assert.ok(Math.abs(r.totais.geral - 137514238.24) < 20, `total ${r.totais.geral}`);
  assert.equal(r.itens.find((x) => x.descricao === 'Caução').total, 1396.37);
  assert.equal(r.totais.despesas, 399846.74);
});

test('custas, despesas e honorários com tabela e índices próprios', () => {
  const e = { fase: 'pre', tabela: 'padrao-ec136', data_calculo: '2025-06-30', verbas: [{ tipo: 'principal', descricao: 'P', vencimento: '2015-01-01', valor: 1000, incide_juros: true }],
    custas: [{ descricao: 'C', data: '2015-01-01', valor: 100 }], despesas: [{ descricao: 'D', data: '2015-01-01', valor: 100 }],
    honorarios: [{ criterio: 'valor_fixo', valor: 100, data_arbitramento: '2015-01-01', polo: 're' }] };
  const a = calcular(e, D);
  assert.equal(a.custas[0].total, a.despesas[0].total);
  const so = [{ de: null, ate: null, indice: 'tjsp:cnj303' }];
  const b = calcular({ ...e, acessorios: { despesas: { correcao: so } }, honorarios: [{ ...e.honorarios[0], correcao: so }] }, D);
  assert.equal(b.custas[0].total, a.custas[0].total);
  assert.ok(b.despesas[0].total < a.despesas[0].total, 'despesas só pelo IPCA-E, sem Selic');
  assert.equal(b.despesas[0].total, calcular({ ...e, acessorios: { despesas: { tabela: 'tjsp-cnj303', juros: 'nenhum' } } }, D).despesas[0].total);
  assert.ok(b.honorarios[0].total !== a.honorarios[0].total);
  assert.equal(b.custas_tabela, null); assert.match(b.despesas_tabela, /índices personalizados/);
  // formato antigo: uma tabela para os dois
  const c = calcular({ ...e, acessorios: { tabela: 'tjsp-cnj303', juros: 'nenhum' } }, D);
  assert.equal(c.custas[0].total, c.despesas[0].total); assert.equal(c.acessorios_tabela, TABS09['tjsp-cnj303'].nome);
});
