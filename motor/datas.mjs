// Utilitários de datas e meses. Meses são strings "AAAA-MM"; datas "AAAA-MM-DD".

export function mesDe(data) {
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(data)) throw new Error(`Data inválida: ${data} (use AAAA-MM-DD)`);
  return data.slice(0, 7);
}

export function somaMeses(mes, n) {
  let [a, m] = mes.split('-').map(Number);
  m += n;
  a += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12 + 12) % 12 + 1;
  return `${a}-${String(m).padStart(2, '0')}`;
}

// Lista de meses de `de` (inclusive) até `ate` (exclusive).
export function intervaloMeses(de, ate) {
  const r = [];
  for (let m = de; m < ate; m = somaMeses(m, 1)) r.push(m);
  return r;
}

export function somaMesesData(data, n) {
  const [a, m, d] = data.split('-').map(Number);
  const alvo = somaMeses(`${a}-${String(m).padStart(2, '0')}`, n);
  const [aa, mm] = alvo.split('-').map(Number);
  const ultimo = new Date(Date.UTC(aa, mm, 0)).getUTCDate();
  return `${alvo}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

export const maxData = (...ds) => ds.filter(Boolean).sort().at(-1);

export function mesBR(mes) {
  const [a, m] = mes.split('-');
  return `${m}/${a}`;
}

export function dataBR(data) {
  const [a, m, d] = data.split('-');
  return `${d}/${m}/${a}`;
}
