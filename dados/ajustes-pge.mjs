// Ajustes que alinham a base do Banco Central às convenções do sistema de requisitórios da PGE/SP,
// apurados nos demonstrativos de pagamento (ver dados/pge.json e testes/demonstrativos-pge.md).
//  1. IPCA-E: nos meses em que o índice da PGE é conhecido, a variação mensal passa a ser a razão entre
//     índices consecutivos da PGE (o índice da PGE é arredondado a 6 casas e difere ~1 ppm do encadeamento puro).
//  2. Selic-meta: datas de mudança conforme a PGE (ex.: 5,50% desde 18/09/2019), usadas nos juros da poupança.
const somaMes = (m) => { let [a, b] = m.split('-').map(Number); b++; if (b > 12) { a++; b = 1; } return `${a}-${String(b).padStart(2, '0')}`; };
export function aplicarAjustesPGE(idx, pge) {
  if (!pge) return idx;
  const ind = pge.ipcae_indice ?? {};
  let n = 0;
  for (const m of Object.keys(ind)) {
    const q = somaMes(m);
    if (ind[q] != null && idx.series?.ipcae?.[m] != null) { idx.series.ipcae[m] = (ind[q] / ind[m] - 1) * 100; n++; }
  }
  for (const a of pge.selic_meta_datas ?? []) {
    const x = (idx.selic_meta ?? []).find((y) => y[0] === a.bcb);
    if (x) x[0] = a.pge;
  }
  idx.pge_ipcae_indice = { ...ind };
  idx.pge_selic_base = pge.selic_indice_base ?? { mes: '2021-12', valor: 4.1613 };
  idx.ajustes_pge = { ipcae_meses: n, selic_meta: (pge.selic_meta_datas ?? []).length };
  return idx;
}
