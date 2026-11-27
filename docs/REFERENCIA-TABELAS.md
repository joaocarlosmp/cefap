# Referência gerada do motor (v0.9.1)

Gerado por `node docs/gerar-referencia.mjs`. Não editar à mão.

## Tabelas pré-requisitoriais

### `padrao-ec136` — IPCA-E + Selic + EC 136 (padrão)

IPCA-E (tabela CNJ 303/TJSP) até 11/2021; Selic de 12/2021 a 08/2025; IPCA + juros desde 09/2025.

- Até 11/2021: IPCA-E (Tabela Res. CNJ 303/19 - IPCA-E do TJSP) + juros conforme os períodos de juros.
- 12/2021 a 08/2025: Selic (EC 113/2021), que engloba correção e juros; juros em separado travados de 09/12/2021 a 09/09/2025.
- Desde 09/2025: IPCA (EC 136/2025) + juros conforme os períodos de juros (modelo: 2% a.a. desde 10/09/2025), limitado ao total pela Selic se a opção estiver marcada.

Índices por período (`correcao`): início a 2021-11: `tjsp:cnj303`; 2021-12 a 2025-08: `selic`; 2025-09 a em diante: `ec136`

Juros padrão: `padrao` · Selic de 2021-12 a 2025-08 · EC 136 desde o índice de 2025-09

### `ipcae-selic` — IPCA-E + Selic (sem EC 136)

IPCA-E (tabela CNJ 303/TJSP) até 11/2021; Selic desde 12/2021 até o cálculo, sem o regime da EC 136.

- Até 11/2021: IPCA-E (Tabela Res. CNJ 303/19 - IPCA-E do TJSP) + juros conforme os períodos de juros.
- Desde 12/2021: Selic (EC 113/2021) até a data do cálculo, que engloba correção e juros; juros em separado travados desde 09/12/2021. Não aplica o IPCA + 2% a.a. da EC 136/2025.

Índices por período (`correcao`): início a 2021-11: `tjsp:cnj303`; 2021-12 a em diante: `selic`

Juros padrão: `padrao` · Selic de 2021-12 a pagamento

### `tjsp-ec113` — Tabela Emenda Constitucional 113/2021 (TJSP)

IPCA-E; TR de 12/2009 a 03/2015; IPCA-E; Selic desde 12/2021.

- Correção pela coluna "Tabela Emenda Constitucional nº 113/2021" do TJSP: IPCA-E; composição IPCA-E + TR em 12/2009; TR de 01/2010 a 02/2015; composição TR + IPCA-E em 03/2015; IPCA-E.
- Desde 12/2021: Selic (EC 113/2021), que engloba correção e juros; juros em separado travados desde 09/12/2021.

Índices por período (`correcao`): início a 2021-11: `tjsp:ec113`; 2021-12 a em diante: `selic`

Juros padrão: `padrao` · Selic de 2021-12 a pagamento

### `tjsp-cnj303` — Tabela Res. CNJ 303/19 - IPCA-E (TJSP)

IPCA-E em todo o período (Tema 810/STF), sem TR nem Selic.

- Correção pela coluna "Tabela Res. CNJ nº 303/19-IPCA-E" do TJSP em todo o período; juros conforme os períodos de juros.

Índices por período (`correcao`): início a em diante: `tjsp:cnj303`

Juros padrão: `padrao`

### `tjsp-modulada` — Tabela Prática Fazendas (Antiga Modulada) (TJSP)

INPC até 05/2009; TR de 06/2009 a 03/2015; IPCA-E depois; sem Selic.

- Correção pela coluna "Tabela Prática Fazendas (Antiga Modulada)" do TJSP: INPC até 05/2009; composição em 06/2009; TR de 07/2009 a 02/2015; composição em 03/2015; IPCA-E desde 04/2015.

Índices por período (`correcao`): início a em diante: `tjsp:modulada`

Juros padrão: `padrao`

### `tjsp-fazendas-tr` — Tabela Prática Fazendas - TR (TJSP)

INPC até 05/2009; TR desde 06/2009 (Lei 11.960/09, sem modulação).

- Correção pela coluna "Tabela Prática Fazendas - TR" do TJSP: INPC até 05/2009; composição em 06/2009; TR desde 07/2009.

Índices por período (`correcao`): início a em diante: `tjsp:fazendas_tr`

Juros padrão: `padrao`

### `tjsp-pratica-ipca` — Tabela Prática - INPC + IPCA (TJSP)

INPC até 06/2009; IPCA desde 07/2009 (débitos judiciais em geral).

- Correção pela coluna "INPC+IPCA (IPCA desde jul./09)" do TJSP.

Índices por período (`correcao`): início a em diante: `tjsp:inpc_ipca`

Juros padrão: `padrao`

### `tjsp-pratica-ipcae` — Tabela Prática - INPC + IPCA-E (TJSP)

INPC até 06/2009; IPCA-E desde 07/2009.

- Correção pela coluna "INPC+IPCA-e (IPCA-e desde jul./09)" do TJSP.

Índices por período (`correcao`): início a em diante: `tjsp:inpc_ipcae`

Juros padrão: `padrao`

### `ipcae` — IPCA-E (IBGE) desde 01/1992

IPCA-E em todo o período (coluna "IPCA-e desde jan./92" do TJSP).

- Correção pelo IPCA-E desde 01/1992 (coluna "INPC+IPCA-e (IPCA-e desde jan./92)" do TJSP).

Índices por período (`correcao`): início a em diante: `tjsp:ipcae_9201`

Juros padrão: `padrao`

### `ipca` — IPCA (IBGE)

IPCA em todo o período (desde 01/1980).

- Correção pelo IPCA (IBGE) mês a mês, conforme a tabela do TJSP.

Índices por período (`correcao`): início a em diante: `ipca`

Juros padrão: `padrao`

### `ufesp` — UFESP

Variação da UFESP (desde 01/1989).

- Correção pela variação da UFESP (tabela do TJSP).

Índices por período (`correcao`): início a em diante: `ufesp`

Juros padrão: `padrao`

### `selic-tjsp` — Selic acumulada (TJSP), desde 12/2021

Selic simples desde 12/2021 (Comunicado DEPRE 04/2024); engloba correção e juros.

- Selic acumulada de forma simples desde 12/2021 (tabela do TJSP; Comunicado DEPRE nº 04/2024): variação = diferença entre os acumulados. Engloba correção e juros; não há juros em separado.

Índices por período (`correcao`): início a 2021-11: `ipcae`; 2021-12 a em diante: `selic`

Juros padrão: `nenhum` · Selic de 2021-12 a pagamento

### `selic-tributaria` — Selic (indébito tributário)

Selic do mês seguinte ao pagamento indevido e 1% no mês do cálculo.

- Selic acumulada de forma simples, do mês seguinte ao do pagamento indevido até o mês anterior ao do cálculo, mais 1% no mês do cálculo (art. 39, §4º, Lei 9.250/95; art. 167, parágrafo único, CTN). Engloba correção e juros.

Juros padrão: `nenhum`

### `selic-pura` — Selic em todo o período

Selic desde a data-base (engloba correção e juros).

- Selic em todo o período, desde a data-base, acumulada conforme a opção (composta ou simples). Engloba correção e juros; não há juros em separado.

Índices por período (`correcao`): início a em diante: `selic`

Juros padrão: `nenhum` · Selic de 1900-01 a pagamento

## Tabelas pós-requisitoriais

### `pos-cnj303` — Tabela TJ CNJ 303/2019 - IPCA-E (com Selic e EC 136)

IPCA-E (CNJ 303) até 12/2021; Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. com teto Selic desde 08/2025.

- Até 31/12/2021: coluna "Tabela Res. CNJ nº 303/19-IPCA-E" do TJSP.
- 01/01/2022 a 31/07/2025: Selic (EC 113/2021); no período de graça, só IPCA-E (Tema 1335/STF). Juros em separado travados de 09/12/2021 a 31/07/2025.
- Desde 01/08/2025: IPCA-E (como no demonstrativo da PGE) + juros (modelo: 2% a.a.) com teto Selic (EC 136/2025; Prov. CNJ 207/2025); no período de graça, só IPCA-E.

Índices por período (`correcao`): início a 2021-11: `tjsp:cnj303`; 2021-12 a 2025-06: `selic`; 2025-07 a em diante: `ec136`

Juros padrão: `padrao` · Selic de 2021-12 a 2025-06 · EC 136 desde o índice de 2025-07

### `pos-ec113` — Tabela EC 113/2021 (TJSP) (com Selic e EC 136)

IPCA-E; TR de 12/2009 a 03/2015; IPCA-E; Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. desde 08/2025.

- Até 31/12/2021: coluna "Tabela Emenda Constitucional nº 113/2021" do TJSP (TR de 12/2009 a 03/2015).
- 01/01/2022 a 31/07/2025: Selic; no período de graça, só IPCA-E. Desde 01/08/2025: IPCA-E + juros com teto Selic.

Índices por período (`correcao`): início a 2021-11: `tjsp:ec113`; 2021-12 a 2025-06: `selic`; 2025-07 a em diante: `ec136`

Juros padrão: `padrao` · Selic de 2021-12 a 2025-06 · EC 136 desde o índice de 2025-07

### `pos-modulada` — Tabela Modulada (TJSP) (com Selic e EC 136)

INPC até 05/2009; TR até 03/2015; IPCA-E; Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. desde 08/2025.

- Até 31/12/2021: coluna "Tabela Prática Fazendas (Antiga Modulada)" do TJSP.
- 01/01/2022 a 31/07/2025: Selic; no período de graça, só IPCA-E. Desde 01/08/2025: IPCA-E + juros com teto Selic.

Índices por período (`correcao`): início a 2021-11: `tjsp:modulada`; 2021-12 a 2025-06: `selic`; 2025-07 a em diante: `ec136`

Juros padrão: `padrao` · Selic de 2021-12 a 2025-06 · EC 136 desde o índice de 2025-07

### `sp-pos` — Modulação pela data de expedição (DEPRE)

TR de 12/2009 a 03/2015 só para expedidos até 25/03/2015; senão IPCA-E; Selic; EC 136.

- Até 31/12/2021: Tabela EC 113 do TJSP (com TR) se o requisitório foi expedido até 25/03/2015; senão Tabela CNJ 303 (IPCA-E).
- 01/01/2022 a 31/07/2025: Selic; no período de graça, só IPCA-E. Desde 01/08/2025: IPCA-E + juros com teto Selic.

Índices por período (`correcao`): início a 2021-11: `tabela`; 2021-12 a 2025-06: `selic`; 2025-07 a em diante: `ec136`

Juros padrão: `padrao` · Selic de 2021-12 a 2025-06 · EC 136 desde o índice de 2025-07

### `pos-fazendas-tr` — Tabela Prática Fazendas - TR (TJSP) (com Selic e EC 136)

INPC até 05/2009; TR desde 06/2009 (sem modulação); Selic de 01/2022 a 07/2025; IPCA-E + 2% a.a. desde 08/2025.

- Até 31/12/2021: coluna "Tabela Prática Fazendas - TR" do TJSP (TR desde 07/2009, sem a modulação das ADIs 4357/4425). Útil para refazer pagamentos feitos pela TR.
- 01/01/2022 a 31/07/2025: Selic; no período de graça, só correção. Desde 01/08/2025: IPCA-E + juros com teto Selic.

Índices por período (`correcao`): início a 2021-11: `tjsp:fazendas_tr`; 2021-12 a 2025-06: `selic`; 2025-07 a em diante: `ec136`

Juros padrão: `padrao` · Selic de 2021-12 a 2025-06 · EC 136 desde o índice de 2025-07

### `pos-ipcae-jul2009` — IPCA-E a partir de julho de 2009 (PGE; título)

Tabela prática do TJSP até 06/2009; IPCA-E desde 07/2009 até o pagamento, sem Selic e sem a deflação de 2020; juros da poupança contínuos.

- Até 06/2009: tabela prática do TJSP (coluna "Tabela Res. CNJ nº 303/19-IPCA-E"); o índice da PGE só aparece nos demonstrativos a partir de 06/2009.
- Desde 07/2009: IPCA-E mês a mês até o pagamento, sem Selic e sem a EC 136 (índice fixado no título). Como no sistema da PGE, as deflações de abril e maio de 2020 não são aplicadas (variação zero).
- Juros: os do modelo escolhido, sem trava da Selic (padrão: 6% a.a. até 29/06/2009 e poupança depois, inclusive após 12/2021). Prazo da RPV e período de graça: juros suspensos.

Índices por período (`correcao`): início a 2009-06: `tjsp:cnj303`; 2009-07 a em diante: `ipcae_sd2020`

Juros padrão: `padrao`

### `pos-ipcae-mar2015` — IPCA-E a partir de março de 2015 (PGE; título)

Tabela Modulada do TJSP (TR até 03/2015; IPCA-E depois) até 12/2019; IPCA-E desde 01/2020, sem Selic e sem a deflação de 2020.

- Até 12/2019: coluna "Tabela Prática Fazendas (Antiga Modulada)" do TJSP (TR de 07/2009 a 03/2015 e IPCA-E desde então), que coincide com o índice da PGE.
- Desde 01/2020: IPCA-E mês a mês até o pagamento, sem Selic e sem a EC 136 (índice fixado no título); as deflações de abril e maio de 2020 não são aplicadas.
- Juros: os do modelo escolhido, sem trava da Selic. Prazo da RPV e período de graça: juros suspensos.

Índices por período (`correcao`): início a 2019-12: `tjsp:modulada`; 2020-01 a em diante: `ipcae_sd2020`

Juros padrão: `padrao`

### `pos-selic` — Tabela Selic (crédito tributário)

Selic em todo o período; no período de graça, só correção.

- Selic em todo o período (crédito de natureza tributária: mesmos critérios dos créditos da Fazenda). No período de graça, só correção pelo IPCA-E/IPCA (Tema 1335/STF). Não há juros em separado.

Índices por período (`correcao`): início a em diante: `selic`

Juros padrão: `nenhum` · Selic de 1900-01 a pagamento

## Índices para a correção por período (`correcao`)

| Id | Índice |
|---|---|
| `tabela` | Índice da tabela escolhida |
| `tjsp:cnj303` | TJSP: Res. CNJ 303/19 (IPCA-E) |
| `tjsp:ec113` | TJSP: EC 113/2021 (com TR de 2010 a 2015) |
| `tjsp:modulada` | TJSP: Fazendas (antiga Modulada) |
| `tjsp:fazendas_tr` | TJSP: Fazendas-TR |
| `tjsp:inpc_ipca` | TJSP: prática INPC/IPCA |
| `tjsp:inpc_ipcae` | TJSP: prática INPC/IPCA-E |
| `tjsp:ipcae_9201` | IPCA-E desde 01/1992 (TJSP) |
| `ipcae` | IPCA-E (IBGE) |
| `ipcae_sd2020` | IPCA-E sem as deflações de 2020 |
| `ipca` | IPCA (IBGE) |
| `inpc` | INPC (IBGE) |
| `tr` | TR |
| `ufesp` | UFESP |
| `selic` | Selic (engloba correção e juros) |
| `ec136` | EC 136: IPCA/IPCA-E + 2% a.a. (teto Selic) |
| `nenhum` | Sem correção |

## Modelos de juros

### `padrao`

Padrão: 6% a.a. até 29/06/2009; poupança desde 30/06/2009; Selic; 2% a.a. (EC 136)

- início a 2009-06-29: fixo — art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) / CC 6% a.a.
- 2009-06-30 a pagamento: poupanca — art. 1º-F da Lei 9.494/97 (Lei 11.960/09) c/c MP 567/12 (Lei 12.703/12)

### `civil`

CC/1916 6% a.a. até 10/01/2003; CC/2002 12% a.a. até 29/06/2009; poupança

- início a 2003-01-10: fixo — art. 1.062 do CC/1916 6% a.a.
- 2003-01-11 a 2009-06-29: fixo — art. 406 do CC/2002 c/c art. 161, §1º, do CTN 12% a.a.
- 2009-06-30 a pagamento: poupanca — art. 1º-F da Lei 9.494/97 (Lei 11.960/09) c/c MP 567/12 (Lei 12.703/12)

### `servidor`

Servidores (Tema 905/STJ): 12% a.a. até 23/08/2001; 6% a.a. até 29/06/2009; poupança

- início a 2001-08-23: fixo — Decreto-Lei 2.322/87 (verbas alimentares) 12% a.a.
- 2001-08-24 a 2009-06-29: fixo — art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) 6% a.a.
- 2009-06-30 a pagamento: poupanca — art. 1º-F da Lei 9.494/97 (Lei 11.960/09) c/c MP 567/12 (Lei 12.703/12)

### `geral905`

Condenações em geral (Tema 905/STJ): 6% a.a. até 2002; Selic 2003 a 06/2009; poupança

- início a 2002-12-31: fixo — art. 1.062 do CC/1916 6% a.a.
- 2003-01-01 a 2009-06-30: selic — art. 406 do CC/2002 (Selic, vedada cumulação com correção)
- 2009-07-01 a pagamento: poupanca — art. 1º-F da Lei 9.494/97 (Lei 11.960/09) c/c MP 567/12 (Lei 12.703/12)

### `contadoria`

Contadoria: 6% a.a. até 29/06/2009; poupança com TR, pelo rendimento creditado no mês, desde 30/06/2009

- início a 2009-06-29: fixo — art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) / CC 6% a.a.
- 2009-06-30 a pagamento: poupanca_total — rendimento total da poupança (TR + juros) creditado no mês, como nas planilhas de contadoria (convenção credito)

### `padrao_tr`

Padrão com TR: 6% a.a. até 29/06/2009; poupança com TR (rendimento total) desde 30/06/2009

- início a 2009-06-29: fixo — art. 1º-F da Lei 9.494/97 (MP 2.180-35/2001) / CC 6% a.a.
- 2009-06-30 a pagamento: poupanca_total — rendimento total da poupança (TR + juros), como em cálculos de contadoria

### `ctn`

1% a.m. em todo o período (art. 161, §1º, CTN)

- início a pagamento: fixo — art. 161, §1º, do CTN 1% a.m.

### `fixo6`

6% a.a. em todo o período

- início a pagamento: fixo — taxa fixa 6% a.a.

### `fixo12`

12% a.a. em todo o período

- início a pagamento: fixo — taxa fixa 12% a.a.

### `nenhum`

Sem juros moratórios

- início a pagamento: nenhum

## Opções padrão (`opcoes`)

```json
{
  "selic_modo": "simples",
  "selic_sem_mora": "selic",
  "juros_anteriores": "congelados",
  "teto_selic": true,
  "limite_modulacao_tr": "2015-03-25",
  "prazo_rpv": "dias",
  "ec136_anteriores": "ec136",
  "juros_honorarios": "nao",
  "travar_juros_selic": true
}
```

## Datas-marco

```json
{
  "lei11960": "2009-06-30",
  "mp567": "2012-05-04",
  "ec113": "2021-12-09",
  "ec136pre": "2025-09-10",
  "ec136pos": "2025-08-01",
  "selicSimples": "2024-06-19"
}
```

## Contribuições (alíquotas por período)

```json
{
 "spprev": {
  "nome": "Previdência (IPESP / SPPREV)",
  "periodos": [
   {
    "de": null,
    "ate": "2003-09-20",
    "aliquota": 6,
    "fundamento": "IPESP — contribuição para pensão (confirmar no holerite da época)"
   },
   {
    "de": "2003-09-21",
    "ate": "2020-06-04",
    "aliquota": 11,
    "fundamento": "IPESP 6% + LC 943/2003 (5%, efeitos após 90 dias da publicação); SPPREV 11% (LC 1.012/2007)"
   },
   {
    "de": "2020-06-05",
    "ate": null,
    "aliquota": 11,
    "fundamento": "LC 1.354/2020: alíquotas progressivas de 11% a 16% conforme a remuneração; ajuste a alíquota efetiva do servidor"
   }
  ]
 },
 "iamspe": {
  "nome": "Assistência à saúde — IAMSPE",
  "periodos": [
   {
    "de": null,
    "ate": "2020-10-15",
    "aliquota": 2,
    "fundamento": "Decreto-Lei 257/1970, art. 20"
   },
   {
    "de": "2020-10-16",
    "ate": null,
    "aliquota": 2,
    "fundamento": "Lei 17.293/2020: 2% (menos de 59 anos) ou 3% (59 anos ou mais), mais 0,5% ou 1% por beneficiário"
   }
  ]
 },
 "cbpm": {
  "nome": "Assistência à saúde — CBPM (militares)",
  "periodos": [
   {
    "de": null,
    "ate": "1983-02-27",
    "aliquota": 3,
    "fundamento": "Lei 452/1974, art. 31 (redação original)"
   },
   {
    "de": "1983-02-28",
    "ate": null,
    "aliquota": 2,
    "fundamento": "Lei 452/1974, art. 31 (LC 316/1983 e LC 1.013/2007)"
   }
  ]
 }
}
```

## Teto de RPV/OPV (Estado de São Paulo)

| Desde | UFESPs | Lei |
|---|---:|---|
| 2003-04-15 | 1135.2885 | Lei estadual 11.377/2003 |
| 2019-11-07 | 440.214851 | Lei estadual 17.205/2019 |

A lei é a vigente no trânsito em julgado da fase de conhecimento (Tema 792/STF); a UFESP é a do ano da data-base. Na renúncia, a tese da APJ usa lei e UFESP da data da renúncia.
