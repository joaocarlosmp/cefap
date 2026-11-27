// Carrega a base de índices (BCB) e as tabelas oficiais do TJSP num único objeto para o motor.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { aplicarAjustesPGE } from './ajustes-pge.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

export function carregarDados() {
  const idx = JSON.parse(readFileSync(path.join(AQUI, 'indices.json'), 'utf8'));
  const tjsp = JSON.parse(readFileSync(path.join(AQUI, 'tjsp.json'), 'utf8'));
  idx.tjsp = tjsp.tabelas;
  idx.ufesp = tjsp.ufesp;
  idx.selic_acumulada_tjsp = tjsp.selic_acumulada;
  let pge = null;
  try { pge = JSON.parse(readFileSync(path.join(AQUI, 'pge.json'), 'utf8')); } catch { /* sem ajustes */ }
  return aplicarAjustesPGE(idx, pge);
}
