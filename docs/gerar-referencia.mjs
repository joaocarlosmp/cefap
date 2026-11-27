// Gera docs/REFERENCIA-TABELAS.md a partir do próprio motor (tabelas, modelos de juros, opções, contribuições, tetos).
import { writeFileSync } from 'node:fs';
import { TABELAS, MODELOS_JUROS, OPCOES_PADRAO, MARCOS, INDICES_CORRECAO, indicesDaTabela } from '../motor/regras-sp.mjs';
import { CONTRIBUICOES } from '../motor/tributos.mjs';
import { TETO_RPV } from '../motor/extras.mjs';
import { VERSAO } from '../motor/calculo.mjs';
const L = [`# Referência gerada do motor (v${VERSAO})`, '', 'Gerado por `node docs/gerar-referencia.mjs`. Não editar à mão.', ''];
for (const fase of ['pre', 'pos']) {
  L.push(`## Tabelas ${fase === 'pre' ? 'pré-requisitoriais' : 'pós-requisitoriais'}`, '');
  for (const [id, t] of Object.entries(TABELAS).filter(([, t]) => (Array.isArray(t.fase) ? t.fase.includes(fase) : t.fase === fase))) {
    L.push(`### \`${id}\` — ${t.nome}`, '', t.resumo ? `${t.resumo}.` : '', '');
    for (const p of t.periodos ?? []) L.push(`- ${p}`);
    const ind = indicesDaTabela(t);
    if (ind) L.push('', `Índices por período (\`correcao\`): ${ind.map((p) => `${p.de ?? 'início'} a ${p.ate ?? 'em diante'}: \`${p.indice}\``).join('; ')}`);
    L.push('', `Juros padrão: \`${t.jurosPadrao ?? '—'}\`${t.selic ? ` · Selic de ${[].concat(t.selic)[0].de ?? '?'} a ${[].concat(t.selic)[0].ate ?? 'pagamento'}` : ''}${t.ec136 ? ` · EC 136 desde o índice de ${t.ec136.deMes}` : ''}`, '');
  }
}
L.push('## Índices para a correção por período (`correcao`)', '', '| Id | Índice |', '|---|---|', ...Object.entries(INDICES_CORRECAO).map(([k, v]) => `| \`${k}\` | ${v} |`), '');
L.push('## Modelos de juros', '');
for (const [id, m] of Object.entries(MODELOS_JUROS)) {
  L.push(`### \`${id}\``, '', m.nome ?? '', '');
  try { const per = typeof m.base === 'function' ? m.base() : m.periodos; if (Array.isArray(per)) for (const p of per) L.push(`- ${p.de ?? 'início'} a ${p.ate ?? 'pagamento'}: ${p.tipo}${p.fundamento ? ` — ${p.fundamento}` : ''}${p.taxa != null ? ` ${p.taxa}% ${p.unidade === 'aa' ? 'a.a.' : 'a.m.'}` : ''}${p.convencao ? ` (convenção ${p.convencao})` : ''}`); } catch (e) { /* modelo dependente da tabela */ }
  L.push('');
}
L.push('## Opções padrão (`opcoes`)', '', '```json', JSON.stringify(OPCOES_PADRAO, null, 2), '```', '', '## Datas-marco', '', '```json', JSON.stringify(MARCOS, null, 2), '```', '');
L.push('## Contribuições (alíquotas por período)', '', '```json', JSON.stringify(CONTRIBUICOES, null, 1), '```', '');
L.push('## Teto de RPV/OPV (Estado de São Paulo)', '', '| Desde | UFESPs | Lei |', '|---|---:|---|', ...TETO_RPV.map((t) => `| ${t.de} | ${t.ufesps} | ${t.lei} |`), '',
  'A lei é a vigente no trânsito em julgado da fase de conhecimento (Tema 792/STF); a UFESP é a do ano da data-base. Na renúncia, a tese da APJ usa lei e UFESP da data da renúncia.', '');
writeFileSync(new URL('./REFERENCIA-TABELAS.md', import.meta.url), L.join('\n'));
console.log('ok', L.length);
