// Núcleo aritmético. Cada linha tem três componentes:
//   P = principal (corrigido),  J = juros já apurados na conta (só corrigidos),
//   A = juros adicionados pelo cálculo (juros simples sobre o principal corrigido).
// `l.juros` diz se a linha recebe juros adicionados; `l.memoria === false` a exclui das somas
// da memória (deduções e contribuições patronais no pós-requisitorial).
//
// Passos (já resolvidos, com taxas numéricas):
//   'indice' : P, J, A × (1 + correção); depois A += P × juros do mês
//   'selic'  : juros do mês (dias antes da trava) e Selic composta ou simples; sobre a totalidade
//              ou só sobre P (J e A então corrigidos pelo IPCA-E ou congelados)
//   'juros'  : só juros (dias do mês do cálculo, sem correção)
//   teto     : trecho EC 136 calculado em paralelo pela Selic; prevalece o menor total
//   divisor  : conversão de moeda após o passo

const COMP = ['P', 'J', 'A'];
const clone = (ls) => ls.map((l) => ({ ...l }));
const soma = (ls, k) => ls.reduce((s, l) => s + (l.memoria === false ? 0 : l[k]), 0);
const total = (ls) => ls.reduce((s, l) => s + (l.memoria === false ? 0 : l.P + l.J + l.A), 0);
const escala = (ls, f) => { if (ls) for (const l of ls) for (const k of COMP) l[k] *= f; };

function corrigir(ls, c) { for (const l of ls) for (const k of COMP) l[k] *= 1 + c; }
function jurar(ls, j, p) { if (j) for (const l of ls) if (l.juros && (!l.soEC136 || (p && p.ec136))) l.A += l.P * j; }

function aplicarSelic(ls, p, base) {
  ls.forEach((l, i) => {
    l.P = p.composta ? l.P * (1 + p.selic) : l.P + p.selic * base[i].P;
    for (const k of ['J', 'A']) {
      if (p.sobreJuros) l[k] = p.composta ? l[k] * (1 + p.selic) : l[k] + p.selic * base[i][k];
      else if (p.jurosAnteriores !== 'congelados') l[k] *= 1 + p.ipcae;
    }
  });
}

export function evoluir(linhas, passos, memoria) {
  let baseSelic = null;
  let ec = null;
  const comJuros = linhas.some((l) => l.juros);
  // memoria.porLinha = true: guarda também os saldos de cada linha (para a memória por rubrica)
  const registrar = (reg, ls) => {
    reg.P = soma(ls, 'P'); reg.J = soma(ls, 'J'); reg.A = soma(ls, 'A');
    if (memoria.porLinha) reg.L = ls.map((l) => [l.P, l.J, l.A]);
    memoria.push(reg);
  };

  const fecharTeto = () => {
    const tA = total(ec.A), tB = total(ec.B);
    const usaSelic = tB < tA;
    const esc = usaSelic ? ec.B : ec.A;
    linhas.forEach((l, i) => { for (const k of COMP) l[k] = esc[i][k]; });
    registrar({ tipo: 'teto', de: ec.ini, ate: ec.fim, total_indice_juros: tA, total_selic: tB, aplicado: usaSelic ? 'Selic' : 'índice + juros' }, linhas);
    ec = null;
  };

  for (const p of passos) {
    if (p.tipo === 'juros' && !comJuros) continue;
    if (!(p.tipo === 'indice' && p.teto) && ec) fecharTeto();
    if (p.tipo !== 'selic' || p.composta) baseSelic = null;
    // Memória: só mostra juros quando alguma linha os recebe
    const reg = { tipo: 'mes', mes: p.mes, rotulo: p.rotulo, juros_rotulo: comJuros ? p.jurosRotulo ?? null : null, juros_dias: comJuros ? p.jurosDias ?? 0 : 0,
      correcao: 0, juros: comJuros ? p.jurosTaxa ?? 0 : 0, selic: 0, parcial: p.tipo === 'juros' };

    if (p.tipo === 'indice' && p.teto) {
      if (!ec) ec = { A: clone(linhas), B: clone(linhas), baseB: null, ini: p.mes };
      ec.fim = p.mes;
      corrigir(ec.A, p.correcao); jurar(ec.A, p.jurosTaxa, p);
      if (p.suspenso) { ec.baseB = null; corrigir(ec.B, p.correcao); }
      else {
        if (!p.composta && !ec.baseB) ec.baseB = clone(ec.B);
        aplicarSelic(ec.B, { selic: p.selicTeto, composta: p.composta, sobreJuros: true }, ec.baseB);
      }
      Object.assign(reg, { correcao: p.correcao, selic: p.suspenso ? 0 : p.selicTeto, teto: true, total_selic: total(ec.B) });
      if (p.divisor) { escala(ec.A, 1 / p.divisor); escala(ec.B, 1 / p.divisor); escala(ec.baseB, 1 / p.divisor); }
      registrar(reg, ec.A);
      continue;
    }
    if (p.tipo === 'indice') {
      corrigir(linhas, p.correcao); jurar(linhas, p.jurosTaxa, p);
      reg.correcao = p.correcao;
    } else if (p.tipo === 'selic') {
      jurar(linhas, p.jurosTaxa, p);
      if (!p.composta && !baseSelic) baseSelic = clone(linhas);
      aplicarSelic(linhas, p, baseSelic);
      Object.assign(reg, { selic: p.selic, selic_modo: p.composta ? 'composta' : 'simples',
        correcao_juros: p.sobreJuros || p.jurosAnteriores === 'congelados' ? null : p.ipcae });
    } else if (p.tipo === 'juros') {
      jurar(linhas, p.jurosTaxa, p);
    } else {
      throw new Error(`Passo desconhecido: ${p.tipo}`);
    }
    if (p.divisor) { escala(linhas, 1 / p.divisor); escala(baseSelic, 1 / p.divisor); reg.divisor = p.divisor; }
    registrar(reg, linhas);
  }
  if (ec) fecharTeto();
}

// Agrupa meses consecutivos de mesmo regime para a memória resumida.
export function resumirMemoria(memoria) {
  const grupos = [];
  for (const r of memoria) {
    if (r.tipo !== 'mes') { grupos.push(r); continue; }
    const rot = r.juros_rotulo ? `${r.rotulo}; ${r.juros_rotulo}` : r.rotulo;
    const g = grupos.at(-1);
    const fs = r.selic_modo === 'simples' ? null : 1 + r.selic;
    if (g && g.tipo === 'periodo' && g.rotulo === rot && !r.divisor && !g.divisor && !r.parcial) {
      g.ate = r.mes; g.meses++;
      g.fator_correcao *= 1 + r.correcao; g.juros_pct += r.juros * 100; g.selic_pct += r.selic * 100; g.juros_dias += r.juros_dias;
      if (fs) g.fator_selic *= fs;
    } else {
      grupos.push({ tipo: 'periodo', de: r.mes, ate: r.mes, meses: r.parcial ? 0 : 1, rotulo: rot, parcial: r.parcial,
        fator_correcao: 1 + r.correcao, juros_pct: r.juros * 100, selic_pct: r.selic * 100, juros_dias: r.juros_dias,
        fator_selic: fs ?? 1, selic_modo: r.selic_modo ?? (r.teto ? 'composta' : null), teto: !!r.teto, divisor: r.divisor ?? null });
    }
  }
  return grupos;
}
