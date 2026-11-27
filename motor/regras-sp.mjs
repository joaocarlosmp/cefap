// Tabelas de correção e modelos de juros — débitos da Fazenda Pública.
//
// A TABELA define a correção monetária mês a mês (série oficial do TJSP ou do IBGE/BCB) e,
// quando for o caso, o período em que a Selic substitui correção e juros (EC 113/2021) e o
// regime da EC 136/2025. Os JUROS são uma lista de períodos por data, editável; cada tabela
// sugere um modelo. Cada tabela pertence a UMA fase ("pre" ou "pos").
//
// Convenção (a mesma dos fatores do TJSP): o índice do mês M leva o valor de M para M+1.

export const OPCOES_PADRAO = {
  selic_modo: 'simples',       // 'simples' (padrão; TJSP/PGE desde 19/06/2024), 'composta' (prática anterior) ou 'auto' (pela data do cálculo)
  selic_sem_mora: 'selic',     // antes do termo inicial: 'selic' (fator de atualização) ou 'ipcae'
  juros_anteriores: 'congelados', // Selic só sobre o principal: juros anteriores 'congelados' (tese da PGE), 'ipcae' (corrigidos pelo IPCA-E)
                               // ou 'indice' (corrigidos pelos índices de juros_anteriores_indices: [{ de, ate, indice }])
  teto_selic: true,            // regime da EC 136 limitado ao total pela Selic
  limite_modulacao_tr: '2015-03-25',
  prazo_rpv: 'dias',           // RPV: 60 dias corridos do recebimento (sistema da PGE) ou 'meses' (2 meses civis)
  ec136_anteriores: 'ec136',   // requisitório expedido antes de 01/08/2025 e pago depois: 'ec136' (IPCA-E + 2% a.a. desde 08/2025) ou 'selic' (Selic até o pagamento)
  juros_honorarios: 'nao',     // pós: juros sobre honorários e despesas: 'nao' (padrão), 'principal' (os mesmos do principal) ou 'ec136' (só os 2% a.a. desde 08/2025)
  travar_juros_selic: true     // nos meses em que a Selic é a correção, juros em separado travados (zero); false: juros correm também
};

// Datas-marco
export const MARCOS = {
  lei11960: '2009-06-30',      // Lei 11.960/2009 (juros da poupança)
  mp567: '2012-05-04',         // MP 567/2012 (poupança: 70% da Selic-meta)
  ec113: '2021-12-09',         // EC 113/2021 (Selic; trava dos juros em separado)
  ec136pre: '2025-09-10',      // EC 136/2025 (publicação)
  ec136pos: '2025-08-01',      // Prov. CNJ 207/2025: IPCA + 2% a.a. desde 08/2025
  selicSimples: '2024-06-19'   // Comunicado DEPRE 04/2024 (DJe 19/06/2024): Selic simples; antes, tabelas com Selic capitalizada
};

const PRE = 'pre', POS = 'pos';
const serie = (s, rotulo) => () => ({ serie: s, rotulo });
// IPCA-E das tabelas fixadas no título (sistema da PGE): não aplicam as deflações de 2020 (abril e maio)
const ipcaeSemDeflacao2020 = (m, ctx) => {
  const v = ctx.idx?.series?.ipcae?.[m];
  if (v == null) throw new Error(`Falta o IPCA-E de ${m.slice(5)}/${m.slice(0, 4)} na base de índices.`);
  return { taxa: m >= '2020-01' && m <= '2020-12' && v < 0 ? 0 : v, rotulo: 'IPCA-E (deflação de 2020 não aplicada)' };
};

export const TABELAS = {
  // ------------------------------------------------------------------ PRÉ-REQUISITORIAL
  'padrao-ec136': {
    fase: PRE, nome: 'IPCA-E + Selic + EC 136 (padrão)',
    resumo: 'IPCA-E (tabela CNJ 303/TJSP) até 11/2021; Selic de 12/2021 a 08/2025; IPCA + juros desde 09/2025',
    periodos: [
      'Até 11/2021: IPCA-E (Tabela Res. CNJ 303/19 - IPCA-E do TJSP) + juros conforme os períodos de juros.',
      '12/2021 a 08/2025: Selic (EC 113/2021), que engloba correção e juros; juros em separado travados de 09/12/2021 a 09/09/2025.',
      'Desde 09/2025: IPCA (EC 136/2025) + juros conforme os períodos de juros (modelo: 2% a.a. desde 10/09/2025), limitado ao total pela Selic se a opção estiver marcada.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10',
    correcao: serie('tjsp:cnj303', 'IPCA-E (CNJ 303)'),
    selic: { de: '2021-12', ate: '2025-08' }, trava: { de: MARCOS.ec113, ate: '2025-09-09' },
    ec136: { deMes: '2025-09', jurosDesde: MARCOS.ec136pre }
  },
  'ipcae-selic': {
    fase: PRE, nome: 'IPCA-E + Selic (sem EC 136)',
    resumo: 'IPCA-E (tabela CNJ 303/TJSP) até 11/2021; Selic desde 12/2021 até o cálculo, sem o regime da EC 136',
    periodos: [
      'Até 11/2021: IPCA-E (Tabela Res. CNJ 303/19 - IPCA-E do TJSP) + juros conforme os períodos de juros.',
      'Desde 12/2021: Selic (EC 113/2021) até a data do cálculo, que engloba correção e juros; juros em separado travados desde 09/12/2021. Não aplica o IPCA + 2% a.a. da EC 136/2025.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10',
    correcao: serie('tjsp:cnj303', 'IPCA-E (CNJ 303)'),
    selic: { de: '2021-12', ate: null }, trava: { de: MARCOS.ec113, ate: null }
  },
  'tjsp-ec113': {
    fase: PRE, nome: 'Tabela Emenda Constitucional 113/2021 (TJSP)',
    resumo: 'IPCA-E; TR de 12/2009 a 03/2015; IPCA-E; Selic desde 12/2021',
    periodos: [
      'Correção pela coluna "Tabela Emenda Constitucional nº 113/2021" do TJSP: IPCA-E; composição IPCA-E + TR em 12/2009; TR de 01/2010 a 02/2015; composição TR + IPCA-E em 03/2015; IPCA-E.',
      'Desde 12/2021: Selic (EC 113/2021), que engloba correção e juros; juros em separado travados desde 09/12/2021.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10',
    correcao: serie('tjsp:ec113', 'Tabela EC 113 (TJSP)'),
    selic: { de: '2021-12', ate: null }, trava: { de: MARCOS.ec113, ate: null }
  },
  'tjsp-cnj303': {
    fase: PRE, nome: 'Tabela Res. CNJ 303/19 - IPCA-E (TJSP)',
    resumo: 'IPCA-E em todo o período (Tema 810/STF), sem TR nem Selic', periodos: ['Correção pela coluna "Tabela Res. CNJ nº 303/19-IPCA-E" do TJSP em todo o período; juros conforme os períodos de juros.'],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:cnj303', 'IPCA-E (CNJ 303)')
  },
  'tjsp-modulada': {
    fase: PRE, nome: 'Tabela Prática Fazendas (Antiga Modulada) (TJSP)',
    resumo: 'INPC até 05/2009; TR de 06/2009 a 03/2015; IPCA-E depois; sem Selic',
    periodos: ['Correção pela coluna "Tabela Prática Fazendas (Antiga Modulada)" do TJSP: INPC até 05/2009; composição em 06/2009; TR de 07/2009 a 02/2015; composição em 03/2015; IPCA-E desde 04/2015.'],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:modulada', 'Modulada (TJSP)')
  },
  'tjsp-fazendas-tr': {
    fase: PRE, nome: 'Tabela Prática Fazendas - TR (TJSP)',
    resumo: 'INPC até 05/2009; TR desde 06/2009 (Lei 11.960/09, sem modulação)',
    periodos: ['Correção pela coluna "Tabela Prática Fazendas - TR" do TJSP: INPC até 05/2009; composição em 06/2009; TR desde 07/2009.'],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:fazendas_tr', 'Fazendas-TR (TJSP)')
  },
  'tjsp-pratica-ipca': {
    fase: PRE, nome: 'Tabela Prática - INPC + IPCA (TJSP)',
    resumo: 'INPC até 06/2009; IPCA desde 07/2009 (débitos judiciais em geral)',
    periodos: ['Correção pela coluna "INPC+IPCA (IPCA desde jul./09)" do TJSP.'],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:inpc_ipca', 'INPC/IPCA (TJSP)')
  },
  'tjsp-pratica-ipcae': {
    fase: PRE, nome: 'Tabela Prática - INPC + IPCA-E (TJSP)',
    resumo: 'INPC até 06/2009; IPCA-E desde 07/2009',
    periodos: ['Correção pela coluna "INPC+IPCA-e (IPCA-e desde jul./09)" do TJSP.'],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:inpc_ipcae', 'INPC/IPCA-E (TJSP)')
  },
  'ipcae': {
    fase: PRE, nome: 'IPCA-E (IBGE) desde 01/1992',
    resumo: 'IPCA-E em todo o período (coluna "IPCA-e desde jan./92" do TJSP)',
    periodos: ['Correção pelo IPCA-E desde 01/1992 (coluna "INPC+IPCA-e (IPCA-e desde jan./92)" do TJSP).'],
    jurosPadrao: 'padrao', mesMin: '1992-01', correcao: serie('tjsp:ipcae_9201', 'IPCA-E')
  },
  'ipca': {
    fase: PRE, nome: 'IPCA (IBGE)',
    resumo: 'IPCA em todo o período (desde 01/1980)', periodos: ['Correção pelo IPCA (IBGE) mês a mês, conforme a tabela do TJSP.'],
    jurosPadrao: 'padrao', mesMin: '1980-01', correcao: serie('ipca', 'IPCA')
  },
  'ufesp': {
    fase: PRE, nome: 'UFESP',
    resumo: 'Variação da UFESP (desde 01/1989)', periodos: ['Correção pela variação da UFESP (tabela do TJSP).'],
    jurosPadrao: 'padrao', mesMin: '1989-01', correcao: serie('ufesp', 'UFESP')
  },
  'selic-tjsp': {
    fase: PRE, nome: 'Selic acumulada (TJSP), desde 12/2021',
    resumo: 'Selic simples desde 12/2021 (Comunicado DEPRE 04/2024); engloba correção e juros',
    periodos: ['Selic acumulada de forma simples desde 12/2021 (tabela do TJSP; Comunicado DEPRE nº 04/2024): variação = diferença entre os acumulados. Engloba correção e juros; não há juros em separado.'],
    jurosPadrao: 'nenhum', mesMin: '2021-12', correcao: serie('ipcae', 'IPCA-E'),
    selic: { de: '2021-12', ate: null }, trava: { de: '1900-01-01', ate: null }, semJuros: true, selicSimples: true
  },
  'selic-tributaria': {
    fase: PRE, nome: 'Selic (indébito tributário)',
    resumo: 'Selic do mês seguinte ao pagamento indevido e 1% no mês do cálculo',
    periodos: ['Selic acumulada de forma simples, do mês seguinte ao do pagamento indevido até o mês anterior ao do cálculo, mais 1% no mês do cálculo (art. 39, §4º, Lei 9.250/95; art. 167, parágrafo único, CTN). Engloba correção e juros.'],
    jurosPadrao: 'nenhum', mesMin: '1992-01', correcao: serie('ipcae', 'IPCA-E'),
    trava: { de: '1900-01-01', ate: null }, semJuros: true, receita: true
  },
  'selic-pura': {
    fase: PRE, nome: 'Selic em todo o período',
    resumo: 'Selic desde a data-base (engloba correção e juros)',
    periodos: ['Selic em todo o período, desde a data-base, acumulada conforme a opção (composta ou simples). Engloba correção e juros; não há juros em separado.'],
    jurosPadrao: 'nenhum', mesMin: '1992-01', correcao: serie('ipcae', 'IPCA-E'),
    selic: { de: '1900-01', ate: null }, trava: { de: '1900-01-01', ate: null }, semJuros: true
  },

  // ------------------------------------------------------------------ PÓS-REQUISITORIAL
  'pos-cnj303': {
    fase: POS, nome: 'Tabela TJ CNJ 303/2019 - IPCA-E (com Selic e EC 136)',
    resumo: 'IPCA-E (CNJ 303) até 12/2021; Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. com teto Selic desde 08/2025',
    periodos: [
      'Até 31/12/2021: coluna "Tabela Res. CNJ nº 303/19-IPCA-E" do TJSP.',
      '01/01/2022 a 31/07/2025: Selic (EC 113/2021); no período de graça, só IPCA-E (Tema 1335/STF). Juros em separado travados de 09/12/2021 a 31/07/2025.',
      'Desde 01/08/2025: IPCA-E (como no demonstrativo da PGE) + juros (modelo: 2% a.a.) com teto Selic (EC 136/2025; Prov. CNJ 207/2025); no período de graça, só IPCA-E.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:cnj303', 'IPCA-E (CNJ 303)'),
    selic: { de: '2021-12', ate: '2025-06' }, trava: { de: MARCOS.ec113, ate: '2025-07-31' },
    ec136: { deMes: '2025-07', jurosDesde: MARCOS.ec136pos, serie: 'ipcae', rotulo: 'IPCA-E (EC 136/2025)' }
  },
  'pos-ec113': {
    fase: POS, nome: 'Tabela EC 113/2021 (TJSP) (com Selic e EC 136)',
    resumo: 'IPCA-E; TR de 12/2009 a 03/2015; IPCA-E; Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. desde 08/2025',
    periodos: [
      'Até 31/12/2021: coluna "Tabela Emenda Constitucional nº 113/2021" do TJSP (TR de 12/2009 a 03/2015).',
      '01/01/2022 a 31/07/2025: Selic; no período de graça, só IPCA-E. Desde 01/08/2025: IPCA-E + juros com teto Selic.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:ec113', 'Tabela EC 113 (TJSP)'),
    selic: { de: '2021-12', ate: '2025-06' }, trava: { de: MARCOS.ec113, ate: '2025-07-31' },
    ec136: { deMes: '2025-07', jurosDesde: MARCOS.ec136pos, serie: 'ipcae', rotulo: 'IPCA-E (EC 136/2025)' }
  },
  'pos-modulada': {
    fase: POS, nome: 'Tabela Modulada (TJSP) (com Selic e EC 136)',
    resumo: 'INPC até 05/2009; TR até 03/2015; IPCA-E; Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. desde 08/2025',
    periodos: [
      'Até 31/12/2021: coluna "Tabela Prática Fazendas (Antiga Modulada)" do TJSP.',
      '01/01/2022 a 31/07/2025: Selic; no período de graça, só IPCA-E. Desde 01/08/2025: IPCA-E + juros com teto Selic.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:modulada', 'Modulada (TJSP)'),
    selic: { de: '2021-12', ate: '2025-06' }, trava: { de: MARCOS.ec113, ate: '2025-07-31' },
    ec136: { deMes: '2025-07', jurosDesde: MARCOS.ec136pos, serie: 'ipcae', rotulo: 'IPCA-E (EC 136/2025)' }
  },
  'sp-pos': {
    fase: POS, nome: 'Modulação pela data de expedição (DEPRE)',
    resumo: 'TR de 12/2009 a 03/2015 só para expedidos até 25/03/2015; senão IPCA-E; Selic; EC 136',
    periodos: [
      'Até 31/12/2021: Tabela EC 113 do TJSP (com TR) se o requisitório foi expedido até 25/03/2015; senão Tabela CNJ 303 (IPCA-E).',
      '01/01/2022 a 31/07/2025: Selic; no período de graça, só IPCA-E. Desde 01/08/2025: IPCA-E + juros com teto Selic.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10',
    correcao: (m, { apresentacao, opcoes }) => (apresentacao <= opcoes.limite_modulacao_tr
      ? { serie: 'tjsp:ec113', rotulo: 'Tabela EC 113 (TJSP)' } : { serie: 'tjsp:cnj303', rotulo: 'IPCA-E (CNJ 303)' }),
    indicesBase: [{ de: null, ate: null, indice: 'tabela' }],
    selic: { de: '2021-12', ate: '2025-06' }, trava: { de: MARCOS.ec113, ate: '2025-07-31' },
    ec136: { deMes: '2025-07', jurosDesde: MARCOS.ec136pos, serie: 'ipcae', rotulo: 'IPCA-E (EC 136/2025)' }
  },
  'pos-fazendas-tr': {
    fase: POS, nome: 'Tabela Prática Fazendas - TR (TJSP) (com Selic e EC 136)',
    resumo: 'INPC até 05/2009; TR desde 06/2009 (sem modulação); Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. desde 08/2025',
    periodos: [
      'Até 31/12/2021: coluna "Tabela Prática Fazendas - TR" do TJSP (TR desde 07/2009, sem a modulação das ADIs 4357/4425). Útil para refazer pagamentos feitos pela TR.',
      '01/01/2022 a 31/07/2025: Selic; no período de graça, só correção. Desde 01/08/2025: IPCA-E + juros com teto Selic.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10', correcao: serie('tjsp:fazendas_tr', 'Fazendas-TR (TJSP)'),
    selic: { de: '2021-12', ate: '2025-06' }, trava: { de: MARCOS.ec113, ate: '2025-07-31' },
    ec136: { deMes: '2025-07', jurosDesde: MARCOS.ec136pos, serie: 'ipcae', rotulo: 'IPCA-E (EC 136/2025)' }
  },
  'pos-ipcae-jul2009': {
    fase: POS, nome: 'IPCA-E a partir de julho de 2009 (PGE; título)',
    resumo: 'Tabela prática do TJSP até 06/2009; IPCA-E desde 07/2009 até o pagamento, sem Selic e sem a deflação de 2020; juros da poupança contínuos',
    periodos: [
      'Até 06/2009: tabela prática do TJSP (coluna "Tabela Res. CNJ nº 303/19-IPCA-E"); o índice da PGE só aparece nos demonstrativos a partir de 06/2009.',
      'Desde 07/2009: IPCA-E mês a mês até o pagamento, sem Selic e sem a EC 136 (índice fixado no título). Como no sistema da PGE, as deflações de abril e maio de 2020 não são aplicadas (variação zero).',
      'Juros: os do modelo escolhido, sem trava da Selic (padrão: 6% a.a. até 29/06/2009 e poupança depois, inclusive após 12/2021). Prazo da RPV e período de graça: juros suspensos.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10',
    correcao: (m, ctx) => (m < '2009-07' ? { serie: 'tjsp:cnj303', rotulo: 'Tabela prática TJSP' } : ipcaeSemDeflacao2020(m, ctx)),
    indicesBase: [{ de: null, ate: '2009-06', indice: 'tjsp:cnj303' }, { de: '2009-07', ate: null, indice: 'ipcae_sd2020' }]
  },
  'pos-ipcae-mar2015': {
    fase: POS, nome: 'IPCA-E a partir de março de 2015 (PGE; título)',
    resumo: 'Tabela Modulada do TJSP (TR até 03/2015; IPCA-E depois) até 12/2019; IPCA-E desde 01/2020, sem Selic e sem a deflação de 2020',
    periodos: [
      'Até 12/2019: coluna "Tabela Prática Fazendas (Antiga Modulada)" do TJSP (TR de 07/2009 a 03/2015 e IPCA-E desde então), que coincide com o índice da PGE.',
      'Desde 01/2020: IPCA-E mês a mês até o pagamento, sem Selic e sem a EC 136 (índice fixado no título); as deflações de abril e maio de 2020 não são aplicadas.',
      'Juros: os do modelo escolhido, sem trava da Selic. Prazo da RPV e período de graça: juros suspensos.'
    ],
    jurosPadrao: 'padrao', mesMin: '1964-10',
    correcao: (m, ctx) => (m < '2020-01' ? { serie: 'tjsp:modulada', rotulo: 'Modulada (TJSP)' } : ipcaeSemDeflacao2020(m, ctx)),
    indicesBase: [{ de: null, ate: '2019-12', indice: 'tjsp:modulada' }, { de: '2020-01', ate: null, indice: 'ipcae_sd2020' }]
  },
  'pos-selic': {
    fase: POS, nome: 'Tabela Selic (crédito tributário)',
    resumo: 'Selic em todo o período; no período de graça, só correção',
    periodos: ['Selic em todo o período (crédito de natureza tributária: mesmos critérios dos créditos da Fazenda). No período de graça, só correção pelo IPCA-E/IPCA (Tema 1335/STF). Não há juros em separado.'],
    jurosPadrao: 'nenhum', mesMin: '1992-01', correcao: serie('tjsp:cnj303', 'IPCA-E (CNJ 303)'),
    selic: { de: '1900-01', ate: null }, trava: { de: '1900-01-01', ate: null }, semJuros: true
  },

  // ------------------------------------------------------------------ ESTORNOS (IRPF e contribuições)
  'est-ipcae': {
    fase: 'estorno', nome: 'IPCA-E puro (padrão)',
    resumo: 'IPCA-E em todo o período (tabela CNJ 303 do TJSP), sem Selic',
    periodos: ['Correção pelo IPCA-E em todo o período (coluna "Tabela Res. CNJ nº 303/19-IPCA-E" do TJSP); juros conforme a opção.'],
    jurosPadrao: 'nenhum', mesMin: '1964-10', correcao: serie('tjsp:cnj303', 'IPCA-E (CNJ 303)')
  },
  'est-selic': {
    fase: 'estorno', nome: 'Selic pura (repetição de indébito)',
    resumo: 'Selic em todo o período, desde o recolhimento', periodos: ['Selic em todo o período, desde o recolhimento indevido (acumulada mensalmente, sem capitalização). Engloba correção e juros.'],
    jurosPadrao: 'nenhum', mesMin: '1992-01', correcao: serie('ipcae', 'IPCA-E'),
    selic: { de: '1900-01', ate: null }, trava: { de: '1900-01-01', ate: null }, semJuros: true, selicSimples: true
  }
};

// ---------------------------------------------------------------------------
// MODELOS DE JUROS (datas inclusivas, 'AAAA-MM-DD'; null = sem limite)
//   tipo: 'fixo' (taxa % ao mês 'am' ou ao ano 'aa', juros simples, dias 30/360),
//         'poupanca' (0,5% a.m.; desde 04/05/2012, 70% da Selic-meta/12 quando esta ≤ 8,5% a.a., por dia),
//         'taxa_legal', 'selic' (Selic no lugar de correção e juros), 'nenhum'
// ---------------------------------------------------------------------------
const F = (de, ate, taxa, unidade, fundamento) => ({ de, ate, tipo: 'fixo', taxa, unidade, fundamento });
const P = (de, ate) => ({ de, ate, tipo: 'poupanca', fundamento: 'art. 1º-F da Lei 9.494/97 (Lei 11.960/09) c/c MP 567/12 (Lei 12.703/12)' });
const PT = (de, ate) => ({ de, ate, tipo: 'poupanca_total', fundamento: 'rendimento total da poupança (TR + juros), como em cálculos de contadoria' });
const PTC = (de, ate) => ({ de, ate, tipo: 'poupanca_total', convencao: 'credito', fundamento: 'rendimento total da poupança (TR + juros) creditado no mês, como nas planilhas de contadoria' });

export const MODELOS_JUROS = {
  padrao: { nome: 'Padrão: 6% a.a. até 29/06/2009; poupança desde 30/06/2009; Selic; 2% a.a. (EC 136)',
    base: () => [F(null, '2009-06-29', 6, 'aa', 'art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) / CC'), P(MARCOS.lei11960, null)] },
  civil: { nome: 'CC/1916 6% a.a. até 10/01/2003; CC/2002 12% a.a. até 29/06/2009; poupança',
    base: () => [F(null, '2003-01-10', 6, 'aa', 'art. 1.062 do CC/1916'), F('2003-01-11', '2009-06-29', 12, 'aa', 'art. 406 do CC/2002 c/c art. 161, §1º, do CTN'), P(MARCOS.lei11960, null)] },
  servidor: { nome: 'Servidores (Tema 905/STJ): 12% a.a. até 23/08/2001; 6% a.a. até 29/06/2009; poupança',
    base: () => [F(null, '2001-08-23', 12, 'aa', 'Decreto-Lei 2.322/87 (verbas alimentares)'), F('2001-08-24', '2009-06-29', 6, 'aa', 'art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001)'), P(MARCOS.lei11960, null)] },
  geral905: { nome: 'Condenações em geral (Tema 905/STJ): 6% a.a. até 2002; Selic 2003 a 06/2009; poupança',
    base: () => [F(null, '2002-12-31', 6, 'aa', 'art. 1.062 do CC/1916'), { de: '2003-01-01', ate: '2009-06-30', tipo: 'selic', fundamento: 'art. 406 do CC/2002 (Selic, vedada cumulação com correção)' }, P('2009-07-01', null)] },
  contadoria: { nome: 'Contadoria: 6% a.a. até 29/06/2009; poupança com TR, pelo rendimento creditado no mês, desde 30/06/2009',
    base: () => [F(null, '2009-06-29', 6, 'aa', 'art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) / CC'), PTC(MARCOS.lei11960, null)] },
  padrao_tr: { nome: 'Padrão com TR: 6% a.a. até 29/06/2009; poupança com TR (rendimento total) desde 30/06/2009',
    base: () => [F(null, '2009-06-29', 6, 'aa', 'art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) / CC'), PT(MARCOS.lei11960, null)] },
  ctn: { nome: '1% a.m. em todo o período (art. 161, §1º, CTN)', base: () => [F(null, null, 1, 'am', 'art. 161, §1º, do CTN')], fixo: true },
  fixo6: { nome: '6% a.a. em todo o período', base: () => [F(null, null, 6, 'aa', 'taxa fixa')], fixo: true },
  fixo12: { nome: '12% a.a. em todo o período', base: () => [F(null, null, 12, 'aa', 'taxa fixa')], fixo: true },
  nenhum: { nome: 'Sem juros moratórios', base: () => [{ de: null, ate: null, tipo: 'nenhum' }], fixo: true }
};

const vespera = (d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };

// Monta o modelo para a tabela: fecha o período aberto na véspera da trava da Selic (e o retoma depois de uma
// trava com fim, se não começar ali o regime da EC 136) e acrescenta os 2% a.a. da EC 136 quando a tabela tem esse regime.
// `tabela`: id ou objeto (tabela efetiva, inclusive com índices personalizados ou sem trava).
export function modeloJuros(id, tabela) {
  const m = MODELOS_JUROS[id];
  if (!m) throw new Error(`Modelo de juros desconhecido: ${id}`);
  const t = (typeof tabela === 'string' ? TABELAS[tabela] : tabela) ?? {};
  const ps = m.base().map((p) => ({ ...p }));
  if (m.fixo) return ps;
  const ec = t.ec136 ?? null;
  const travas = intervalos(t.trava).filter((x) => x.de > '1900-01-01').sort((a, b) => a.de.localeCompare(b.de));
  const ult = ps.at(-1);
  if (travas.length && ult.ate === null) {
    const modelo = { ...ult };
    ult.ate = vespera(travas[0].de);
    for (let i = 0; i < travas.length && travas[i].ate; i++) {
      const ini = depois(travas[i].ate);
      if (ec && ini >= ec.jurosDesde) break;
      ps.push({ ...modelo, de: ini, ate: travas[i + 1] ? vespera(travas[i + 1].de) : null });
    }
  }
  if (ec) {
    const u = ps.at(-1);
    if (u.ate === null && (u.de ?? '0000') < ec.jurosDesde) u.ate = vespera(ec.jurosDesde);
    ps.push(F(ec.jurosDesde, ec.jurosAte ?? null, 2, 'aa', 'EC 136/2025'));
  }
  return ps.filter((p) => !p.de || !p.ate || p.de <= p.ate);
}

// ---------------------------------------------------------------------------
// ÍNDICES DE CORREÇÃO POR PERÍODO (correção personalizada)
//   Lista [{ de: 'AAAA-MM' | null, ate: 'AAAA-MM' | null, indice }]; os meses não cobertos seguem a tabela escolhida.
//   'selic': Selic no lugar de correção e juros (com trava automática dos juros, salvo opção travar_juros_selic: false);
//   'ec136': regime da EC 136 (IPCA no pré, IPCA-E no pós, + 2% a.a., com teto pela Selic).
// ---------------------------------------------------------------------------
export const INDICES_CORRECAO = {
  tabela: 'Índice da tabela escolhida',
  'tjsp:cnj303': 'TJSP: Res. CNJ 303/19 (IPCA-E)',
  'tjsp:ec113': 'TJSP: EC 113/2021 (com TR de 2010 a 2015)',
  'tjsp:modulada': 'TJSP: Fazendas (antiga Modulada)',
  'tjsp:fazendas_tr': 'TJSP: Fazendas-TR',
  'tjsp:inpc_ipca': 'TJSP: prática INPC/IPCA',
  'tjsp:inpc_ipcae': 'TJSP: prática INPC/IPCA-E',
  'tjsp:ipcae_9201': 'IPCA-E desde 01/1992 (TJSP)',
  ipcae: 'IPCA-E (IBGE)',
  ipcae_sd2020: 'IPCA-E sem as deflações de 2020',
  ipca: 'IPCA (IBGE)',
  inpc: 'INPC (IBGE)',
  tr: 'TR',
  ufesp: 'UFESP',
  selic: 'Selic (engloba correção e juros)',
  ec136: 'EC 136: IPCA/IPCA-E + 2% a.a. (teto Selic)',
  nenhum: 'Sem correção'
};
const intervalos = (x) => (x == null ? [] : [].concat(x).filter(Boolean));
const depois = (d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const somaMes = (m, n) => { const [a, b] = m.split('-').map(Number); const t = a * 12 + b - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const fimMes = (m) => `${m}-${String(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate()).padStart(2, '0')}`;
const mesTxt = (m) => `${m.slice(5)}/${m.slice(0, 4)}`;
const dataTxt = (d) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const naoAntes = (m) => (!m || m <= '1900-01' ? null : m);

// Períodos de índices de uma tabela (para preencher o editor de correção).
export function indicesDaTabela(tabela) {
  const t = (typeof tabela === 'string' ? TABELAS[tabela] : tabela);
  if (!t || t.receita) return null;
  let base = t.indicesBase;
  if (!base) {
    let ind = 'tabela';
    try { const c = t.correcao('2000-01', { opcoes: {}, idx: {} }); if (c && c.serie && INDICES_CORRECAO[c.serie]) ind = c.serie; } catch (e) { /* tabela dependente do caso */ }
    base = [{ de: null, ate: null, indice: ind }];
  }
  const selic = intervalos(t.selic).map((x) => ({ de: naoAntes(x.de), ate: x.ate ?? null }));
  const ec = t.ec136 ? { de: t.ec136.deMes, ate: t.ec136.ateMes ?? null } : null;
  const em = (m) => {
    if (selic.some((x) => (!x.de || m >= x.de) && (!x.ate || m <= x.ate))) return 'selic';
    if (ec && m >= ec.de && (!ec.ate || m <= ec.ate)) return 'ec136';
    return (base.find((x) => (!x.de || m >= x.de) && (!x.ate || m <= x.ate)) ?? { indice: 'tabela' }).indice;
  };
  const cortes = new Set();
  for (const x of [...base, ...selic, ...(ec ? [ec] : [])]) { if (x.de) cortes.add(x.de); if (x.ate) cortes.add(somaMes(x.ate, 1)); }
  const ms = [...cortes].sort();
  const segs = [];
  [null, ...ms].forEach((de, i) => {
    const ind = em(de ?? '1900-01');
    const ate = ms[i] ? somaMes(ms[i], -1) : null;
    const u = segs.at(-1);
    if (u && u.indice === ind) u.ate = ate; else segs.push({ de, ate, indice: ind });
  });
  return segs;
}

export function validarIndices(lista, { semEc136 = false } = {}) {
  const reM = /^\d{4}-(0[1-9]|1[0-2])$/;
  const ps = lista.map((p, i) => {
    const n = `Correção, período ${i + 1}`;
    if (!INDICES_CORRECAO[p.indice]) throw new Error(`${n}: índice "${p.indice}" desconhecido.`);
    if (semEc136 && p.indice === 'ec136') throw new Error(`${n}: o regime da EC 136 não se aplica aqui; escolha um índice.`);
    const de = p.de ? String(p.de).slice(0, 7) : null, ate = p.ate ? String(p.ate).slice(0, 7) : null;
    if ((de && !reM.test(de)) || (ate && !reM.test(ate))) throw new Error(`${n}: use meses no formato AAAA-MM.`);
    if (de && ate && de > ate) throw new Error(`${n}: o início é posterior ao fim.`);
    return { de, ate, indice: p.indice };
  }).sort((a, b) => (a.de ?? '0000').localeCompare(b.de ?? '0000'));
  for (let i = 1; i < ps.length; i++) {
    if (ps[i - 1].ate === null || ps[i - 1].ate >= (ps[i].de ?? '0000')) throw new Error(`Correção: os períodos ${ps[i - 1].de ? mesTxt(ps[i - 1].de) : 'início'} a ${ps[i - 1].ate ? mesTxt(ps[i - 1].ate) : 'em diante'} e ${ps[i].de ? mesTxt(ps[i].de) : 'início'} a ${ps[i].ate ? mesTxt(ps[i].ate) : 'em diante'} se sobrepõem.`);
  }
  if (ps.filter((p) => p.indice === 'ec136').length > 1) throw new Error('Correção: use um só período com o regime da EC 136.');
  return ps;
}

// Texto curto de uma lista de índices por período (ex.: "até 11/2021: IPCA-E; desde 12/2021: Selic")
export function descreverIndices(lista) {
  return lista.map((p) => `${p.de ? (p.ate ? `${mesTxt(p.de)} a ${mesTxt(p.ate)}` : `desde ${mesTxt(p.de)}`) : (p.ate ? `até ${mesTxt(p.ate)}` : 'todo o período')}: ${INDICES_CORRECAO[p.indice] ?? p.indice}`).join('; ');
}

// Tabela efetiva com índices personalizados por período. Os meses de Selic travam os juros em separado
// (a partir de 09/12/2021 quando o período começa em 12/2021, como na EC 113; até a véspera dos juros da EC 136
// quando esta vem logo depois), salvo `travar === false`.
export function tabelaPersonalizada(base, lista, { travar = true } = {}) {
  if (base.receita) throw new Error(`A tabela "${base.nome}" não admite índices personalizados.`);
  const ps = validarIndices(lista);
  const achar = (m) => ps.find((x) => (!x.de || m >= x.de) && (!x.ate || m <= x.ate)) ?? null;
  const pos = base.fase !== 'pre';
  const pEc = ps.find((p) => p.indice === 'ec136');
  let ec136 = null;
  if (pEc) {
    const marco = base.ec136?.jurosDesde ?? (pos ? MARCOS.ec136pos : MARCOS.ec136pre);
    const ini = pEc.de ? `${pEc.de}-01` : '1900-01-01';
    ec136 = { deMes: pEc.de ?? '1900-01', ateMes: pEc.ate, jurosDesde: ini > marco ? ini : marco, jurosAte: pEc.ate ? fimMes(pEc.ate) : null,
      serie: base.ec136?.serie ?? (pos ? 'ipcae' : 'ipca'), rotulo: base.ec136?.rotulo ?? (pos ? 'IPCA-E (EC 136/2025)' : 'IPCA (EC 136/2025)') };
  }
  const selic = ps.filter((p) => p.indice === 'selic').map((p) => ({ de: p.de ?? '1900-01', ate: p.ate }));
  const trava = !travar ? null : ps.filter((p) => p.indice === 'selic').map((p) => {
    const de = !p.de ? '1900-01-01' : p.de === '2021-12' ? MARCOS.ec113 : `${p.de}-01`;
    let ate = p.ate ? fimMes(p.ate) : null;
    if (p.ate && ec136 && pEc.de === somaMes(p.ate, 1) && ec136.jurosDesde > ate) {
      const v = vespera(ec136.jurosDesde); if (v.slice(0, 7) === pEc.de) ate = v;
    }
    return { de, ate };
  });
  const correcao = (m, ctx) => {
    const p = achar(m);
    if (!p || ['tabela', 'selic', 'ec136'].includes(p.indice)) return base.correcao(m, ctx);
    if (p.indice === 'nenhum') return { taxa: 0, rotulo: 'Sem correção' };
    if (p.indice === 'ipcae_sd2020') return ipcaeSemDeflacao2020(m, ctx);
    return { serie: p.indice, rotulo: INDICES_CORRECAO[p.indice] };
  };
  const per = (p) => `${p.de ? (p.ate ? `${mesTxt(p.de)} a ${mesTxt(p.ate)}` : `Desde ${mesTxt(p.de)}`) : (p.ate ? `Até ${mesTxt(p.ate)}` : 'Todo o período')}`;
  const travaTxt = (p) => {
    const tr = (trava ?? []).find((x) => x.de.slice(0, 7) === (p.de ?? '1900-01'));
    if (!tr) return '; juros em separado não travados (opção do usuário)';
    return tr.de <= '1900-01-01' ? '; sem juros em separado' : `; juros em separado travados de ${dataTxt(tr.de)}${tr.ate ? ` a ${dataTxt(tr.ate)}` : ' em diante'}`;
  };
  const periodos = ps.map((p) => {
    if (p.indice === 'selic') return `${per(p)}: Selic, que engloba correção e juros${travaTxt(p)}.`;
    if (p.indice === 'ec136') return `${per(p)}: ${ec136.rotulo} + juros conforme os períodos de juros (2% a.a. desde ${dataTxt(ec136.jurosDesde)}), limitado ao total pela Selic se a opção estiver marcada.`;
    if (p.indice === 'tabela') return `${per(p)}: índice da tabela "${base.nome}".`;
    return `${per(p)}: ${INDICES_CORRECAO[p.indice]}${p.indice === 'nenhum' ? '' : ''} + juros conforme os períodos de juros.`;
  });
  return {
    ...base, nome: `${base.nome} (índices personalizados)`, resumo: periodos.join(' '), periodos, personalizada: true, indices: ps,
    correcao, selic: selic.length ? selic : null, trava: trava && trava.length ? trava : null, ec136, selicSimples: base.selicSimples
  };
}

export function modelosJuros() {
  return Object.entries(MODELOS_JUROS).map(([id, m]) => ({ id, nome: m.nome }));
}

export function tabelasDaFase(fase) {
  return Object.entries(TABELAS).filter(([, t]) => t.fase === fase).map(([id, t]) => ({
    id, nome: t.nome, resumo: t.resumo, periodos: t.periodos, jurosPadrao: t.jurosPadrao, mesMin: t.mesMin,
    usaSelic: !!t.selic || !!t.receita, semJuros: !!t.semJuros, ec136: !!t.ec136, indices: indicesDaTabela(t)
  }));
}

export function descreverJuros(p) {
  const fmt = (v) => String(v).replace('.', ',');
  if (p.tipo === 'fixo') return `${fmt(p.taxa)}% ${p.unidade === 'aa' ? 'ao ano' : 'ao mês'} (simples)`;
  if (p.tipo === 'poupanca' && p.convencao === 'mensal') return 'juros da poupança (taxa mensal da série do BCB, sem TR)';
  if (p.tipo === 'poupanca') return 'juros da poupança (0,5% a.m.; desde 04/05/2012, 70% da Selic-meta quando igual ou inferior a 8,5% a.a.)';
  if (p.tipo === 'poupanca_total') return p.convencao === 'credito' ? 'poupança com TR (rendimento total creditado no mês)' : 'poupança com TR (rendimento total: TR + juros)';
  if (p.tipo === 'taxa_legal') return 'taxa legal (Lei 14.905/24)';
  if (p.tipo === 'selic') return 'Selic (no lugar de correção e juros)';
  return 'sem juros';
}
