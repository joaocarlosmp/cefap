// Honorários advocatícios de sucumbência contra a Fazenda Pública (art. 85 do CPC).

// Salário mínimo nacional: [vigência, valor]
export const SALARIO_MINIMO = [
  ['2010-01-01', 510], ['2011-01-01', 540], ['2011-03-01', 545], ['2012-01-01', 622],
  ['2013-01-01', 678], ['2014-01-01', 724], ['2015-01-01', 788], ['2016-01-01', 880],
  ['2017-01-01', 937], ['2018-01-01', 954], ['2019-01-01', 998], ['2020-01-01', 1039],
  ['2020-02-01', 1045], ['2021-01-01', 1100], ['2022-01-01', 1212], ['2023-01-01', 1302],
  ['2023-05-01', 1320], ['2024-01-01', 1412], ['2025-01-01', 1518], ['2026-01-01', 1621]
];

export function salarioMinimoEm(data) {
  let v = null;
  for (const [ini, val] of SALARIO_MINIMO) if (ini <= data) v = val;
  if (v == null) throw new Error(`Salário mínimo não cadastrado para ${data}.`);
  return v;
}

// Faixas do art. 85, §3º (em salários mínimos), com percentuais mínimo e máximo.
export const FAIXAS_ART85 = [
  { inciso: 'I', ate: 200, min: 10, max: 20 },
  { inciso: 'II', ate: 2000, min: 8, max: 10 },
  { inciso: 'III', ate: 20000, min: 5, max: 8 },
  { inciso: 'IV', ate: 100000, min: 3, max: 5 },
  { inciso: 'V', ate: Infinity, min: 1, max: 3 }
];

// Cálculo escalonado (art. 85, §5º). `percentuais` = um por faixa (padrão: mínimos).
// `majoracao_pp` = majoração recursal (§11) em pontos percentuais, limitada ao máximo de
// cada faixa. `data_sm` = data da sentença líquida ou da decisão de liquidação (§4º, IV).
// `majoracoes`: lista de majorações recursais sucessivas ({ descricao, pp }), somadas em cada faixa
// e limitadas ao teto da faixa (§11). Aceita também `majoracao_pp` (número único).
export function honorariosArt85({ base, data_sm, percentuais, majoracao_pp = 0, majoracoes = null }) {
  if (!(base >= 0)) throw new Error('Base de cálculo dos honorários inválida.');
  const majs = (majoracoes ?? (majoracao_pp ? [{ descricao: 'Majoração recursal', pp: majoracao_pp }] : []))
    .filter((m) => m && Number(m.pp)).map((m) => ({ descricao: m.descricao || 'Majoração recursal', pp: Number(m.pp) }));
  majoracao_pp = majs.reduce((s, m) => s + m.pp, 0);
  if (!data_sm) throw new Error('Informe a data de referência do salário mínimo (art. 85, §4º, IV).');
  const sm = salarioMinimoEm(data_sm);
  const pcts = percentuais ?? FAIXAS_ART85.map((f) => f.min);
  if (pcts.length !== FAIXAS_ART85.length) throw new Error('Informe 5 percentuais, um por faixa do §3º.');

  let anterior = 0;
  let total = 0;
  const faixas = [];
  for (const [i, f] of FAIXAS_ART85.entries()) {
    const p = pcts[i];
    if (p < f.min || p > f.max) {
      throw new Error(`Faixa ${f.inciso}: percentual ${p}% fora do intervalo legal (${f.min}% a ${f.max}%).`);
    }
    const pFinal = Math.min(p + majoracao_pp, f.max);
    const limite = f.ate * sm;
    const naFaixa = Math.max(0, Math.min(base, limite) - anterior);
    const valor = naFaixa * pFinal / 100;
    if (naFaixa > 0) {
      faixas.push({
        inciso: f.inciso, de: anterior, ate: Math.min(base, limite), valor_na_faixa: naFaixa,
        percentual: pFinal, percentual_fixado: p, honorarios: valor
      });
    }
    total += valor;
    anterior = limite;
    if (base <= limite) break;
  }
  return { salario_minimo: sm, data_sm, base, base_em_sm: base / sm, majoracao_pp, majoracoes: majs, faixas, total };
}
