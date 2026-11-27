---
name: calculadora-fazenda-sp
description: Calcula e confere débitos judiciais da Fazenda Pública (pré-requisitorial, comparação com a conta do exequente, simulação, pós-requisitorial de precatório e RPV, complementação, estorno de IRPF) e gera memória, demonstrativos e informativo de pagamento. Use quando o pedido envolver atualização de conta, juros moratórios, Selic/EC 113/EC 136, requisitórios, teto de RPV, renúncia ou conferência de demonstrativo.
---

# Calculadora de Débitos da Fazenda Pública (CEFAP)

O motor em `scripts/` faz todo o cálculo. Seu papel: entender o caso, montar o JSON de entrada, rodar o motor e
explicar o resultado. Não refaça contas por conta própria.

## Fluxo

1. Identifique o tipo (`fase`): `pre`, `comparacao`, `simulacao`, `pos`, `complementacao` ou `estorno`
   (ver `references/MANUAL-TECNICO.md` §3; um exemplo de cada em `assets/exemplos/`).
2. Reúna os dados. Se o usuário anexar uma conta ou demonstrativo em PDF, extraia dele. Pergunte só o que faltar e for
   decisivo; no resto, use os padrões de `references/HISTORICO-DECISOES.md` e diga quais usou.
3. Escreva o JSON (datas `AAAA-MM-DD`, meses `AAAA-MM`, valores com ponto decimal) e rode:
   `node scripts/cli.mjs entrada.json --md memoria.md` (e, se pedido, `--pdf demonstrativo.pdf [--simples]` ou
   `--informativo informativo.pdf [--com-atualizacoes]`; PDFs exigem `npm install` em `scripts/`).
4. Leia o resultado: totais, `alertas` (vermelho: ex. teto de RPV ultrapassado), `avisos`, código de verificação.
5. Responda com os números principais, os critérios aplicados (tabela, juros, Selic, teto) e os arquivos gerados.

## Padrões (salvo indicação do usuário ou do título)

- Selic simples; no pré, só sobre o principal, com os juros anteriores congelados; retenções sobre principal + juros.
- Custas, despesas e honorários: mesmo índice do cálculo, salvo `acessorios.custas|despesas` ou `correcao` no honorário.
- Pós: EC 136 desde 08/2025 com IPCA-E + 2% a.a., teto pela Selic; prazo da RPV de 60 dias; honorários e despesas sem juros.
- Teto de RPV pela lei do trânsito em julgado (até 06/11/2019: 1.135,2885 UFESPs; depois: 440,214851), UFESP do ano da data-base.
- Renúncia: tese da APJ (lei e UFESP da data da renúncia); mostrar também o Tema 792.
- Pagamentos parciais por rubrica.
- Índices diferentes dos da tabela (ex.: Selic até o cálculo, coluna do TJSP fixada no título): use `correcao`
  (períodos com índice; ver `references/MANUAL-TECNICO.md` §2). Selic como correção trava os juros no mesmo período
  (`opcoes.travar_juros_selic: false` retira a trava).

## Cuidados

- Se a data do cálculo passar do último mês de `scripts/dados/indices.json`, avise; com rede, atualize com
  `node scripts/dados/atualizar-indices.mjs`.
- O resultado é cálculo de apoio, sujeito a conferência; o informativo não substitui o demonstrativo oficial.
- Tabelas, modelos de juros e opções: `references/REFERENCIA-TABELAS.md`.
