// Memória de cálculo em texto (Markdown) a partir do resultado do motor.

import { mesBR, dataBR } from './datas.mjs';
import { resumirMemoria } from './nucleo.mjs';

const moeda = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v, d = 4) => (v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const neg = (v) => moeda(-Math.abs(v));

export function segmentoTexto(s) { return `${dataBR(s.de)} a ${dataBR(s.ate)}: ${s.descricao}`; }

function tabelaMemoria(grupos) {
  const out = ['| Período | Regime | Fator de correção | Juros (%) | Dias de juros | Selic acum. (%) |', '|---|---|---:|---:|---:|---:|'];
  for (const g of grupos) {
    if (g.tipo === 'periodo') {
      const sel = g.selic_modo === 'simples' ? g.selic_pct : (g.fator_selic - 1) * 100;
      out.push(`| ${mesBR(g.de)}${g.ate !== g.de ? ` a ${mesBR(g.ate)}` : ''} | ${g.rotulo}${g.divisor ? ` (÷ ${g.divisor.toLocaleString('pt-BR')}, conversão de moeda)` : ''} | ` +
        `${num(g.fator_correcao, 6)} | ${num(g.juros_pct)} | ${g.juros_dias} | ${num(sel)} |`);
    } else if (g.tipo === 'teto') {
      out.push(`| ${mesBR(g.de)} a ${mesBR(g.ate)} | **Teto Selic (EC 136):** índice + juros = ${moeda(g.total_indice_juros)}; Selic = ${moeda(g.total_selic)}; aplicado: **${g.aplicado}** | | | | |`);
    } else if (g.tipo === 'pagamento') {
      out.push(`| ${dataBR(g.data)} | **${g.descricao}** de ${moeda(g.valor)} (saldo anterior ${moeda(g.saldo_antes)}; ${g.forma === 'rubrica' ? `por rubrica: ${g.rubricas.map((x) => `${x.rubrica} ${moeda(x.valor)}`).join('; ')}` : 'abatido proporcionalmente'}) | | | | |`);
    } else if (g.tipo === 'renuncia') {
      out.push(`| ${dataBR(g.data)} | **${g.descricao}**: crédito de ${moeda(g.saldo_antes)} reduzido ao teto; renunciados ${moeda(g.valor)} | | | | |`);
    }
  }
  return out.join('\n');
}

function cabecalho(r, L) {
  L.push(`- Tabela: ${r.tabela_nome} (${r.tabela_resumo})`);
  if (r.usa_juros) {
    L.push(`- Juros moratórios: ${r.juros_modelo_nome}`);
    for (const s of r.juros_efetivos) L.push(`  - ${segmentoTexto(s)}`);
  }
}

const ROT_ID = [['processo', 'Processo'], ['exequente', 'Exequente'], ['executado', 'Executada'], ['vara', 'Vara'], ['tipo', 'Tipo'], ['pasta', 'Pasta Attus'],
  ['procurador', 'Procurador(a)'], ['citacao', 'Citação'], ['sentenca', 'Sentença'], ['acordao', 'Acórdão'], ['conta_exequente', 'Conta do exequente'], ['observacoes', 'Observações']];
const pct4 = (v) => (v == null ? '—' : `${num(v, 4)}%`);
const dif = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${moeda(v)}`);

export function relatorioMarkdown(r, { detalhado = true } = {}) {
  const L = [];
  const t = r.totais;
  const id = r.identificacao || {};
  const idL = ROT_ID.filter(([k]) => id[k]).map(([k, rot]) => `- ${rot}: ${id[k]}`);
  const fim = () => {
    if (r.codigo) L.push('', `Código de verificação: ${r.codigo.codigo}`);
    return L.join('\n');
  };
  if (r.fase === 'comparacao') {
    L.push('# Comparação com o cálculo do exequente', '', ...idL);
    const g = r.geral;
    L.push(`- Calculadora: ${moeda(g.nosso)}; exequente: ${g.exequente != null ? moeda(g.exequente) : '—'}; diferença (excesso): ${dif(g.excesso)}${g.excesso_pct != null ? ` (${num(g.excesso_pct, 2)}%)` : ''}`, '',
      '| Credor | Calculadora | Exequente | Diferença | Juros % (calc.) | Juros % (exeq.) |', '|---|---:|---:|---:|---:|---:|');
    for (const l of r.linhas) L.push(`| ${l.nome} | ${moeda(l.nosso.total)} | ${l.exequente.total != null ? moeda(l.exequente.total) : '—'} | ${dif(l.diferenca.total)} | ${pct4(l.nosso.juros_pct)} | ${pct4(l.exequente.juros_pct)} |`);
    L.push('', '| Rubrica | Calculadora | Exequente | Diferença |', '|---|---:|---:|---:|');
    for (const [k, rot] of [['principal', 'Principal corrigido'], ['juros', 'Juros'], ['retencoes', 'Retenções'], ['total', 'Total bruto'], ['liquido', 'Líquido']]) {
      const x = r.totais[k]; L.push(`| ${rot} | ${x.nosso != null ? moeda(x.nosso) : '—'} | ${x.exequente != null ? moeda(x.exequente) : '—'} | ${dif(x.diferenca)} |`);
    }
    for (const a of r.acessorios) L.push(`| ${a.rotulo} | ${moeda(a.nosso)} | ${a.exequente != null ? moeda(a.exequente) : '—'} | ${dif(a.diferenca)} |`);
    if (r.avisos?.length) L.push('', '## Observações', '', ...r.avisos.map((a) => `- ${a}`));
    return fim();
  }
  if (r.fase === 'pre' && r.multi) {
    L.push('# Memória de cálculo — pré-requisitorial (vários credores)', '', ...idL);
    cabecalho(r, L);
    L.push(`- Valores atualizados até ${r.atualizado_ate} (data do cálculo ${dataBR(r.data_calculo)})`, '', '| Credor | Principal corrigido | Juros | Juros % | Retenções | Total bruto | Líquido |', '|---|---:|---:|---:|---:|---:|---:|');
    for (const c of r.resumo_credores) L.push(`| ${c.nome} | ${moeda(c.principal)} | ${moeda(c.juros)} | ${pct4(c.juros_pct)} | ${neg(c.descontos)} | ${moeda(c.condenacao)} | ${moeda(c.liquido)} |`);
    L.push(`| **Total** | **${moeda(t.principal)}** | **${moeda(t.juros)}** | | ${neg(t.descontos)} | **${moeda(t.condenacao)}** | **${moeda(t.liquido_credor)}** |`, '',
      `- Custas ${moeda(t.custas)}; despesas ${moeda(t.despesas)}; honorários ${moeda(t.honorarios)}; **total geral ${moeda(t.geral)}**`);
    if (r.avisos?.length) L.push('', '## Observações', '', ...r.avisos.map((a) => `- ${a}`));
    return fim();
  }
  if (r.fase === 'pos' && r.multi) {
    L.push(`# Memória de cálculo — pós-requisitorial (${r.requisitorio === 'rpv' ? 'RPV' : 'precatório'}, vários credores)`, '', ...idL);
    cabecalho(r, L);
    L.push('', '| Credor | Requisitado | % | Total atualizado | Total pago | % atualizado |', '|---|---:|---:|---:|---:|---:|');
    for (const c of r.credores) L.push(`| ${c.nome} | ${moeda(c.resultado.valores_originais.requisitado)} | ${num(c.percentual, 4)}% | ${moeda(c.resultado.totais.total_atualizado)} | ${moeda(c.resultado.totais.total_pago)} | ${num(c.percentual_atualizado, 4)}% |`);
    L.push(`| **Total** | ${moeda(r.valores_originais.requisitado)} | 100% | **${moeda(t.total_atualizado)}** | **${moeda(t.total_pago)}** | 100% |`);
    for (const a of r.alertas || []) L.push('', `**ATENÇÃO:** ${a}`);
    if (r.avisos?.length) L.push('', '## Observações', '', ...r.avisos.map((a) => `- ${a}`));
    return fim();
  }
  if (idL.length) L.push(...idL, '');
  if (r.fase === 'pre') {
    L.push('# Memória de cálculo — pré-requisitorial', '');
    cabecalho(r, L);
    if (r.usa_selic && !r.tributaria) L.push(`- Selic: ${r.selic_base === 'principal' ? `só sobre o principal (juros anteriores ${r.juros_anteriores_texto ?? 'congelados'})` : 'sobre a totalidade'}; acumulação ${r.selic_modo}`);
    if (r.acessorios_tabela) L.push(`- Custas e despesas corrigidas pela ${r.acessorios_tabela}`);
    else { if (r.custas_tabela) L.push(`- Custas corrigidas pela ${r.custas_tabela}`); if (r.despesas_tabela) L.push(`- Despesas corrigidas pela ${r.despesas_tabela}`); }
    L.push(`- Termo inicial dos juros moratórios: ${dataBR(r.termo_inicial_juros)}`);
    L.push(`- Valores atualizados até ${r.atualizado_ate} (data do cálculo ${dataBR(r.data_calculo)})`);
    L.push('', '## Verbas', '', '| Verba | Tipo | Período / vencimento | Valor original | Valor corrigido | Juros adicionados | Total |', '|---|---|---|---:|---:|---:|---:|');
    for (const g of r.grupos.filter((x) => x.valor_original !== 0)) {
      const d = g.classe === 'deducao';
      const per = g.mensal ? `${mesBR(g.de)} a ${mesBR(g.ate)} (${g.meses} × ${g.valor_mensal != null ? moeda(g.valor_mensal) : 'valores variáveis'})` : dataBR(r.itens.find((x) => x.grupo === g.indice).data);
      L.push(`| ${g.descricao}${g.fls ? ` (fls. ${g.fls})` : ''} | ${g.tipo_nome} | ${per} | ${d ? neg(g.valor_original) : moeda(g.valor_original)} | ${d ? neg(g.principal) : moeda(g.principal + g.juros_corrigidos)} | ` +
        `${moeda(g.juros_adicionados)} | ${d ? neg(g.total) : moeda(g.total)} |`);
    }
    for (const c of r.contribuicoes) {
      L.push('', `## ${c.nome} (calculada sobre ${c.base === 'principal_juros' ? 'principal + juros' : 'o principal, sem juros'})`, '', '| Verba | Competência | Base | Alíquota | Original | Atualizada |', '|---|---|---:|---:|---:|---:|');
      for (const x of c.linhas) L.push(`| ${x.verba} | ${dataBR(x.data)} | ${moeda(x.base)} | ${num(x.aliquota, 2)}% | ${neg(x.valor_original)} | ${neg(x.total)} |`);
      L.push(`| **Total** | | | | ${neg(c.valor_original)} | **${neg(c.total)}** |`);
    }
    for (const [titulo, lista] of [['Custas', r.custas], ['Despesas', r.despesas]]) {
      if (!lista.length) continue;
      L.push('', `## ${titulo}`, '', '| Item | Fls. | Data | Valor original | Total |', '|---|---|---|---:|---:|');
      for (const c of lista) L.push(`| ${c.descricao} | ${c.fls ?? ''} | ${dataBR(c.data)} | ${moeda(c.valor_original)} | ${moeda(c.total)} |`);
    }
    for (const h of r.honorarios) {
      L.push('', `## ${h.descricao}`, '', `${h.criterio}: **${moeda(h.total)}**${h.base !== undefined ? ` (base ${moeda(h.base)})` : ''}`);
      if (h.proveito) L.push(`- Proveito econômico: autor ${moeda(h.proveito.autor.valor)} (${dataBR(h.proveito.autor.data)}) e réu ${moeda(h.proveito.reu.valor)} (${dataBR(h.proveito.reu.data)}); em ${dataBR(h.proveito.data_base_comum)}: ${moeda(h.proveito.autor.equalizado)} − ${moeda(h.proveito.reu.equalizado)} = ${moeda(h.proveito.diferenca)}; atualizado: ${moeda(h.proveito.base_atualizada)}`);
      if (h.detalhe_faixas) for (const f of h.detalhe_faixas.faixas) L.push(`- Faixa ${f.inciso}: ${moeda(f.valor_na_faixa)} × ${num(f.percentual, 2)}% = ${moeda(f.honorarios)}`);
    }
    L.push('', '## Resumo', '', '| Rubrica | Valor |', '|---|---:|',
      `| Principal corrigido | ${moeda(t.principal)} |`, `| Juros moratórios já apurados (corrigidos) | ${moeda(t.juros_corrigidos)} |`,
      `| Juros adicionados | ${moeda(t.juros_adicionados)} |`, `| **Condenação (bruto)** | **${moeda(t.condenacao)}** |`,
      `| Descontos informados | ${neg(t.descontos_informados)} |`, `| Contribuições calculadas | ${neg(t.contribuicoes)} |`,
      `| **Líquido ao credor** | **${moeda(t.liquido_credor)}** |`, `| Custas | ${moeda(t.custas)} |`, `| Despesas | ${moeda(t.despesas)} |`,
      `| Honorários | ${moeda(t.honorarios)} |`, `| **Total geral (condenação + acessórios)** | **${moeda(t.geral)}** |`);
    if (detalhado) {
      L.push('', '## Memória por item', '');
      for (const it of [...r.itens.filter((x) => x.valor_original !== 0), ...r.contribuicoes.flatMap((c) => c.linhas), ...r.custas, ...r.despesas, ...r.honorarios.filter((h) => h.memoria)]) L.push(`### ${it.descricao} (${dataBR(it.data)})`, '', tabelaMemoria(it.memoria), '');
    }
  } else if (r.fase === 'simulacao' || r.fase === 'complementacao') {
    L.push(r.fase === 'simulacao' ? '# Simulação — comparação de cenários (pré-requisitorial)' : '# Complementação — cálculo pago x cálculo devido (pós-requisitorial)', '');
    const nomes = r.cenarios.map((c) => c.nome);
    const cab = (p) => [`| ${p} | ${nomes.join(' | ')} |`, `|---|${nomes.map(() => '---:').join('|')}|`];
    L.push('## Critérios', '', ...cab('Critério').map((x) => x.replace(/---:/g, '---')));
    for (const c of r.comparacao.criterios) L.push(`| ${c.diferente ? `**${c.rotulo}**` : c.rotulo} | ${c.valores.join(' | ')} |`);
    L.push('', '## Valores', '', ...cab('Rubrica'));
    const cel = (l) => l.valores.map((v, i) => (i ? `${moeda(v)} (${l.diferencas[i] >= 0 ? '+' : ''}${moeda(l.diferencas[i])})` : moeda(v))).join(' | ');
    for (const l of r.comparacao.totais) L.push(`| ${l.destaque ? `**${l.rotulo}**` : l.rotulo} | ${cel(l)} |`);
    if (r.fase === 'simulacao' && r.comparacao.verbas.length > 1) { L.push('', '## Por verba', '', ...cab('Verba')); for (const l of r.comparacao.verbas) L.push(`| ${l.rotulo} (${l.periodo}) | ${cel(l)} |`); }
    if (r.fase === 'complementacao') {
      L.push('', '## Conta por rubrica', '', ...cab('Rubrica')); for (const l of r.comparacao.rubricas) L.push(`| ${l.rotulo} | ${cel(l)} |`);
      const s = r.saldo;
      L.push('', '## Saldo', '', `**Saldo ${s.situacao}: ${moeda(Math.abs(s.total_atualizado))}** (principal ${moeda(s.principal)}; juros ${moeda(s.juros)}) em ${dataBR(r.data_calculo)}`, '',
        `| Rubrica | ${nomes[0]} | ${nomes[1]} | Saldo |`, '|---|---:|---:|---:|');
      for (const l of s.quadro) L.push(`| ${l.op ? `(${l.op}) ` : ''}${l.op === '=' ? `**${l.rotulo}**` : l.rotulo} | ${moeda(l.pago)} | ${moeda(l.devido)} | ${moeda(l.saldo)} |`);
      if (r.saldo_atualizado) {
        const a = r.saldo_atualizado;
        L.push('', `### Saldo atualizado até ${dataBR(a.ate)} (${a.tabela_nome}; juros: ${a.juros_modelo_nome})`, '',
          `- Principal corrigido: ${moeda(a.principal)}`, `- Juros anteriores (corrigidos): ${moeda(a.juros_anteriores)}`, `- Juros do novo período: ${moeda(a.juros_novos)}`,
          `- Líquido ao credor: ${moeda(a.total_pago)}`, `- **Total (desembolso do Estado): ${moeda(a.total_atualizado)} — ${a.situacao}**`);
      }
    }
  } else if (r.fase === 'estorno') {
    L.push('# Estorno de IRPF e contribuições', '');
    cabecalho(r, L);
    L.push(`- Valores atualizados até ${r.atualizado_ate} (data ${dataBR(r.data_calculo)})`, '', '| Valor | Data-base | Original | Atualizado |', '|---|---|---:|---:|');
    for (const x of r.itens) {
      if (x.tipo === 'irpf') L.push(`| ${x.descricao}: retido ${moeda(x.imposto_recolhido)} (RRA ${x.rra_original}) − devido ${moeda(x.imposto_devido)} (RRA ${x.rra_correto}); base ${moeda(x.base)} | ${dataBR(x.data)} | ${moeda(x.diferenca)} | ${moeda(x.total)} |`);
      else L.push(`| ${x.descricao} | ${dataBR(x.data)} | ${moeda(x.diferenca)} | ${moeda(x.total)} |`);
    }
    L.push(`| **Total a restituir** | | ${moeda(r.totais.original)} | **${moeda(r.totais.total)}** |`);
    if (detalhado) for (const it of r.itens) L.push('', `### ${it.descricao}`, '', tabelaMemoria(it.memoria));
  } else {
    L.push(`# Memória de cálculo — pós-requisitorial (${r.requisitorio === 'rpv' ? 'RPV' : 'precatório'})`, '');
    cabecalho(r, L);
    L.push(`- Natureza: ${r.natureza === 'tributaria' ? 'tributária' : 'não tributária'}; Selic com acumulação ${r.selic_modo}`);
    L.push(`- Data-base da conta: ${dataBR(r.data_base)}; apresentação: ${dataBR(r.apresentacao)}`);
    L.push(`- ${r.periodo_suspensao.descricao}`);
    L.push(`- Valores atualizados até ${r.atualizado_ate} (data do cálculo ${dataBR(r.data_calculo)})`);
    if (r.transito_julgado) L.push(`- Trânsito em julgado da fase de conhecimento: ${dataBR(r.transito_julgado)}`);
    if (r.teto_rpv?.teto) L.push(`- Teto de RPV (${r.teto_rpv.lei}, pelo ${r.teto_rpv.base_lei}): ${num(r.teto_rpv.ufesps, 6)} UFESPs × UFESP de ${r.teto_rpv.ano} (${moeda(r.teto_rpv.ufesp)}) = ${moeda(r.teto_rpv.teto)}`);
    if (r.renuncia) {
      const R = r.renuncia, a = R.opcoes.apj, b = R.opcoes.tema792;
      L.push('', '## Renúncia ao excedente', '', `Renúncia em ${dataBR(R.data)}; critério aplicado: **${R.criterio === 'apj' ? 'tese da APJ' : 'Tema 792/STF'}**. Crédito na data da renúncia: ${moeda(R.valor_antes)}.`, '',
        '| Critério | Lei | UFESP | Teto | Crédito após a renúncia | Renunciado |', '|---|---|---|---:|---:|---:|',
        ...[['Tese da APJ (lei e UFESP da data da renúncia)', a], ['Tema 792 (lei do trânsito, UFESP da data-base)', b]].filter(([, x]) => x)
          .map(([rot, x]) => `| ${rot} | ${x.lei} | ${x.ano} (${moeda(x.ufesp)}) | ${moeda(x.teto)} | ${moeda(x.valor_depois)} | ${moeda(x.renunciado)} |`));
    }
    if (r.pagamentos?.length) {
      L.push('', '## Pagamentos abatidos', '', '| Data | Descrição | Forma | Saldo antes | Pago | Saldo depois |', '|---|---|---|---:|---:|---:|');
      for (const p of r.pagamentos) L.push(`| ${dataBR(p.data)} | ${p.descricao}${p.rubricas ? ` (${p.rubricas.map((x) => `${x.rubrica}: ${moeda(x.valor)}`).join('; ')})` : ''} | ${p.forma === 'rubrica' ? 'por rubrica' : 'proporcional'} | ${moeda(p.saldo_antes)} | ${moeda(p.valor)} | ${moeda(p.saldo_depois)} |`);
    }
    L.push('', '## Conta requisitada', '', '| Rubrica | Valor requisitado | Valor corrigido | Juros adicionados | Total atualizado |', '|---|---:|---:|---:|---:|');
    for (const x of r.creditos) L.push(`| ${x.descricao} | ${moeda(x.valor_original)} | ${moeda(x.principal + x.juros_corrigidos)} | ${moeda(x.juros_adicionados)} | ${moeda(x.total)} |`);
    L.push(`| **Total requisitado** | | | ${moeda(t.juros_adicionados)} | **${moeda(t.requisitado)}** |`);
    if (r.deducoes.length || r.irrf) {
      L.push('', '**Deduções legais**', '');
      for (const x of r.deducoes) L.push(`- ${x.descricao}: ${neg(x.total)}`);
      if (r.irrf) L.push(`- IRRF (RRA, ${r.irrf.meses} mês(es); base ${moeda(r.irrf.base)}; alíquota ${num(r.irrf.aliquota, 1)}%): ${neg(r.irrf.imposto)}`);
    }
    if (r.patronais.length) { L.push('', '**Contribuições patronais**', ''); for (const x of r.patronais) L.push(`- ${x.descricao}: ${moeda(x.total)}`); }
    L.push('', '| Total | Valor |', '|---|---:|', `| **Total atualizado** (desembolso do Estado) | **${moeda(t.total_atualizado)}** |`,
      `| **Total pago** (líquido ao credor) | **${moeda(t.total_pago)}** |`);
    if (detalhado) L.push('', '## Memória', '', tabelaMemoria(r.memoria));
    if (detalhado) for (const x of [...r.deducoes, ...r.patronais].filter((d) => d.detalhe && d.valor_original)) L.push('', `### ${x.descricao} (só correção)`, '', tabelaMemoria(resumirMemoria(x.detalhe)));
  }
  for (const a of r.alertas || []) L.push('', `**ATENÇÃO:** ${a}`);
  if (r.avisos?.length) L.push('', '## Observações', '', ...r.avisos.map((a) => `- ${a}`));
  if (r.codigo) L.push('', `Código de verificação: ${r.codigo.codigo}`);
  L.push('', `_Calculadora de Débitos da Fazenda Pública · CEFAP · motor v${r.versao}. Índices: TJSP e Banco Central (base de ${r.indices_gerados_em?.slice(0, 10) ?? '—'}). Cálculo estimativo, sujeito a conferência._`);
  return L.join('\n');
}
