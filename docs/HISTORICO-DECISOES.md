# Histórico de decisões e preferências

Decisões tomadas ao longo do desenvolvimento, para que a skill (ou outro sistema) preserve os mesmos padrões.

## Identidade e apresentação
- Nome: "Calculadora de Débitos da Fazenda Pública" (CEFAP). Não usar "Procuradoria" na marca.
- Identidade visual "Institucional SP": vermelho #c8102e, preto, branco; fonte Roboto.
- Os PDFs chamam-se **demonstrativos** (simples e detalhado), nunca "PDFs". O informativo pós segue o formato do
  demonstrativo de pagamento do sistema de requisitórios, com a identificação da calculadora e a nota "simulação:
  não substitui o demonstrativo oficial"; sem cabeçalho institucional nem dados bancários.
- Página abre zerada; "Zerar cálculos" no canto superior direito, com confirmação em dois passos; "Salvar cálculos" e
  "Abrir cálculos" (arquivo que a própria página reabre); dicas "i" curtas; opções binárias como botões (pills);
  "RPV / OPV"; pré e pós centralizados, com linha vermelha sob a barra de botões; todos os botões numa linha só.

## Critérios de cálculo (padrões)
- Selic **simples** (antes de 19/06/2024, composta; opções: composta e automática).
- Pré: Selic só sobre o principal; retenções legais sobre **principal + juros** (opção: só o principal).
- Pré, Selic só sobre o principal: juros apurados antes da Selic **congelados** (tese da PGE), com opção de corrigi-los por
  índice(s) escolhidos por período.
- Custas, despesas e honorários: por padrão, o mesmo índice do cálculo; cada um pode ter tabela e índices próprios
  (ex.: despesas só pelo IPCA-E, sem Selic, como fazem contadores).
- Pós: IRRF sobre principal + juros (opção: só o principal); EC 136 com IPCA-E (como o sistema da PGE) e teto pela Selic.
- Pós: prazo da RPV de 60 dias (sistema da PGE); honorários e despesas sem juros (opções: como o principal; só EC 136).
- Requisitório expedido antes de 08/2025 e pago depois: EC 136 desde 08/2025 (opção: Selic até o pagamento).
- Teto de RPV: lei do trânsito em julgado; UFESP do ano da data-base. Exceções encontradas nos demonstrativos podem ser
  erro de cadastro ou decisão judicial.
- Renúncia: em princípio, teto do ano da renúncia (tese da APJ); por força do Tema 792, o juízo pode mandar aplicar o
  teto do ano da data-base. A calculadora mostra os dois e o corte é feito na data da renúncia.
- Pagamentos parciais: por rubrica, como o sistema da PGE.
- Tabelas fixadas no título: "IPCA-E a partir de julho de 2009" (antes de 07/2009, tabela prática do TJSP — escolha da
  calculadora, pois os demonstrativos não mostram esse trecho) e "IPCA-E a partir de março de 2015"; ambas sem as
  deflações de abril e maio de 2020.
- Correção por período (v0.9): editável como os juros, preenchida pelos índices da tabela; Selic como correção trava os
  juros em separado no mesmo período (padrão), com opção de retirar a trava. Tabela "IPCA-E + Selic (sem EC 136)" para
  quem aplica a Selic até o cálculo.
- Dezembro de 2021: o padrão (como o sistema da PGE) soma juros de 01 a 08/12/2021 e a Selic do mês inteiro; contadores
  costumam parar os juros em 30/11/2021. Para reproduzi-los, fechar o último período de juros em 30/11/2021.
- Complementação: saldo na mesma data-base, com opção de atualizar até a data atual; continuação dos juros padrão.

## Funções incluídas (por versão)
- v0.5–0.6: simulação de cenários, complementação (pago x devido), estorno de IRPF/contribuições, IRRF por RRA,
  demonstrativos simples e detalhado, salvar/abrir, identidade visual.
- v0.7: comparação com a conta do exequente; identificação do processo; colar/exportar verbas (Excel/CSV); 13º e férias;
  teto de RPV; busca de índices no BCB; código de verificação e QR; vários credores (pré e pós); juros acumulados mês a mês
  como na contadoria.
- v0.7.1: ajustes a partir de 2.054 demonstrativos da PGE (prazo de 60 dias, Selic-meta de 18/09/2019, índice IPCA-E da PGE).
- v0.8: teto pelo trânsito; renúncia (APJ e Tema 792); pagamentos por rubrica; tabelas do título; opção Selic até o
  pagamento; juros de honorários opcionais.
- v0.8.1: informativo de pagamento (conta e depósitos; com atualizações intermediárias) e estornos de IRRF.
- v0.9: correção monetária por período (índices personalizados, pré e pós), trava automática dos juros nos meses de Selic
  (removível), tabela "IPCA-E + Selic (sem EC 136)", juros da poupança pela taxa mensal do BCB; conferência com conta de
  contador credenciado (caso real anonimizado).
- v0.9.1: índices próprios para custas, despesas e honorários (aba retrátil em cada bloco); juros anteriores à Selic
  congelados por padrão, com correção opcional por índice e período.

## Pendências e ideias levantadas (guia prático)
- Dispensas de impugnação/agravo no modo comparação (100/600 UFESPs, 1%, 300 UFESPs); honorários da Fazenda sobre o
  excesso; incontroverso x controverso; parcela superpreferencial (5× o teto); análise de depósito com tolerância de
  1.200 UFESPs e início da TR (07/2009 x 01/2010); prescrição; painel de valores de referência (Anexo A); cessão e
  herdeiros; parcelamento da EC 30; teto dos honorários periciais (18 UFESPs).
