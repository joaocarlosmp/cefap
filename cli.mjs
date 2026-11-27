#!/usr/bin/env node
// Uso: node cli.mjs entrada.json [--json saida.json] [--md saida.md] [--pdf saida.pdf [--simples]] [--informativo saida.pdf [--com-atualizacoes]] [--resumido]
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { calcular } from './motor/calculo.mjs';
import { relatorioMarkdown } from './motor/relatorio.mjs';
import { carregarDados } from './dados/carregar.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arquivo = args.find((a) => !a.startsWith('--') && !['--json', '--md', '--pdf', '--informativo'].includes(args[args.indexOf(a) - 1]));
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

if (!arquivo) {
  console.error('Uso: node cli.mjs entrada.json [--json saida.json] [--md saida.md] [--pdf saida.pdf [--simples]] [--informativo saida.pdf [--com-atualizacoes]] [--resumido]');
  process.exit(2);
}

try {
  const entrada = JSON.parse(await readFile(arquivo, 'utf8'));
  const indices = carregarDados();
  const r = calcular(entrada, indices);
  const md = relatorioMarkdown(r, { detalhado: !args.includes('--resumido') });
  if (opt('--json')) await writeFile(opt('--json'), JSON.stringify(r, null, 2));
  if (opt('--md')) await writeFile(opt('--md'), md);
  if (opt('--pdf')) {
    const { jsPDF } = await import('jspdf');
    const { applyPlugin } = await import('jspdf-autotable');
    applyPlugin(jsPDF);
    const { gerarPdf } = await import('./motor/pdf.mjs');
    const { textoQR } = await import('./motor/extras.mjs');
    const qrcode = (await import('qrcode-generator')).default;
    await writeFile(opt('--pdf'), Buffer.from(gerarPdf(r, jsPDF, { detalhado: !args.includes('--simples'), qrcode, qrTexto: textoQR(r) })));
    console.error(`PDF gerado: ${opt('--pdf')}`);
  }
  if (opt('--informativo')) {
    const { jsPDF } = await import('jspdf');
    const { applyPlugin } = await import('jspdf-autotable');
    applyPlugin(jsPDF);
    const { gerarInformativo } = await import('./motor/pdf.mjs');
    const { informativoPos } = await import('./motor/informativo.mjs');
    const qrcode = (await import('qrcode-generator')).default;
    const inf = informativoPos(entrada, indices, { detalhado: args.includes('--com-atualizacoes') });
    inf.identificacao = entrada.identificacao ?? null;
    await writeFile(opt('--informativo'), Buffer.from(gerarInformativo(inf, jsPDF, { qrcode })));
    console.error(`Informativo gerado: ${opt('--informativo')}`);
  }
  if (!opt('--md') && !opt('--pdf') && !opt('--informativo')) console.log(md);
} catch (e) {
  console.error(`ERRO: ${e.message}`);
  process.exit(1);
}
