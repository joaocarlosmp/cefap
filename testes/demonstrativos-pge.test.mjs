// Validação contra demonstrativos de pagamento de RPV do sistema da PGE/SP (testes/demonstrativos-pge.json).
// Cada caso é refeito com a tabela "TJ CNJ 303/2019 (com Selic e EC 136)" e os períodos de juros do demonstrativo;
// compara-se o total requisitado na data do depósito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcular } from '../motor/calculo.mjs';
import { carregarDados } from '../dados/carregar.mjs';

const D = carregarDados();
const { casos } = JSON.parse(readFileSync(new URL('./demonstrativos-pge.json', import.meta.url), 'utf8'));
const jurosDe = (lista) => lista.map(([regra, de, ate]) => {
  const fim = ate > '2100' ? null : ate;
  if (/Poupanca/i.test(regra)) return { de, ate: fim, tipo: 'poupanca' };
  const m = regra.match(/([\d,]+) % Simples (Mensal|Anual)/);
  return { de, ate: fim, tipo: 'fixo', taxa: Number(m[1].replace(',', '.')), unidade: m[2] === 'Anual' ? 'aa' : 'am' };
});
const entrada = (c) => ({ fase: 'pos', requisitorio: 'rpv', natureza: 'geral', tabela: 'pos-cnj303', data_base: c.data_base, apresentacao: c.recebido, data_calculo: c.deposito,
  irrf: false, juros: c.juros.length ? jurosDe(c.juros) : 'nenhum', valores: c.valores.map((v) => ({ ...v, incide_juros: v.tipo === 'principal' })) });

test(`demonstrativos da PGE: ${casos.length} RPVs (total requisitado na data do depósito)`, () => {
  const padrao = casos.filter((c) => c.valores.some((v) => ['principal', 'juros'].includes(v.tipo)) && c.indexadores.at(-1)?.[0] === 'Tabela IPCA-E' && !c.indexadores.some((i) => i[0] === 'SELIC (Acumulado mensal simples)' && i[1] >= '2025-08-01'));
  let ate1c = 0, ate5c = 0, ate1 = 0;
  for (const c of padrao) {
    const d = Math.abs(calcular(entrada(c), D).totais.requisitado - c.pge['Total requisitado']);
    if (d <= 0.011) ate1c++; if (d <= 0.051) ate5c++; if (d <= 1.001) ate1++;
  }
  const p = (n) => n / padrao.length;
  console.log(`  ${padrao.length} casos: ${(p(ate1c) * 100).toFixed(1)}% exatos (±0,01); ${(p(ate5c) * 100).toFixed(1)}% até R$ 0,05; ${(p(ate1) * 100).toFixed(1)}% até R$ 1,00`);
  assert.ok(p(ate5c) >= 0.85, 'ao menos 85% dos casos até R$ 0,05');
  assert.ok(p(ate1) >= 0.98, 'ao menos 98% dos casos até R$ 1,00');
});

test('demonstrativos da PGE: contribuições e deduções (só correção) conferem ao centavo', () => {
  let n = 0, ok = 0;
  for (const c of casos.filter((x) => x.valores.some((v) => v.tipo === 'principal')).slice(0, 400)) {
    const r = calcular(entrada(c), D);
    for (const x of [...r.deducoes, ...r.patronais]) {
      const pge = c.pge[x.descricao]; if (pge == null) continue;
      n++; if (Math.abs(x.total - pge) <= 0.011) ok++;
    }
  }
  assert.ok(n > 100 && ok / n >= 0.97, `${ok}/${n}`);
});

// Casos especiais (renúncia, depósitos parciais por rubrica, tabelas do título, Selic até o pagamento)
const esp = JSON.parse(readFileSync(new URL('./demonstrativos-pge-especiais.json', import.meta.url), 'utf8')).casos;
test(`demonstrativos da PGE: ${esp.length} casos especiais conferem até R$ 0,05`, () => {
  const falhas = [];
  for (const c of esp) {
    const d = Math.abs(calcular(c.entrada, D).totais.requisitado - c.pge_total);
    if (d > 0.051) falhas.push(`${c.categoria}: ${d.toFixed(2)}`);
  }
  assert.deepEqual(falhas, []);
});

const rpv = (extra = {}) => ({ fase: 'pos', requisitorio: 'rpv', natureza: 'geral', tabela: 'pos-cnj303', data_base: '2019-06-30', apresentacao: '2026-07-01',
  data_calculo: '2026-08-31', irrf: false, valores: [{ tipo: 'principal', descricao: 'Principal bruto', valor: 20669.46 }, { tipo: 'juros', descricao: 'Juro moratório', valor: 9982.07 }], ...extra });

test('teto de RPV pela lei do trânsito em julgado (Tema 792/STF)', () => {
  const v = [{ tipo: 'principal', descricao: 'Principal bruto', valor: 20000 }, { tipo: 'juros', descricao: 'Juro moratório', valor: 9000 }];
  const antigo = calcular(rpv({ transito_julgado: '2013-02-26', valores: v }), D);
  assert.equal(antigo.teto_rpv.lei, 'Lei estadual 11.377/2003');
  assert.equal(antigo.alertas.length, 0);
  const novo = calcular(rpv({ transito_julgado: '2019-11-07', valores: v }), D);
  assert.equal(novo.teto_rpv.lei, 'Lei estadual 17.205/2019');
  assert.equal(novo.teto_rpv.teto, 11678.9); // 440,214851 × UFESP de 2019
  assert.ok(novo.alertas[0].includes('ULTRAPASSA'));
});

test('renúncia: tese da APJ (teto do ano da renúncia) e Tema 792 (teto do ano da data-base), com comparação', () => {
  const apj = calcular(rpv({ transito_julgado: '2013-02-26', renuncia: { data: '2026-04-09', criterio: 'apj' } }), D);
  assert.equal(apj.renuncia.teto, 16913.05); // Lei 17.205 × UFESP de 2026
  assert.equal(apj.renuncia.valor_depois, 16913.05);
  assert.equal(apj.renuncia.opcoes.tema792.teto, 30119.2); // Lei 11.377 (trânsito em 2013) × UFESP de 2019
  const t792 = calcular(rpv({ transito_julgado: '2013-02-26', renuncia: { data: '2026-04-09', criterio: 'tema792' } }), D);
  assert.equal(t792.renuncia.criterio, 'tema792');
  assert.ok(t792.totais.requisitado > apj.totais.requisitado);
  assert.equal(apj.alertas.length, 0);
});

test('pagamento por rubrica: saldo de cada rubrica, juros adicionados na rubrica de juros', () => {
  const base = rpv({ data_calculo: '2026-10-29', apresentacao: '2026-07-01' });
  const r1 = calcular({ ...base, data_calculo: '2026-07-31' }, D);
  const pj = r1.creditos.find((x) => x.tipo === 'juros').total + r1.creditos.find((x) => x.tipo === 'principal').juros_adicionados;
  const r = calcular({ ...base, pagamentos: [{ data: '2026-07-31', rubrica: 'Juro moratório', valor: r2(pj) }] }, D);
  assert.equal(r.pagamentos[0].forma, 'rubrica');
  assert.ok(Math.abs(r.creditos.find((x) => x.tipo === 'juros').total) < 0.02);
  assert.ok(r.creditos.find((x) => x.tipo === 'principal').principal > 0);
});

test('honorários e despesas: sem juros por padrão; opção de aplicar', () => {
  const v = [{ tipo: 'honorarios', descricao: 'Honorário', valor: 1000 }];
  const e = { fase: 'pos', requisitorio: 'rpv', natureza: 'geral', tabela: 'pos-cnj303', data_base: '2012-03-31', apresentacao: '2026-09-16', data_calculo: '2026-10-29', irrf: false, valores: v };
  const sem = calcular(e, D), com = calcular({ ...e, opcoes: { juros_honorarios: 'principal' } }, D), so136 = calcular({ ...e, opcoes: { juros_honorarios: 'ec136' } }, D);
  assert.equal(sem.totais.juros_adicionados, 0);
  assert.ok(com.totais.juros_adicionados > so136.totais.juros_adicionados && so136.totais.juros_adicionados > 0);
});

test('RPV expedida antes de 08/2025 e paga depois: EC 136 (padrão) ou Selic até o pagamento', () => {
  const e = rpv({ data_base: '2006-12-31', apresentacao: '2025-02-06', data_calculo: '2026-08-31' });
  const ec = calcular(e, D), se = calcular({ ...e, opcoes: { ec136_anteriores: 'selic' } }, D);
  assert.equal(se.selic_ate_pagamento, true);
  assert.notEqual(ec.totais.requisitado, se.totais.requisitado);
});
const r2 = (v) => Math.round(v * 100) / 100;

test('informativo: conta, atualizações, depósito parcial, IR estornado e depósito complementar (como o demonstrativo da PGE)', async () => {
  const { informativoPos } = await import('../motor/informativo.mjs');
  const e = JSON.parse(readFileSync(new URL('../exemplos/pos-rpv-estorno-complementar.json', import.meta.url), 'utf8'));
  const simples = informativoPos(e, D);
  assert.deepEqual(simples.secoes.map((s) => s.titulo), ['Conta', 'Depósito devedora', 'Depósito IR estornado', 'Depósito devedora']);
  const det = informativoPos(e, D, { detalhado: true });
  const conv = det.secoes.filter((s) => s.tipo === 'conversao');
  assert.deepEqual(conv.map((s) => s.data), ['2019-01-16', '2019-03-18', '2021-12-31', '2025-07-31']);
  // valores do demonstrativo oficial: 31/12/2021 principal 5.912,71; IR a estornar 9.492,33; depósito de 2019 principal 19.604,40
  const c21 = conv.find((s) => s.data === '2021-12-31');
  assert.equal(c21.rubricas.creditos[0].total, 5912.71);
  assert.equal(c21.estornos[0].total, 9492.33);
  const d19 = det.secoes.find((s) => s.tipo === 'deposito');
  assert.equal(d19.linhas.creditos[0].corrigido, 19604.4);
  assert.equal(d19.linhas.creditos[0].saldo, 4997.43);
  const fin = det.secoes.at(-1);
  assert.ok(fin.final && fin.complementar);
  assert.equal(fin.linhas.creditos[1].dias, 361); // juros desde o estorno, como no demonstrativo
});
