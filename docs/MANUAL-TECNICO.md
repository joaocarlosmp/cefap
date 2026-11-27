# Calculadora de Débitos da Fazenda Pública (CEFAP) — manual técnico

Motor v0.8.1. Este manual descreve o que o motor faz, como chamá-lo e quais convenções ele segue, para quem for
transformar a calculadora em skill do Claude ou integrá-la em outro sistema. A referência das tabelas, modelos de juros,
opções, alíquotas e tetos é gerada do próprio código em `docs/REFERENCIA-TABELAS.md`.

## 1. Arquitetura

```
motor/            motor de cálculo (ES modules, sem dependências)
  datas.mjs         datas e meses (AAAA-MM-DD, AAAA-MM)
  graca.mjs         período de graça (precatório) e prazo da RPV (60 dias)
  regras-sp.mjs     tabelas pré e pós, modelos de juros, opções padrão, datas-marco
  honorarios.mjs    honorários (art. 85 do CPC, faixas, salário mínimo)
  tributos.mjs      IRRF (RRA), contribuições (SPPREV, IPESP, IAMSPE, CBPM)
  nucleo.mjs        evolução mês a mês (correção, juros, Selic, teto da EC 136) e memória
  calculo.mjs       entrada → resultado: pre, pos, simulacao, complementacao, estorno; despacho `calcular()`
  extras.mjs        vários credores, comparação com o exequente, teto de RPV, código de verificação (SHA-256)
  informativo.mjs   informativo pós no formato do demonstrativo de pagamento (seções por data)
  relatorio.mjs     memória de cálculo em Markdown
  pdf.mjs           demonstrativos simples e detalhado, informativo (jsPDF + autotable + QR)
dados/            índices (indices.json: BCB/SGS), tabelas do TJSP (tjsp.json), ajustes da PGE (pge.json)
  carregar.mjs      carrega e aplica os ajustes da PGE (ajustes-pge.mjs)
  atualizar-indices.mjs   baixa as séries do Banco Central (npm run indices)
  extrair-tjsp.py   reextrai as tabelas do TJSP dos PDFs em dados/fontes
web/              página única (template.html + build.mjs → calculadora.html, ~720 KB, motor e dados embutidos)
cli.mjs           linha de comando
testes/           node --test (46 testes; inclui 1.682 + 135 casos dos demonstrativos da PGE)
exemplos/         entradas JSON, memórias (.md) e PDFs de referência
docs/             este manual, referência gerada, histórico de decisões, roteiro para a skill
```

Uso programático:

```js
import { calcular } from './motor/calculo.mjs';
import { carregarDados } from './dados/carregar.mjs';
import { relatorioMarkdown } from './motor/relatorio.mjs';
const D = carregarDados();                 // índices + TJSP + ajustes da PGE
const r = calcular(entrada, D);            // entrada: objeto JSON (ver §3)
console.log(relatorioMarkdown(r));         // memória de cálculo
```

Linha de comando: `node cli.mjs entrada.json [--md saida.md] [--pdf saida.pdf [--simples]] [--informativo saida.pdf [--com-atualizacoes]] [--json saida.json]`.
Sem opções, imprime a memória em Markdown. PDFs exigem `npm install` (jspdf, jspdf-autotable, qrcode-generator).

## 2. Convenções de cálculo

- **Datas**: ISO (`AAAA-MM-DD`; meses `AAAA-MM`). Juros simples, contagem 30/360 (mês comercial).
- **Fatores do TJSP**: o índice do mês *m* leva o valor de *m* para *m+1*; um valor numa data usa o índice do mês da data.
- **Selic** (EC 113/2021): simples por padrão (TJSP/PGE desde 19/06/2024); composta e "auto" (pela data) como opção.
  No pré, a Selic incide só sobre o principal por padrão (`selic_base: "principal"`); os juros apurados antes dela ficam
  **congelados** (tese da PGE; `juros_anteriores: "congelados"`). Opções: `"ipcae"` ou `"indice"` com
  `juros_anteriores_indices: [{ de, ate, indice }]` (um ou vários índices por período, aplicados só nos meses de Selic;
  meses sem período ficam congelados).
  No pós, convenção do mês de crédito (Selic de 12/2021 a 06/2025 para conta de 31/12/2021 a 31/07/2025).
- **EC 136/2025**: pós, desde 01/08/2025, IPCA-E + 2% a.a. (os demonstrativos da PGE usam IPCA-E, não IPCA cheio),
  limitado ao total pela Selic (opção `teto_selic`). Pré: IPCA + 2% a.a. desde 10/09/2025.
- **Juros da poupança**: 0,5% a.m. ou 70% da Selic-meta/12 (diário pela Selic-meta), sem TR (padrão PGE). Convenção
  `mensal` (`{ tipo: "poupanca", convencao: "mensal" }`): taxa de juros da poupança do mês, da série do BCB, como nas
  planilhas de contadores. Modelos com TR (`padrao_tr`, `contadoria`) reproduzem cálculos de contadoria judicial.
- **Correção por período** (`correcao`, pré e pós): lista `[{ de: "AAAA-MM"|null, ate: "AAAA-MM"|null, indice }]` que
  substitui os índices da tabela; os meses não cobertos seguem a tabela. Índices: colunas do TJSP (`tjsp:cnj303`,
  `tjsp:ec113`, `tjsp:modulada`, `tjsp:fazendas_tr`, `tjsp:inpc_ipca`, `tjsp:inpc_ipcae`, `tjsp:ipcae_9201`), `ipcae`,
  `ipcae_sd2020` (sem as deflações de 2020), `ipca`, `inpc`, `tr`, `ufesp`, `selic`, `ec136`, `nenhum` e `tabela` (o da
  tabela escolhida). A página preenche a lista com os índices da tabela (`indicesDaTabela`) e marca "personalizada" quando
  alterada. Um período `selic` trava os juros em separado nos mesmos meses (de 09/12/2021 quando começa em 12/2021; até a
  véspera dos 2% da EC 136 quando esta vem logo depois); `opcoes.travar_juros_selic: false` retira a trava (também nas
  tabelas padronizadas). O modelo de juros escolhido é refeito sobre a tabela efetiva (corta na trava e retoma depois dela).
- **Prazo da RPV** (pós): juros suspensos do recebimento até o 60º dia seguinte, inclusive (sistema da PGE); opção de 2 meses civis.
  Pago depois do prazo, os juros voltam a correr desde o dia seguinte ao fim do prazo.
- **Período de graça** (precatório, art. 100, §5º, CF; Tema 1335/STF): só correção, sem juros.
- **Teto de RPV/OPV (SP)**: lei vigente no **trânsito em julgado** da fase de conhecimento (Tema 792/STF): até 06/11/2019,
  Lei 11.377/2003 (1.135,2885 UFESPs); desde 07/11/2019, Lei 17.205/2019 (440,214851 UFESPs). UFESP do ano da data-base.
  Crédito do credor sem honorários e custas. Acima do teto: alerta vermelho.
- **Renúncia ao excedente** (pós, RPV): na data da renúncia, o crédito do credor é reduzido ao teto; deduções e
  contribuições na mesma proporção; o dia da renúncia já corre sobre o crédito reduzido. Critérios: `apj` (padrão,
  sistema da PGE: lei e UFESP da data da renúncia) e `tema792` (lei do trânsito, UFESP da data-base). O resultado traz os dois.
- **Pagamentos** (pós): por rubrica (`rubrica`: descrição da linha da conta) — os juros adicionados ao principal passam à
  rubrica de juros, cada valor sai só da sua rubrica, o saldo do principal segue com juros desde o dia seguinte; pagamento a
  maior deixa saldo negativo com aviso. Sem `rubrica`: abatimento proporcional.
- **Honorários e despesas no pós**: sem juros por padrão (`juros_honorarios`: `nao` | `principal` | `ec136`).
- **Requisitório expedido antes de 01/08/2025 e pago depois**: `ec136_anteriores`: `ec136` (padrão) ou `selic` (Selic até o pagamento).
- **Retenções no pré** (SPPREV/IPESP, IAMSPE/CBPM): alíquota da época de cada competência × (principal + juros) por padrão;
  "só o principal" como opção (`base: "principal"`).
- **Verbas mensais** (pré): vencimento no mês seguinte, dia 1 (padrão das contadorias) ou no próprio mês; meses excluídos
  (`valores: { "AAAA-MM": null }`); 13º (`decimo`) e 1/3 de férias (`ferias`) gerados e editáveis.
- **IRRF** (pós): RRA (art. 12-A da Lei 7.713/88), base principal + juros por padrão (`irrf_base: "total"`).
- **Ajustes da PGE** (`dados/pge.json`, aplicados ao carregar): índice IPCA-E da PGE (6 casas) nos meses conhecidos;
  Selic-meta de 5,50% desde 18/09/2019 (o BCB registra 19/09).
- **Código de verificação**: SHA-256 de {versão do motor, entrada, totais} → `XXXX-XXXX-XXXX-XXXX` (e QR no PDF).
  Qualquer mudança de dados, critérios ou versão muda o código.

## 3. Entrada (JSON) por fase

Campos comuns: `fase`, `data_calculo`, `tabela` (id; ver referência), `juros` (id de modelo, `"nenhum"` ou lista de
períodos `{ de, ate, tipo: "fixo"|"poupanca"|"poupanca_total"|"taxa_legal"|"selic", taxa, unidade: "am"|"aa", convencao? }`),
`opcoes` (ver referência), `identificacao` (opcional: `processo, exequente, executado, vara, tipo, pasta, procurador,
citacao, sentenca, acordao, conta_exequente, observacoes`).

### `pre` — liquidação / cumprimento de sentença
- `termo_inicial_juros` (citação), `selic_base` (`principal` | `total`).
- `verbas`: avulsas `{ tipo, descricao, vencimento, valor, incide_juros?, base_honorarios?, base_contribuicoes?, fls? }`
  ou mensais `{ tipo, descricao, de: "AAAA-MM", ate, valor, valores?: {mês: valor|null}, vencimento_mes: "seguinte"|"proprio",
  dia: 1..31|"ultimo", decimo?: { ativo, base: "media"|"dezembro", proporcional }, valores_13?: {ano: valor|null},
  ferias?: { ativo, mes }, valores_ferias?: {ano: valor|null} }`. Tipos: `principal`, `outro`, deduções.
- Vários credores: `credores: [{ nome, verbas, contribuicoes?, termo_inicial_juros? }]` no lugar de `verbas`.
- `contribuicoes`: `{ spprev: { ativo, base?, periodos? }, assistencia: { ativo, tipo: "iamspe"|"cbpm", base?, periodos? } }`.
- `custas`, `despesas`: `[{ descricao, data, valor, fls? }]`.
- `honorarios`: `[{ criterio: "art85"|"percentual"|"valor_fixo"|"proveito"|"nenhum", polo: "re"|"autora", data_sm?, percentual?, valor?, majoracoes? }]`.
- `correcao` (opcional): índices por período (seção 2).
- `acessorios` (opcional): `{ custas: { tabela?, juros?, correcao? }, despesas: { ... } }` — tabela e/ou índices por período
  próprios para custas e para despesas (ex.: só IPCA-E, sem Selic: `correcao: [{ de: null, ate: null, indice: "tjsp:cnj303" }]`).
  O formato antigo `{ tabela, juros, correcao }` vale para os dois. Sem nada, seguem a tabela e os índices do cálculo.
- Honorários `valor_fixo` e `proveito` aceitam `correcao` (índices por período) além de `tabela` e `juros`.
- Exemplos: `exemplos/pre-servidor.json`, `pre-multicredores.json`, `pre-contadoria-servidora.json`,
  `pre-correcao-personalizada-contador.json` (conta de contador: IPCA-E/1992 até 11/2021, Selic até o fim, poupança mensal).

### `comparacao` — conta da calculadora x conta do exequente
- Entrada do `pre` + `exequente: { fls?, credores: [{ nome, principal, juros, retencoes, total? }], honorarios?, custas?, despesas? }`.
- Saída: diferenças por rubrica, índice total de juros, excesso (R$ e %), por credor. Exemplo: `comparacao-servidora.json`.

### `simulacao` — cenários do pré
- Entrada do `pre` + `cenarios: [{ nome, tabela, juros, selic_base?, opcoes?, termo_inicial_juros? }]` (2 a 6). Exemplo: `simulacao-tabelas.json`.

### `pos` — precatório ou RPV
- `requisitorio` (`precatorio` | `rpv`), `natureza` (`geral` | `alimentar` | `tributaria`), `data_base` (da conta),
  `apresentacao` (recebimento do ofício), `exercicio?`, `transito_julgado?`, `irrf` (bool), `rra_meses`, `irrf_base?`.
- `valores`: `[{ tipo: "principal"|"juros"|"honorarios"|"custas"|"outro"|"spprev"|"ipesp"|"iamspe"|"cbpm"|"patronal", descricao, valor, incide_juros? }]`.
- `pagamentos`: `[{ data, valor, descricao?, rubrica? }]`; `renuncia: { data, criterio: "apj"|"tema792" }`;
  `estornos_ir: [{ descricao?, data_retencao, valor, data_estorno? }]` (usados no informativo).
- Vários credores: `credores: [{ nome, valores, rra_meses?, pagamentos?, renuncia? }]`.
- Exemplos: `pos-opv-4958-2018.json`, `pos-rpv-1319-2025.json`, `pos-opv-5935-2022.json`, `pos-rpv-renuncia.json`,
  `pos-rpv-estorno-complementar.json`, `pos-multicredores-rpv.json`, `pos-precatorio.json`.

### `complementacao` — pago x devido
- Entrada do `pos` + `cenarios: [pago, devido]` (cada um com `tabela`, `juros`, conta própria opcional) + `saldo: { ate? }`.

### `estorno` — IRPF retido a maior e contribuições a restituir
- `itens: [{ tipo: "irpf", base, data_base, rra_original, rra_correto } | { tipo: "contribuicao", valor, data_base }]`, `tabela` (`est-*`), `juros`.

### Informativo (pós)
- `informativoPos(entrada, D, { detalhado })` → seções `conta`, `conversao` (só no detalhado), `renuncia`, `deposito`
  (inclusive complementares), `estorno`; `gerarInformativo(inf, jsPDF, opções)` → PDF.

## 4. Resultado (principais campos)

`fase`, `versao`, `tabela`, `tabela_nome`, `data_calculo`, `atualizado_ate`, `totais` (pré: `principal`,
`juros_corrigidos`, `juros_adicionados`, `condenacao`, `contribuicoes`, `liquido_credor`, `custas`, `despesas`,
`honorarios`, `geral`; pós: `requisitado`, `total_atualizado`, `deducoes`, `patronal`, `irrf`, `total_pago`),
`itens`/`creditos`/`deducoes`/`patronais`, `memoria` (por mês: índice, fator, juros, saldos), `juros_efetivos`,
`tabela_juros`, `tabela_indices`, `periodo_suspensao`, `teto_rpv`, `renuncia`, `pagamentos`, `alertas` (vermelho),
`avisos`, `codigo` (`{ hash, codigo }`). Vários credores: `multi: true`, `credores: [{ nome, resultado }]`,
`resumo_credores` (pré) ou percentuais (pós).

## 5. Validação

- Demonstrativos oficiais reproduzidos: OPV 4958/2018, RPV 1319/2025 (diferença de R$ 0,01), OPV 5935/2022 (exato).
- Contadoria (caso real anonimizado, 09/2013): correção exata nas 74 linhas; juros com 0,31 p.p. de diferença (a contadoria aplicou a regra
  antiga da poupança de 06 a 11/2012).
- 2.054 demonstrativos de pagamento de RPV da PGE (11/2026): 87% até R$ 0,05 e 95% até R$ 1,00 no total; caso padrão
  (1.682): 91,6% até R$ 0,05 e 99,6% até R$ 1,00; renúncias 21/23 ao centavo; tabela "IPCA-E a partir de julho de 2009"
  42/42; Selic até o pagamento 20/21; depósitos parciais por rubrica 67/111 até R$ 1,00.
- Conta de contador credenciado (caso real anonimizado, 10/2025; R$ 137.514.238,24): reproduzida com diferença de R$ 15,90 usando
  coluna IPCA-E/1992 do TJSP até 11/2021, Selic de 12/2021 até o cálculo (sem EC 136), juros pela taxa mensal da poupança
  até 30/11/2021, Selic sobre a totalidade e despesas só pelo IPCA-E.
- Divergências conhecidas: saldo após depósito parcial em dois processos (fator do sistema não identificado); IR estornado
  no mês do estorno (o sistema aplica fator diferente do IPCA-E); juros sobre honorários aplicados de forma irregular pelo sistema.

## 6. Manutenção

- Índices: `npm run indices` (mensal, após o IPCA-E); a página também busca meses novos no BCB. `.github/workflows/indices.yml`
  automatiza no GitHub.
- Tabelas do TJSP: novo PDF em `dados/fontes` → `python3 dados/extrair-tjsp.py`.
- Página: editar `web/template.html` → `node web/build.mjs`. Nomes de nível superior não podem se repetir entre os
  módulos de `motor/` (o build junta tudo num só script; `pdf.mjs` fica isolado).
- Referência: `node docs/gerar-referencia.mjs` após mudar tabelas, modelos ou opções.
