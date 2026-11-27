// Gera web/calculadora.html: embute o motor (motor/*.mjs) e a base de índices no template.
// Uso: node web/build.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORDEM = ['datas', 'graca', 'regras-sp', 'honorarios', 'tributos', 'nucleo', 'calculo', 'extras', 'informativo', 'relatorio'];

let codigo = '';
for (const nome of ORDEM) {
  const src = await readFile(path.join(RAIZ, 'motor', `${nome}.mjs`), 'utf8');
  codigo += `// ---- ${nome}.mjs ----\n` + src
    .split('\n')
    .filter((l) => !/^import .* from '.*';$/.test(l) && !/^export \{.*\};$/.test(l))
    .map((l) => l.replace(/^export (function|const|async function|let)/, '$1'))
    .join('\n') + '\n';
}
// pdf.mjs vai em escopo próprio (tem nomes auxiliares que coincidem com os dos outros módulos)
const pdfSrc = (await readFile(path.join(RAIZ, 'motor', 'pdf.mjs'), 'utf8')).replace(/^export function/gm, 'function');
codigo += `const { gerarPdf, gerarInformativo } = (function () {\n${pdfSrc}\nreturn { gerarPdf, gerarInformativo };\n})();\n`;
const motor = `(function () {\n${codigo}\nwindow.Motor = { informativoPos, gerarInformativo, calcular, filtrarCredores, relatorioMarkdown, tabelasDaFase, periodoSuspensao, modeloJuros, modelosJuros, tabelaEfetiva, INDICES_CORRECAO, indicesDaTabela, gerarPdf, CONTRIBUICOES, VERSAO, irrfRRA, resumirMemoria, padraoHonorarios, tetoRPV, textoQR, codigoVerificacao, expandirVerbas, TETO_RPV };\n})();`;
const idx = JSON.parse(await readFile(path.join(RAIZ, 'dados/indices.json'), 'utf8'));
const tj = JSON.parse(await readFile(path.join(RAIZ, 'dados/tjsp.json'), 'utf8'));
idx.tjsp = Object.fromEntries(Object.entries(tj.tabelas).map(([k, v]) => [k, { inicio: v.inicio, fim: v.fim, var: v.var, conv: v.conv, fat: v.fatores_amostra }]));
idx.ufesp = { var: tj.ufesp.var, conv: tj.ufesp.conv, valores: tj.ufesp.valores };
const { aplicarAjustesPGE } = await import('../dados/ajustes-pge.mjs');
aplicarAjustesPGE(idx, JSON.parse(await readFile(path.join(RAIZ, 'dados/pge.json'), 'utf8')));
const indices = JSON.stringify(idx);

const tpl = await readFile(path.join(RAIZ, 'web/template.html'), 'utf8');
// Contato para "Relatar problema" (web/config.json); guardado invertido e em base64 para dificultar a coleta automática
const cfg = JSON.parse(await readFile(path.join(RAIZ, 'web', 'config.json'), 'utf8').catch(() => '{}'));
const contato = Buffer.from([...(cfg.contato_email || '')].reverse().join(''), 'utf8').toString('base64');
const html = tpl.replace('/*__DADOS__*/', () => indices).replace('/*__MOTOR__*/', () => motor).replace('/*__CONTATO__*/', () => JSON.stringify(contato));
await writeFile(path.join(RAIZ, 'web/calculadora.html'), html);
console.log(`web/calculadora.html: ${(html.length / 1024).toFixed(0)} KB`);
