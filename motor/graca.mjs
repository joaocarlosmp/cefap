// Período de graça (art. 100, §5º, CF; SV 17; Tema 1037/STF) e prazo de pagamento da RPV.
//
// Precatório: juros suspensos da DATA-LIMITE DE APRESENTAÇÃO do exercício em que foi inscrito
// até 31/12 do exercício de pagamento; não pago, voltam a correr em 1º/01 seguinte.
// Datas-limite: 1º/07 (até 2021), 2/04 (2022 a 2025, EC 114/2021), 1º/02 (desde 2026, EC 136/2025).
// RPV: prazo de 2 meses da apresentação (art. 535, §3º, II, CPC). O sistema de requisitórios da PGE conta 60 dias
// corridos: juros suspensos do recebimento até o 60º dia seguinte, inclusive (padrão; opção 'meses' = 2 meses civis).

import { mesDe, somaMesesData, dataBR } from './datas.mjs';

export const PRAZO_RPV_MESES = 2;
export const PRAZO_RPV_DIAS = 60;

export function dataLimiteApresentacao(ano) {
  if (ano <= 2021) return `${ano}-07-01`;
  if (ano <= 2025) return `${ano}-04-02`;
  return `${ano}-02-01`;
}

const maisDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const diaAnterior = (d) => maisDias(d, -1);

// Retorna as datas inicial e final (inclusivas) da suspensão dos juros e a descrição.
export function periodoSuspensao({ requisitorio, apresentacao, exercicio, prazo_rpv = 'dias' }) {
  if (!apresentacao) throw new Error('Informe a data de apresentação (protocolo) do requisitório.');
  if (requisitorio === 'rpv') {
    const de = apresentacao;
    const ate = prazo_rpv === 'meses' ? diaAnterior(somaMesesData(apresentacao, PRAZO_RPV_MESES)) : maisDias(apresentacao, PRAZO_RPV_DIAS);
    return { de, ate, de_mes: mesDe(de), ate_mes: mesDe(ate), rotulo: 'Prazo de pagamento da RPV',
      descricao: `RPV apresentada em ${dataBR(apresentacao)}: prazo de pagamento de ${PRAZO_RPV_MESES} meses (art. 535, §3º, II, CPC${prazo_rpv === 'meses' ? '' : `; contagem da PGE: ${PRAZO_RPV_DIAS} dias`}); juros suspensos de ${dataBR(de)} a ${dataBR(ate)}.` };
  }
  if (requisitorio !== 'precatorio') throw new Error('Tipo de requisitório deve ser "precatorio" ou "rpv".');
  const ano = Number(apresentacao.slice(0, 4));
  let ex = exercicio;
  if (!ex) ex = apresentacao <= dataLimiteApresentacao(ano) ? ano + 1 : ano + 2;
  const de = dataLimiteApresentacao(ex - 1);
  const ate = `${ex}-12-31`;
  return { de, ate, de_mes: mesDe(de), ate_mes: mesDe(ate), exercicio: ex, data_limite: de, rotulo: 'Período de graça',
    descricao: `Precatório apresentado em ${dataBR(apresentacao)}; exercício de pagamento ${ex}${exercicio ? ' (informado)' : ''}. ` +
      `Período de graça de ${dataBR(de)} (data-limite de apresentação) a ${dataBR(ate)}: juros suspensos; se não pago, voltam a correr em ${dataBR(`${ex + 1}-01-01`)}.` };
}
