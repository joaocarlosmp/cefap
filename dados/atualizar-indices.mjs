// Baixa as séries oficiais do Banco Central (SGS) e gera dados/indices.json.
// Uso: node dados/atualizar-indices.mjs   (rodar mensalmente, após o IPCA/IPCA-E do IBGE)
//
// As tabelas do TJSP (fatores oficiais) ficam em dados/tjsp.json, extraídas dos PDFs por
// dados/extrair-tjsp.py. Onde o IPCA-E do BCB diverge da tabela do TJSP (05-06/1993 e
// 11-12/1995), prevalece o valor do TJSP.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const MENSAIS = {
  selic: [4390, '01/01/1992'],      // Selic acumulada no mês (% a.m.)
  ipca: [433, '01/01/1980'],        // IPCA (% a.m.)
  ipcae: [10764, '01/01/1992'],     // IPCA-E (% a.m.)
  inpc: [188, '01/01/1992'],        // INPC (% a.m.)
  tr: [7811, '01/01/1992'],         // TR - primeiro dia do mês (% a.m.)
  taxa_legal: [29543, '01/08/2024'] // Taxa legal - Lei 14.905/2024 (% a.m.)
};
const SELIC_META = 432; // diária, % a.a. (juros da poupança, MP 567/2012)

const URL = (cod, ini, fim) => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${cod}/dados?formato=json&dataInicial=${ini}&dataFinal=${fim}`;

async function baixar(cod, ini, fim) {
  for (let t = 1; t <= 4; t++) {
    try {
      const r = await fetch(URL(cod, ini, fim));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if (!Array.isArray(d)) throw new Error(JSON.stringify(d).slice(0, 200));
      return d;
    } catch (e) {
      if (t === 4) throw new Error(`Série ${cod}: ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 2000 * t));
    }
  }
}

const br2iso = (s) => { const [d, m, a] = s.split('/'); return `${a}-${m}-${d}`; };
const hoje = new Date();
const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

async function main() {
  const tjsp = JSON.parse(await readFile(path.join(AQUI, 'tjsp.json'), 'utf8'));
  const series = {};
  for (const [nome, [cod, ini]] of Object.entries(MENSAIS)) {
    const s = {};
    for (const { data, valor } of await baixar(cod, ini, fmt(hoje))) {
      const mes = br2iso(data).slice(0, 7);
      if (nome === 'selic' && mes >= mesAtual) continue; // Selic do mês corrente é parcial
      s[mes] = Number(valor);
    }
    series[nome] = s;
    console.log(`${nome.padEnd(11)} SGS ${cod}: ${Object.keys(s).length} meses, até ${Object.keys(s).at(-1)}`);
  }
  // IPCA-E: prevalece a tabela do TJSP onde houver divergência; os meses que o TJSP já publicou e o SGS ainda não
  // (o SGS atualiza o IPCA-E por trimestre) entram pela tabela do TJSP
  const corr = [], novos = [];
  for (const [m, v] of Object.entries(tjsp.ipcae_tjsp)) {
    if (series.ipcae[m] === undefined) { novos.push(m); series.ipcae[m] = v; }
    else if (Math.abs(series.ipcae[m] - v) > 1e-9) { corr.push(`${m}: ${series.ipcae[m]} -> ${v}`); series.ipcae[m] = v; }
  }
  series.ipcae = Object.fromEntries(Object.entries(series.ipcae).sort(([x], [y]) => x.localeCompare(y)));
  if (corr.length) console.log('IPCA-E ajustado à tabela do TJSP:', corr.join('; '));
  if (novos.length) console.log('IPCA-E completado pela tabela do TJSP:', novos.join(', '));

  // Selic-meta: pontos de mudança (para os juros diários da poupança)
  const meta = [];
  const anoAtual = hoje.getFullYear();
  for (let a = 2009; a <= anoAtual; a += 9) {
    const fim = Math.min(a + 8, anoAtual);
    meta.push(...(await baixar(SELIC_META, `01/01/${a}`, fim === anoAtual ? fmt(hoje) : `31/12/${fim}`)));
  }
  const mudancas = [];
  for (const { data, valor } of meta.map((x) => ({ data: br2iso(x.data), valor: Number(x.valor) })).sort((x, y) => x.data.localeCompare(y.data))) {
    if (!mudancas.length || mudancas.at(-1)[1] !== valor) mudancas.push([data, valor]);
  }

  // Juros da poupança por mês (referência; o motor calcula por dia com a Selic-meta)
  const poup = {};
  const metaEm = (dia) => { let v = null; for (const [d, x] of mudancas) { if (d <= dia) v = x; else break; } return v; };
  for (let a = 1992; a <= anoAtual; a++) {
    for (let m = 1; m <= 12; m++) {
      const mes = `${a}-${String(m).padStart(2, '0')}`;
      if (mes > mesAtual) break;
      if (mes < '2012-05') { poup[mes] = 0.5; continue; }
      const mt = metaEm(`${mes}-01`);
      poup[mes] = mt > 8.5 ? 0.5 : Number((0.7 * mt / 12).toFixed(6));
    }
  }
  series.poupanca_juros = poup;

  // Rendimento total da poupança (remuneração básica TR + juros), por mês do aniversário no dia 1º:
  // regra antiga (SGS 25) até 05/2012; regra nova (SGS 196) desde 06/2012. Usado só no modelo de juros
  // "poupança com TR", que reproduz cálculos de contadoria que somam a TR aos juros.
  const total = {};
  for (let a = 1992; a <= anoAtual; a += 9) {
    const fim = Math.min(a + 8, anoAtual);
    for (const { data, valor } of await baixar(25, `01/01/${a}`, fim === anoAtual ? fmt(hoje) : `31/12/${fim}`)) {
      if (data.startsWith('01/')) total[br2iso(data).slice(0, 7)] = Number(valor);
    }
  }
  for (const { data, valor } of await baixar(196, '01/06/2012', fmt(hoje))) { const m = br2iso(data).slice(0, 7); if (m >= '2012-06') total[m] = Number(valor); }
  series.poupanca_total = total;
  console.log(`poupanca_total SGS 25/196: ${Object.keys(total).length} meses, até ${Object.keys(total).sort().at(-1)}`);

  const saida = {
    gerado_em: hoje.toISOString(),
    fonte: 'Banco Central do Brasil - SGS (api.bcb.gov.br); IPCA-E ajustado à tabela do TJSP',
    codigos_sgs: { ...Object.fromEntries(Object.entries(MENSAIS).map(([k, v]) => [k, v[0]])), selic_meta: SELIC_META, poupanca_total: '25 (até 05/2012) e 196' },
    unidade: '% no mês',
    series,
    selic_meta: mudancas
  };
  await writeFile(path.join(AQUI, 'indices.json'), JSON.stringify(saida));
  console.log(`Selic-meta: ${mudancas.length} mudanças desde ${mudancas[0][0]}. OK: dados/indices.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
