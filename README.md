# Calculadora de Débitos da Fazenda Pública (CEFAP) — motor v0.9.1

Motor de cálculo determinístico para débitos judiciais da Fazenda Pública, com
tabelas **separadas** para cálculo **pré-requisitorial** e **pós-requisitorial**. O mesmo motor
alimenta a linha de comando, a página web (`web/`) e a futura skill do Claude.

## Como usar

```bash
npm install                                    # só para gerar PDF pela linha de comando
node cli.mjs exemplos/pos-opv-4958-2018.json   # memória de cálculo em texto
node cli.mjs exemplos/pre-servidor.json --pdf demonstrativo.pdf [--simples]
node cli.mjs exemplos/simulacao-tabelas.json   # simulação (comparação de cenários)
node cli.mjs exemplos/complementacao-tr.json   # complementação (pago x devido)
node cli.mjs exemplos/estorno-irpf.json        # estorno de IRPF e contribuições
npm test                                       # 51 testes
npm run indices                                # atualiza os índices do Banco Central (mensal)
python3 dados/extrair-tjsp.py                  # reextrai as tabelas do TJSP (novo PDF em dados/fontes)
node web/build.mjs                             # regenera web/calculadora.html
```

## Documentação

- `docs/MANUAL-TECNICO.md`: arquitetura, convenções de cálculo, entrada e resultado por fase, validação, manutenção.
- `docs/REFERENCIA-TABELAS.md`: tabelas, modelos de juros, opções, alíquotas e tetos, gerada do motor (`node docs/gerar-referencia.mjs`).
- `docs/HISTORICO-DECISOES.md`: padrões e preferências definidos ao longo do projeto.
- `docs/ROTEIRO-SKILL.md` e `docs/skill-esboco/SKILL.md`: como transformar a calculadora em skill do Claude.
- `docs/PUBLICACAO.md`: como publicar a página num site (GitHub Pages com atualização mensal dos índices, Netlify, servidor próprio).

## Tipos de cálculo (campo "fase")

| fase | O que faz |
|---|---|
| `pre` | Liquidação / cumprimento de sentença: verbas, contribuições, custas, despesas, honorários |
| `comparacao` | Mesmo cálculo pré comparado à conta do exequente (`exequente`: principal, juros, retenções e total por credor; honorários, custas, despesas): diferenças por rubrica, índice total de juros e excesso de execução |
| `simulacao` | Mesmo cálculo pré com 2 a 6 `cenarios` (tabela, juros, opções da Selic, termo); compara valores e critérios |
| `pos` | Atualização de precatório ou RPV (graça, IRRF por RRA, deduções, patronais, pagamentos) |
| `complementacao` | Dois `cenarios` pós (pago x devido), cada um com tabela, juros e, se quiser, conta própria; saldo a pagar ou a restituir, com atualização opcional (`saldo`) |
| `estorno` | `itens` de IRPF retido a maior (meses de RRA usados x corretos) e contribuições a restituir, atualizados (IPCA-E puro, Selic pura ou tabelas do pós; juros nenhum ou 1% a.m.) |

### Novidades da v0.9.1

- **Custas, despesas e honorários com índices próprios**: em cada bloco, a aba retrátil "Correção das custas/despesas"
  (e "Índices por período" em "Atualização dos honorários") mostra a tabela e os índices usados — por padrão os do cálculo —
  e permite trocar a tabela ou personalizar os índices por período (ex.: despesas só pelo IPCA-E, sem Selic).
- **Juros anteriores à Selic congelados** (tese da PGE) quando a Selic incide só sobre o principal. Em "Opções da Selic",
  "Corrigidos por índice" abre um editor para escolher o índice (ou vários, por período).

### Correção monetária por período (v0.9)

Novo bloco **Correção monetária por período** (pré e pós), ao lado dos juros: vem preenchido com os índices da tabela
escolhida (ex.: CNJ 303 até 11/2021, Selic de 12/2021 a 08/2025, EC 136 desde 09/2025) e pode ser alterado período a
período (colunas do TJSP, IPCA-E, IPCA, INPC, TR, UFESP, Selic, EC 136 ou sem correção). Na entrada: `correcao: [{ de, ate,
indice }]`. Nos meses em que a **Selic** é a correção, os juros em separado ficam **travados** automaticamente; a trava pode
ser retirada ("Travar os juros nos meses de Selic": Não; `opcoes.travar_juros_selic: false`). Também na v0.9: tabela
**IPCA-E + Selic (sem EC 136)** (Selic de 12/2021 até o cálculo) e o critério de juros **Poupança (taxa mensal do BCB)**,
usado por contadores. Conta de contador reproduzida em `exemplos/pre-correcao-personalizada-contador.json` (diferença de
R$ 15,90 em R$ 137,5 milhões).

### Informativo de pagamento (v0.8.1)

Botão **Informativo** no pós-requisitorial (e `node cli.mjs entrada.json --informativo saida.pdf [--com-atualizacoes]`):
PDF no formato do demonstrativo de pagamento do sistema de requisitórios, com a identificação da calculadora e o código
de verificação. Dois tipos:

- **Conta e depósitos**: parâmetros (indexadores e juros com as datas), conta requisitada, renúncia (com os dois critérios),
  cada depósito (inclusive os complementares, com valor corrigido, juros adicionados, total, depósito e saldo por rubrica),
  depósito de IRRF estornado e o depósito na data do cálculo.
- **Com atualizações intermediárias**: também as "atualizações de conversão de índice" a cada troca de indexador
  (12/2021, 07/2025, prazo da RPV ou período de graça), com os índices (TJSP, Selic acumulada e IPCA-E da PGE).

Depósitos anteriores vêm de "Pagamentos já feitos"; estornos de IRRF, do novo bloco "Estornos de IRRF" (`estornos_ir:
[{ descricao, data_retencao, valor, data_estorno }]`), corrigidos sem juros da retenção ao estorno. Como no sistema, o
estorno consolida os juros já adicionados. Conferido com um demonstrativo real que tem depósito parcial, estorno e
depósito complementar (`exemplos/pos-rpv-estorno-complementar.json`).

### Novidades da v0.8 (a partir dos 2.054 demonstrativos da PGE)

- **Teto de RPV pela lei do trânsito em julgado** da fase de conhecimento (`transito_julgado`; Tema 792/STF): até 06/11/2019,
  Lei 11.377/2003; desde 07/11/2019, Lei 17.205/2019. UFESP do ano da data-base. Sem a data, usa a data-base e avisa.
- **Renúncia ao excedente** (`renuncia: { data, criterio }`): na data da renúncia, o crédito do credor (sem honorários e custas)
  é reduzido ao teto e as deduções e contribuições na mesma proporção. `apj` (padrão, como o sistema da PGE): lei e UFESP da
  data da renúncia; `tema792`: lei do trânsito e UFESP da data-base. O resultado traz os dois critérios lado a lado.
- **Pagamentos por rubrica** (`pagamentos: [{ data, rubrica, valor }]`): cada valor sai só da sua rubrica; os juros
  adicionados ao principal passam à rubrica de juros; o saldo do principal segue com juros a partir do dia seguinte.
  Sem `rubrica`, o pagamento é abatido proporcionalmente (como antes). Pagamento a maior deixa saldo negativo, com aviso.
- **Tabelas fixadas no título**: `pos-ipcae-jul2009` (tabela prática do TJSP até 06/2009 e IPCA-E desde 07/2009) e
  `pos-ipcae-mar2015` (Modulada do TJSP até 12/2019 e IPCA-E depois); ambas sem Selic, sem EC 136, com juros da poupança
  contínuos e **sem as deflações de abril e maio de 2020**, como no sistema da PGE.
- **Expedido antes de 01/08/2025 e pago depois** (`opcoes.ec136_anteriores`): `ec136` (padrão) ou `selic` (Selic até o pagamento).
- **Juros sobre honorários e despesas** (`opcoes.juros_honorarios`): `nao` (padrão), `principal` ou `ec136` (só 2% a.a. desde 08/2025).

Resultado no lote completo (2.051 demonstrativos calculados): 87% até R$ 0,05 e 95% até R$ 1,00. Renúncias: 21 de 23 ao
centavo; tabela "IPCA-E a partir de julho de 2009": 42 de 42 até R$ 1,00; Selic até o pagamento: 20 de 21 até R$ 1,00;
depósitos parciais por rubrica: 67 de 111 até R$ 1,00 (os demais concentram-se em dois processos com critério próprio do
sistema para o saldo após depósito parcial). Alertas vermelhos de teto: de 353 (lei pela data-base) para 38 (pelo trânsito).
`testes/demonstrativos-pge-especiais.json` guarda 135 desses casos especiais para os testes.

### Validação com 2.054 demonstrativos de pagamento da PGE (v0.7.1)

Refeitas as RPVs de um lote de demonstrativos do sistema de requisitórios (emitidos em 10-11/2026), com a tabela
"TJ CNJ 303/2019 (com Selic e EC 136)". Ajustes incorporados a partir do lote:

- **Prazo da RPV**: juros suspensos do recebimento até o 60º dia seguinte, inclusive, como no sistema da PGE
  (antes: 2 meses civis; opção `opcoes.prazo_rpv: "meses"`).
- **Selic-meta de 18/09/2019**: a PGE aplica 5,50% a.a. desde a data da reunião do Copom (a série SGS 432 a registra em
  19/09/2019); afeta os juros da poupança de quem tinha juros correndo em setembro/2019.
- **Índice IPCA-E da PGE** (`dados/pge.json`): nos meses conhecidos, a variação mensal do IPCA-E é a do índice da PGE
  (arredondado a 6 casas, difere cerca de 1 ppm do encadeamento puro).

Resultado (`testes/demonstrativos-pge.test.mjs`, 1.682 RPVs com um depósito e tabelas padrão): 68,5% ao centavo,
91,6% até R$ 0,05 e 99,6% até R$ 1,00 no total requisitado; contribuições e deduções conferem ao centavo.

### Novidades da v0.7

- **Vários credores** (30 ou mais) no pré e no pós: `credores: [{ nome, verbas, contribuicoes? }]` (pré) ou
  `credores: [{ nome, valores, rra_meses? }]` (pós). Totais com principal, juros e cada retenção legal; no pós, o percentual de
  cada credor no requisitório. Os demonstrativos saem com todos os credores, só os selecionados ou um credor isolado.
- **Comparação** (`fase: "comparacao"`): o cálculo da aba Cálculo contra a conta do exequente; mostra excesso, diferenças de
  principal, juros, índice total de juros e retenções, por credor e no total.
- **Identificação** (`identificacao`): processo, exequente/encabeçante, executada, vara, tipo, pasta Attus, procurador,
  citação, sentença, acórdão, conta do exequente e observações; aparece no topo dos demonstrativos.
- **Verbas mensais**: vencimento no mês seguinte (padrão, dia 1, como as contadorias) ou no próprio mês; meses excluídos
  (`valores: { "2020-04": null }`) e exclusão/inclusão em lote; **13º salário** (`decimo: { ativo, base: "media"|"dezembro",
  proporcional }`, com `valores_13`) e **1/3 de férias** (`ferias: { ativo, mes }`, com `valores_ferias`) gerados e editáveis.
- **Planilha**: colar verbas do Excel (Credor · Verba · Competência · Valor; 13/AAAA e F/AAAA) e exportar CSV (abre no Excel,
  com corrigido, juros e total de cada competência); o arquivo exportado pode ser colado de volta.
- **Teto de RPV/OPV**: Lei 11.377/2003 (1.135,2885 UFESPs) e Lei 17.205/2019 (440,214851 UFESPs, desde 08/11/2019), pela UFESP
  do ano da data-base; aviso em vermelho quando um credor ultrapassa.
- **Código de verificação e QR code** em cada demonstrativo: SHA-256 dos dados de entrada, da versão do motor e dos totais.
  "Verificar código" na página recalcula e confere.
- **Retenções legais** (pré) sobre principal + juros por padrão (`base: "principal_juros"`); "só o principal" como opção.
- **Juros como na contadoria**: modelo `contadoria` (6% a.a. até 06/2009 e poupança com TR, creditada no mês) e tabela `ipcae`
  (IPCA-E desde 01/1992); taxa acumulada constante para as verbas anteriores à citação e decrescente depois; o demonstrativo
  detalhado traz, mês a mês, índice, dias, taxa e juros acumulados.
- **Índices**: botão "Buscar índices novos no Banco Central" (consulta direta à API SGS, que aceita chamadas do navegador);
  `.github/workflows/indices.yml` roda `npm run indices` todo mês e publica a página regenerada.

### Novidades da v0.6

- Pós-requisitorial igual ao demonstrativo atual da PGE (RPV 1319/2025, emitido em 05/2026): Tabela CNJ 303 até
  31/12/2021, Selic (acumulado mensal simples) de 01/01/2022 a 31/07/2025 e IPCA-E desde 01/08/2025 (+ 2% a.a. da EC 136,
  com teto Selic). Reproduz R$ 11.010,60 (oficial R$ 11.010,59). Exemplo: `exemplos/pos-rpv-1319-2025.json`.
- Padrões: Selic simples (como o TJSP e a PGE desde 19/06/2024; `selic_modo: "composta"` reproduz cálculos anteriores e `"auto"` escolhe pela data); no pré, Selic só sobre o principal (`selic_base: "principal"`). A OPV 4958/2018, de 2023, usava
  Selic composta: o exemplo fixa `opcoes.selic_modo: "composta"`.
- IRRF no pós: base = principal + juros moratórios atualizados, menos a previdência (`irrf_base: "total"`, padrão);
  `"principal"` mantém o critério anterior (o da OPV 4958/2018).
- Complementação: quadro do saldo por rubrica (principal, juros, deduções, IRRF, líquido, patronais, total) e
  atualização opcional (`saldo.ate`) com a continuação dos juros do cálculo devido.
- Página: "Salvar cálculos" grava um arquivo .json (formato `cefap-calculos`) com todas as abas e modos, reaberto
  por "Abrir cálculos" (ou colado em "Importar dados"); o cálculo da aba Cálculo é o cenário 1 da simulação e um dos dois cálculos da complementação; rubricas sem
  valor são ignoradas; ícones de ajuda nas opções; botões "Demonstrativo simples/detalhado" sempre visíveis (download
  direto quando aberta fora do Claude).

### Novidades da v0.5

- Verbas mensais em grupo: `{ "de": "2019-01", "ate": "2020-12", "dia": "ultimo", "valor": 312.5, "valores": { "2020-01": 330 } }`.
- Contribuições (SPPREV/IPESP e IAMSPE/CBPM, cada uma com `ativo` próprio) viram linhas com memória mês a mês:
  alíquota × principal de cada verba, corrigido sem juros (`base: "principal"`, padrão) ou sobre principal + juros (`"principal_juros"`).
- Pós: deduções e patronais com memória mês a mês própria; natureza tributária aplica a Tabela Selic em todo o período.
- Honorários: `majoracoes` (várias majorações recursais), `polo` (`re`: tabela padrão + juros, correção desde o arbitramento e
  juros desde `data_transito`; `autora`: Selic desde o arbitramento), critério `proveito` (valores do autor e do réu,
  igualados à data-base comum, subtraídos e atualizados; escalonado ou percentual) e `base_valor` opcional.
- Cálculo só de honorários, só de custas ou só de despesas; `fls` em verbas, custas e despesas; `acessorios.tabela`.
- Página: abre zerada (data de hoje), botão Zerar, janela de verbas mensais, opções Sim/Não em botões, painéis retráteis.

## Fontes de dados

- `dados/fontes/`: PDFs oficiais (tabelas do TJSP, IPCA, IPCA-E, UFESP, Selic acumulada).
- `dados/tjsp.json`: as 7 colunas de fatores do TJSP convertidas em variação mensal, com as trocas de
  moeda de cada coluna; tabelas mensais de IPCA, IPCA-E e UFESP; Selic acumulada do TJSP.
- `dados/indices.json`: séries do Banco Central (Selic, IPCA desde 1980, IPCA-E, INPC, TR, taxa legal,
  Selic-meta diária). O IPCA-E do BCB diverge da tabela do TJSP em 05/1993, 06/1993, 11/1995 e
  12/1995; prevalece o valor do TJSP.

Depois do último mês dos PDFs, cada coluna do TJSP é estendida pelo índice correspondente do BCB.

## Tabelas de correção

**Pré-requisitorial:** IPCA-E + Selic + EC 136 (padrão); Tabela EC 113/2021; Tabela Res. CNJ 303/19 -
IPCA-E; Tabela Prática Fazendas (Antiga Modulada); Tabela Prática Fazendas - TR; Tabela Prática INPC +
IPCA; Tabela Prática INPC + IPCA-E; IPCA-E desde 01/1992; IPCA; UFESP; Selic acumulada (TJSP, desde
12/2021); Selic (indébito tributário: Selic do mês seguinte e 1% no mês do cálculo).

**Pós-requisitorial:** Tabela TJ CNJ 303/2019 - IPCA-E com Selic (12/2021 a 07/2025) e IPCA + 2% a.a.
com teto Selic (desde 08/2025); Tabela EC 113/2021 e Tabela Modulada com as mesmas sobreposições;
modulação pela data de expedição (DEPRE).

## Juros moratórios

- Lista de períodos por data (DD/MM/AAAA), com taxa fixa (% a.m. ou a.a.), poupança, taxa legal,
  Selic ou sem juros. Modelos prontos: padrão (6% a.a. até 29/06/2009; poupança desde 30/06/2009);
  CC/1916 e CC/2002; servidores (Tema 905); condenações em geral (Tema 905); 1% a.m. (CTN); 6% e 12% a.a.
- **Contagem por dias, convenção 30/360** (a mesma do demonstrativo da PGE): taxa anual ÷ 360 por
  dia; mensal ÷ 30. Poupança: 0,5% a.m. até 03/05/2012; depois, 70% da Selic-meta ÷ 12 quando a meta
  for ≤ 8,5% a.a., dia a dia.
- **Trava da Selic:** quando a tabela aplica a Selic, não há juros em separado (desde 09/12/2021).
- **Juros adicionados:** juros apurados pelo cálculo sobre o principal corrigido; os juros já
  existentes na conta só são corrigidos.
- Pós-requisitorial: período de graça (data-limite de apresentação a 31/12 do exercício) ou prazo
  fixo de 2 meses da RPV, mostrados no quadro de juros com as datas de início e fim.

## Verbas, contribuições e IRRF

- Tipos de verba: principal, juros moratórios (já apurados), honorários de sucumbência, custas,
  SPPREV, IPESP, IAMSPE, CBPM, contribuição patronal, outra. Cada verba indica se recebe juros.
  SPPREV, IPESP, IAMSPE, CBPM e patronal nunca recebem juros; descontos aparecem negativos.
- Pré-requisitorial: contribuições calculadas sobre principal + juros de cada verba, com alíquotas
  por competência sugeridas e editáveis (IPESP 6% até 20/09/2003; 11% depois; SPPREV progressiva de
  11% a 16% desde 05/06/2020; IAMSPE 2% (2% ou 3% desde 16/10/2020); CBPM 3% até 02/1983 e 2% depois).
- Pós-requisitorial: **total atualizado** = requisitado + contribuições patronais (desembolso do
  Estado); **total pago** = requisitado − deduções − IRRF (líquido ao credor).
- IRRF por RRA (art. 12-A da Lei 7.713/88): tabela mensal do mês do pagamento aplicada a
  (principal − contribuição previdenciária) ÷ N meses, vezes N. Juros moratórios não tributados.
  Tabelas de 1996 a 2026, com a redução da Lei 15.270/2025.

## Conferências

- As 6 colunas puras do TJSP reproduzem os fatores publicados (de 1970 a 2026, inclusive nas trocas
  de moeda), com erro relativo abaixo de 2 ppm.
- OPV 4958/2018 (PGE/SP): principal R$ 10.286,90 (oficial 10.286,89); juros corrigidos 5.981,80
  (igual); juros adicionados 10.123,69 (oficial 10.123,54); SPPREV 822,95 (igual); IRRF 1.717,63
  (oficial 1.717,62); os cinco períodos de juros com as mesmas datas do demonstrativo oficial.

- Contadoria (caso real anonimizado, 09/2013): correção idêntica em todas as 74 linhas; principal R$ 19.039,52 (contadoria 19.039,50);
  IAMSPE 380,76 (380,79); juros 5.914,93 (5.968,20). A diferença de juros (0,31 p.p.) vem da contadoria ter aplicado a regra
  antiga da poupança (0,5% + TR) de 06 a 11/2012, quando a Selic-meta já estava abaixo de 8,5% a.a. (vale a regra nova).

## Pontos para validação

1. Alíquota do IPESP antes de 09/2003 (6% sugerido) e a alíquota efetiva do SPPREV desde 2020.
2. Base das retenções no pré-requisitorial: principal + juros (padrão desde a v0.7); só o principal como opção (orientação anterior).
3. Selic simples como padrão (TJSP e PGE desde 2022); composta disponível como opção.
4. IRRF: base principal + juros (padrão desde a v0.6; a OPV 4958/2018 e o Tema 808/STF excluem os juros); sem desconto simplificado e sem dependentes; honorários fora da base.
5. Pagamentos parciais abatidos proporcionalmente (a OPV imputa o depósito ao principal).

Cálculo estimativo, sujeito a conferência.
