// Imposto de renda retido na fonte (RRA) e contribuições previdenciárias e de assistência à saúde.

// ---------------------------------------------------------------------------
// IRPF — tabelas progressivas mensais (Receita Federal). Faixas: [limite superior, alíquota %, parcela a deduzir].
// ---------------------------------------------------------------------------
export const TABELAS_IR = [
  { desde: '1996-01', faixas: [[900, 0, 0], [1800, 15, 135], [Infinity, 25, 315]] },
  { desde: '1998-01', faixas: [[900, 0, 0], [1800, 15, 135], [Infinity, 27.5, 360]] },
  { desde: '2002-01', faixas: [[1058, 0, 0], [2115, 15, 158.70], [Infinity, 27.5, 423.08]] },
  { desde: '2005-01', faixas: [[1164, 0, 0], [2326, 15, 174.60], [Infinity, 27.5, 465.35]] },
  { desde: '2006-02', faixas: [[1257.12, 0, 0], [2512.08, 15, 188.57], [Infinity, 27.5, 502.58]] },
  { desde: '2007-01', faixas: [[1313.69, 0, 0], [2625.12, 15, 197.05], [Infinity, 27.5, 525.19]] },
  { desde: '2008-01', faixas: [[1372.81, 0, 0], [2743.25, 15, 205.92], [Infinity, 27.5, 548.82]] },
  { desde: '2009-01', faixas: [[1434.59, 0, 0], [2150.00, 7.5, 107.59], [2866.70, 15, 268.84], [3582.00, 22.5, 483.84], [Infinity, 27.5, 662.94]] },
  { desde: '2010-01', faixas: [[1499.15, 0, 0], [2246.75, 7.5, 112.43], [2995.70, 15, 280.94], [3743.19, 22.5, 505.62], [Infinity, 27.5, 692.78]] },
  { desde: '2011-04', faixas: [[1566.61, 0, 0], [2347.85, 7.5, 117.49], [3130.51, 15, 293.58], [3911.63, 22.5, 528.37], [Infinity, 27.5, 723.95]] },
  { desde: '2012-01', faixas: [[1637.11, 0, 0], [2453.50, 7.5, 122.78], [3271.38, 15, 306.80], [4087.65, 22.5, 552.15], [Infinity, 27.5, 756.53]] },
  { desde: '2013-01', faixas: [[1710.78, 0, 0], [2563.91, 7.5, 128.31], [3418.59, 15, 320.60], [4271.59, 22.5, 577.00], [Infinity, 27.5, 790.58]] },
  { desde: '2014-01', faixas: [[1787.77, 0, 0], [2679.29, 7.5, 134.08], [3572.43, 15, 335.03], [4463.81, 22.5, 602.96], [Infinity, 27.5, 826.15]] },
  { desde: '2015-04', faixas: [[1903.98, 0, 0], [2826.65, 7.5, 142.80], [3751.05, 15, 354.80], [4664.68, 22.5, 636.13], [Infinity, 27.5, 869.36]] },
  { desde: '2023-05', faixas: [[2112.00, 0, 0], [2826.65, 7.5, 158.40], [3751.05, 15, 370.40], [4664.68, 22.5, 651.73], [Infinity, 27.5, 884.96]] },
  { desde: '2024-02', faixas: [[2259.20, 0, 0], [2826.65, 7.5, 169.44], [3751.05, 15, 381.44], [4664.68, 22.5, 662.77], [Infinity, 27.5, 896.00]] },
  { desde: '2025-05', faixas: [[2428.80, 0, 0], [2826.65, 7.5, 182.16], [3751.05, 15, 394.16], [4664.68, 22.5, 675.49], [Infinity, 27.5, 908.73]] },
  // Lei 15.270/2025: mesma tabela, com redução mensal (até R$ 5.000 zera o imposto; até R$ 7.350 reduz parcialmente)
  { desde: '2026-01', faixas: [[2428.80, 0, 0], [2826.65, 7.5, 182.16], [3751.05, 15, 394.16], [4664.68, 22.5, 675.49], [Infinity, 27.5, 908.73]],
    reducao: { ate: 5000, maxima: 312.89, faixaAte: 7350, a: 978.62, b: 0.133145 } }
];

export function tabelaIR(mes) {
  let t = null;
  for (const x of TABELAS_IR) if (x.desde <= mes) t = x;
  if (!t) throw new Error(`Sem tabela de IR para ${mes} (disponível desde 01/1996).`);
  return t;
}

function irMensal(base, t) {
  if (base <= 0) return { imposto: 0, aliquota: 0, deducao: 0, reducao: 0 };
  const [, aliq, ded] = t.faixas.find(([lim]) => base <= lim);
  let imposto = Math.max(0, base * aliq / 100 - ded);
  let reducao = 0;
  if (t.reducao) {
    const r = t.reducao;
    if (base <= r.ate) reducao = Math.min(r.maxima, imposto);
    else if (base <= r.faixaAte) reducao = Math.min(imposto, Math.max(0, r.a - r.b * base));
    imposto -= reducao;
  }
  return { imposto, aliquota: aliq, deducao: ded, reducao };
}

// RRA (art. 12-A da Lei 7.713/88; IN RFB 1.500/2014): o imposto é a tabela mensal aplicada
// a base/N, multiplicado por N (equivale a multiplicar faixas e deduções por N).
export function irrfRRA({ base, meses, mesPagamento }) {
  const n = Math.max(1, Math.round(meses || 1));
  const t = tabelaIR(mesPagamento);
  const m = irMensal(base / n, t);
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    base: r2(base), meses: n, base_mensal: r2(base / n), tabela_desde: t.desde,
    aliquota: m.aliquota, deducao_mensal: m.deducao, reducao_mensal: r2(m.reducao),
    imposto: r2(m.imposto * n)
  };
}

// ---------------------------------------------------------------------------
// Contribuições do servidor do Estado de São Paulo (alíquotas sugeridas por época, editáveis)
// Períodos pela competência (vencimento) da verba: { de: 'AAAA-MM-DD' | null, ate, aliquota }
// ---------------------------------------------------------------------------
export const CONTRIBUICOES = {
  spprev: {
    nome: 'Previdência (IPESP / SPPREV)',
    periodos: [
      { de: null, ate: '2003-09-20', aliquota: 6, fundamento: 'IPESP — contribuição para pensão (confirmar no holerite da época)' },
      { de: '2003-09-21', ate: '2020-06-04', aliquota: 11, fundamento: 'IPESP 6% + LC 943/2003 (5%, efeitos após 90 dias da publicação); SPPREV 11% (LC 1.012/2007)' },
      { de: '2020-06-05', ate: null, aliquota: 11, fundamento: 'LC 1.354/2020: alíquotas progressivas de 11% a 16% conforme a remuneração; ajuste a alíquota efetiva do servidor' }
    ]
  },
  iamspe: {
    nome: 'Assistência à saúde — IAMSPE',
    periodos: [
      { de: null, ate: '2020-10-15', aliquota: 2, fundamento: 'Decreto-Lei 257/1970, art. 20' },
      { de: '2020-10-16', ate: null, aliquota: 2, fundamento: 'Lei 17.293/2020: 2% (menos de 59 anos) ou 3% (59 anos ou mais), mais 0,5% ou 1% por beneficiário' }
    ]
  },
  cbpm: {
    nome: 'Assistência à saúde — CBPM (militares)',
    periodos: [
      { de: null, ate: '1983-02-27', aliquota: 3, fundamento: 'Lei 452/1974, art. 31 (redação original)' },
      { de: '1983-02-28', ate: null, aliquota: 2, fundamento: 'Lei 452/1974, art. 31 (LC 316/1983 e LC 1.013/2007)' }
    ]
  }
};

export function aliquotaEm(periodos, data) {
  const p = periodos.find((x) => (!x.de || data >= x.de) && (!x.ate || data <= x.ate));
  return p ? p.aliquota : 0;
}
