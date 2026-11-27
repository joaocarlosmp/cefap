# Roteiro para converter a calculadora em skill do Claude

## Estrutura sugerida da skill

```
calculadora-fazenda-sp/
  SKILL.md                    instruções (esboço em docs/skill-esboco/SKILL.md)
  scripts/
    package.json              (o deste pacote)
    cli.mjs
    motor/                    (todo)
    dados/                    indices.json, tjsp.json, pge.json, carregar.mjs, ajustes-pge.mjs, atualizar-indices.mjs
  references/
    MANUAL-TECNICO.md         entrada, convenções, resultado
    REFERENCIA-TABELAS.md     tabelas, modelos de juros, opções, alíquotas, tetos (gerado do motor)
    HISTORICO-DECISOES.md     padrões e preferências a preservar
  assets/
    exemplos/*.json           entradas de referência (uma por tipo de cálculo)
    calculadora.html          a página completa, para entregar ao usuário quando ele quiser a interface
```

Não é preciso levar `web/template.html`, `web/build.mjs`, `testes/` (pesados: ~3 MB de casos) nem os PDFs de exemplo,
a menos que a skill vá também manter ou testar o motor. `dados/fontes` e `extrair-tjsp.py` só servem para reextrair as
tabelas do TJSP.

## Pontos de atenção

1. **Dependências**: o cálculo e a memória (`--md`) rodam só com Node 18+, sem instalar nada. Os PDFs (demonstrativos e
   informativo) precisam de `npm install` dentro de `scripts/` (jspdf 2.5.1, jspdf-autotable 3.8.2, qrcode-generator 1.4.4).
   Se o ambiente da skill não tiver acesso ao npm, a skill pode entregar a memória em Markdown ou a página `calculadora.html`.
2. **Índices**: `dados/indices.json` vai até 09/2026. A skill deve avisar quando a data do cálculo passar do último mês da
   base e, se houver rede, rodar `node dados/atualizar-indices.mjs` (API do Banco Central).
3. **Entrada**: o trabalho do Claude é montar o JSON de entrada a partir do que o usuário informa (ou de um PDF de
   conta/demonstrativo), rodar o motor e explicar o resultado. As regras de cálculo ficam no motor; a skill não deve
   recalcular "de cabeça".
4. **Perguntas mínimas**: pré — verbas (valores e competências), termo inicial dos juros (citação), tabela/juros do título,
   retenções; pós — tipo (RPV/precatório), natureza, data-base e valores da conta requisitada, data de recebimento do ofício,
   data do cálculo/depósito, trânsito em julgado (teto), pagamentos, renúncia. Padrões do `HISTORICO-DECISOES.md` quando
   o usuário não disser.
5. **Saídas**: memória (`--md`), demonstrativo simples/detalhado (`--pdf [--simples]`), informativo
   (`--informativo [--com-atualizacoes]`), JSON (`--json`). Sempre mostrar `alertas` (vermelho) e `avisos`.
6. **Verificação**: cada resultado tem `codigo.codigo`; o mesmo JSON de entrada e a mesma versão do motor reproduzem o código.
7. **Testes**: ao mexer no motor, rodar `npm test` no pacote completo (51 testes, inclusive os 1.817 casos da PGE).
