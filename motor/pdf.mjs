// Demonstrativos em PDF, simples ou detalhado, para todos os tipos de cálculo.
// gerarPdf(resultado, jsPDF, { detalhado, geradoEm }) -> ArrayBuffer
//   pre / pos: demonstrativo do cálculo (detalhado: critérios e atualização mês a mês de cada rubrica,
//              inclusive contribuições e deduções, que seguem só a correção)
//   simulacao / complementacao: comparação de cenários (critérios, valores e diferenças; saldo)
//   estorno: IRPF retido a maior (RRA) e contribuições a restituir, atualizados

// Identidade Institucional SP: vermelho, preto e branco
const AZUL = [200, 16, 46];      // cor de destaque (vermelho); nome mantido por compatibilidade
const CABECALHO = [26, 26, 26];  // cabeçalho das tabelas
const CINZA = [86, 86, 86];
const FUNDO = [244, 244, 244];
const DEST = [251, 233, 236];
const AMARELO = [255, 246, 214];
const M = 14;

const moeda = (v) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const neg = (v) => moeda(-Math.abs(v ?? 0));
const sinal = (v) => (v > 0.004 ? '+' : '') + moeda(v);
const n = (v, d) => (v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const mesBR = (m) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const dataBR = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const periodoBR = (g) => (!g.de ? '' : g.de === g.ate ? mesBR(g.de) : `${mesBR(g.de)} a ${mesBR(g.ate)}`);
const limpar = (s) => String(s ?? '').replace(/−/g, '-').replace(/≤/g, 'até').replace(/≥/g, 'a partir de');

const TITULOS = {
  pre: ['Demonstrativo de cálculo', 'Cálculo pré-requisitorial (liquidação / cumprimento de sentença)'],
  simulacao: ['Simulação de cálculo', 'Cálculo pré-requisitorial: comparação de cenários'],
  complementacao: ['Complementação de pagamento', 'Cálculo pós-requisitorial: cálculo pago x cálculo devido'],
  estorno: ['Estorno de IRPF e contribuições', 'Valores retidos a maior, atualizados até a data do cálculo'],
  comparacao: ['Comparação com o cálculo do exequente', 'Cálculo pré-requisitorial: diferenças e excesso de execução']
};
const ROTULOS_ID = [['processo', 'Processo'], ['exequente', 'Exequente / encabeçante'], ['executado', 'Executada'], ['vara', 'Vara / origem'],
  ['tipo', 'Tipo de processo'], ['pasta', 'Pasta Attus'], ['procurador', 'Procurador(a) responsável'], ['citacao', 'Citação'], ['sentenca', 'Sentença'],
  ['acordao', 'Acórdão'], ['conta_exequente', 'Conta do exequente'], ['observacoes', 'Observações']];
const NOME_RET = { spprev: 'SPPREV', ipesp: 'IPESP', iamspe: 'IAMSPE', cbpm: 'CBPM' };
const rotuloCompetencia = (it) => (it.espec === 'decimo' ? `13º/${it.competencia.slice(0, 4)}` : it.espec === 'ferias' ? `1/3 fér./${it.competencia.slice(0, 4)}`
  : it.espec === 'avulsa' || !it.competencia ? `${it.descricao}` : mesBR(it.competencia));

export function gerarPdf(r, JsPDF, { detalhado = true, geradoEm = new Date(), qrcode = null, qrTexto = null } = {}) {
  const largo = (r.fase === 'simulacao' && r.cenarios.length > 3);
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: largo ? 'landscape' : 'portrait', compress: true });
  const larg = doc.internal.pageSize.getWidth(), alt = doc.internal.pageSize.getHeight();
  let y = M, secao = 0;
  const espaco = (h) => { if (y + h > alt - 16) { doc.addPage(); y = M + 6; } };
  const titulo = (txt) => {
    espaco(14); secao++;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...AZUL);
    doc.text(`${secao}. ${limpar(txt)}`, M, y + 5);
    doc.setDrawColor(...AZUL); doc.setLineWidth(0.3); doc.line(M, y + 6.5, larg - M, y + 6.5);
    doc.setTextColor(0); y += 10;
  };
  const subtitulo = (txt) => {
    espaco(10); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(30);
    const ls = doc.splitTextToSize(limpar(txt), larg - 2 * M); doc.text(ls, M, y + 4); y += 4 * ls.length + 2.5; doc.setTextColor(0);
  };
  const paragrafo = (txt, { tam = 8.5, cor = 30, recuo = 0, marcador = false, negrito = false } = {}) => {
    doc.setFont('helvetica', negrito ? 'bold' : 'normal'); doc.setFontSize(tam); doc.setTextColor(cor);
    const ls = doc.splitTextToSize(limpar(txt), larg - 2 * M - recuo - (marcador ? 3 : 0));
    const h = ls.length * tam * 0.42 + 1.2; espaco(h);
    if (marcador) doc.text('•', M + recuo, y + tam * 0.36);
    doc.text(ls, M + recuo + (marcador ? 3 : 0), y + tam * 0.36); y += h; doc.setTextColor(0);
  };
  const tabela = (head, body, opts = {}) => {
    const lim = (c) => (typeof c === 'string' ? limpar(c) : c && typeof c === 'object' && c.content !== undefined ? { ...c, content: limpar(c.content) } : c);
    doc.autoTable({
      startY: y, head: head ? [head.map(lim)] : undefined, body: body.map((l) => l.map(lim)), margin: { left: M, right: M, top: M + 6, bottom: 16 }, theme: 'grid',
      styles: { font: 'helvetica', fontSize: opts.fonte ?? 8, cellPadding: 1.3, lineColor: [214, 219, 226], lineWidth: 0.15, textColor: 25, overflow: 'linebreak' },
      headStyles: { fillColor: CABECALHO, textColor: 255, fontStyle: 'bold', fontSize: opts.fonte ?? 8 },
      alternateRowStyles: opts.zebra === false ? undefined : { fillColor: FUNDO },
      columnStyles: opts.colunas ?? {}, didParseCell: opts.didParseCell, showHead: 'everyPage'
    });
    y = doc.lastAutoTable.finalY + 4;
  };
  const dir = { halign: 'right' };
  const negrito = (linhas) => (d) => { if (d.section === 'body' && linhas.includes(d.row.index)) d.cell.styles.fontStyle = 'bold'; };
  const faixa = (c, span = 5) => [{ content: c, colSpan: span, styles: { fontStyle: 'bold', fillColor: DEST } }];
  const destaque = (txt, cor = AMARELO, { texto = [40, 40, 40], borda = [200, 180, 120], tam = 10.5 } = {}) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(tam);
    const ls = doc.splitTextToSize(limpar(txt), larg - 2 * M - 6); const h = ls.length * tam * 0.42 + 5;
    espaco(h + 4);
    doc.setFillColor(...cor); doc.setDrawColor(...borda); doc.roundedRect(M, y, larg - 2 * M, h, 1.5, 1.5, 'FD');
    doc.setTextColor(...texto); doc.text(ls, M + 3, y + 2.5 + tam * 0.36); doc.setTextColor(0); y += h + 4;
  };
  const alerta = (txt) => destaque(txt, [253, 228, 231], { texto: [168, 12, 36], borda: [200, 16, 46], tam: 9 });

  // ------------------------------------------------------------------ cabeçalho
  const [tit, sub] = r.fase === 'pos' ? ['Demonstrativo de cálculo', `Cálculo pós-requisitorial: atualização de ${r.requisitorio === 'rpv' ? 'RPV' : 'precatório'}`] : TITULOS[r.fase];
  // Faixa inspirada na bandeira paulista
  { const w = larg - 2 * M, h = 2.2, x0 = M; doc.setFillColor(...AZUL); doc.rect(x0, y - 6, w * 0.22, h, 'F');
    for (let k = 0, x = x0 + w * 0.22; x < x0 + w - 0.01; k++, x += w * 0.04) { doc.setFillColor(...(k % 2 ? [255, 255, 255] : [17, 17, 17])); doc.rect(x, y - 6, Math.min(w * 0.04, x0 + w - x), h, 'F'); }
    doc.setDrawColor(210, 210, 210); doc.setLineWidth(0.1); doc.rect(x0, y - 6, w, h); }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(...AZUL);
  doc.text(`${tit}${detalhado ? ' (detalhado)' : ''}`, M, y + 6);
  doc.setFontSize(10.5); doc.setTextColor(...CINZA); doc.setFont('helvetica', 'normal');
  doc.text(sub, M, y + 12);
  doc.setFontSize(8);
  doc.text(`Calculadora de Débitos da Fazenda Pública · CEFAP · gerado em ${geradoEm.toLocaleDateString('pt-BR')} ${geradoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, M, y + 17);
  y += 22; doc.setTextColor(0);
  // Código de verificação e QR (canto superior direito da 1ª página)
  if (r.codigo) {
    const lado = 22, x0 = larg - M - lado, y0 = 9;
    if (qrcode) {
      try {
        const q = qrcode(0, 'M'); q.addData(qrTexto || r.codigo.codigo); q.make();
        const nm = q.getModuleCount(), t = lado / nm;
        doc.setFillColor(255, 255, 255); doc.rect(x0 - 1, y0 - 1, lado + 2, lado + 2, 'F'); doc.setFillColor(17, 17, 17);
        for (let a = 0; a < nm; a++) for (let b = 0; b < nm; b++) if (q.isDark(a, b)) doc.rect(x0 + b * t, y0 + a * t, t + 0.01, t + 0.01, 'F');
      } catch (e) { /* sem QR */ }
    }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...CINZA);
    doc.text(`Verificação: ${r.codigo.codigo}`, larg - M, y0 + lado + 3.5, { align: 'right' }); doc.setTextColor(0);
  }
  { const id = r.identificacao || {};
    const linhasId = ROTULOS_ID.filter(([k]) => id[k]).map(([k, rot]) => [rot, String(id[k])]).concat((id.outros || []).filter((o) => o && o.valor).map((o) => [o.rotulo || 'Outro', String(o.valor)]));
    if (linhasId.length) tabela(null, linhasId, { zebra: false, fonte: 8, colunas: { 0: { cellWidth: 42, fontStyle: 'bold', textColor: [60, 60, 60] } } }); }

  // ------------------------------------------------------------------ blocos reutilizáveis
  const blocoParametros = (r) => {
    const pars = [['Indexador (tabela)', `${r.tabela_nome}: ${r.tabela_resumo}`]];
    if (r.fase === 'pre') {
      if (r.termo_inicial_juros && r.usa_juros) pars.push(['Termo inicial dos juros', dataBR(r.termo_inicial_juros)]);
      if (r.usa_selic && !r.tributaria) pars.push(['Selic', `${r.selic_base === 'principal' ? `Só sobre o principal; juros anteriores ${r.juros_anteriores_texto ?? (r.juros_anteriores === 'congelados' ? 'congelados (sem correção)' : 'corrigidos pelo IPCA-E')}` : 'Sobre a totalidade (principal + juros)'}; acumulação ${r.selic_modo}`]);
      if (r.acessorios_tabela) pars.push(['Custas e despesas', `corrigidas pela ${r.acessorios_tabela}`]);
      else { if (r.custas_tabela) pars.push(['Custas', `corrigidas pela ${r.custas_tabela}`]); if (r.despesas_tabela) pars.push(['Despesas', `corrigidas pela ${r.despesas_tabela}`]); }
    } else if (r.fase === 'pos') {
      pars.push(['Requisitório', `${r.requisitorio === 'rpv' ? 'RPV' : 'Precatório'} · natureza ${r.natureza === 'tributaria' ? 'tributária' : 'não tributária'} · data-base ${dataBR(r.data_base)} · apresentação ${dataBR(r.apresentacao)}`]);
      pars.push([r.periodo_suspensao.rotulo, r.periodo_suspensao.descricao]);
      if (r.irrf) pars.push(['IRRF (RRA)', `${r.irrf.meses} mês(es) (art. 12-A da Lei 7.713/88)`]);
      const tt = r.teto_rpv;
      if (r.transito_julgado) pars.push(['Trânsito em julgado', `${dataBR(r.transito_julgado)} (fase de conhecimento; define a lei do teto de RPV, Tema 792/STF)`]);
      if (tt && tt.teto) pars.push(['Teto de RPV', `${n(tt.ufesps, 6)} UFESPs (${tt.lei}, pelo ${tt.base_lei}) × UFESP de ${tt.ano} (${moeda(tt.ufesp)}) = ${moeda(tt.teto)}`]);
      if (r.selic_ate_pagamento) pars.push(['Expedido antes da EC 136', 'Selic até o pagamento (opção); sem IPCA-E + 2% a.a.']);
    }
    pars.push(['Data do cálculo', `${dataBR(r.data_calculo)} (valores atualizados até ${r.atualizado_ate})`]);
    tabela(null, pars, { zebra: false, colunas: { 0: { cellWidth: 42, fontStyle: 'bold', textColor: [60, 70, 85] } } });
    if (r.usa_juros && r.juros_efetivos.length) {
      subtitulo(`Juros moratórios — ${r.juros_modelo_nome}`);
      tabela(['Período', 'Critério aplicado'], r.juros_efetivos.map((s) => [`${dataBR(s.de)} a ${dataBR(s.ate)}`, s.descricao]), {
        fonte: 7.5, colunas: { 0: { cellWidth: 42 } },
        didParseCell: (d) => { if (d.section === 'body' && ['graca', 'trava'].includes(r.juros_efetivos[d.row.index]?.tipo)) d.cell.styles.fontStyle = 'italic'; }
      });
    }
  };

  const blocoCriterios = (r) => {
    titulo('Critérios e fórmulas');
    subtitulo('Correção monetária (tabela escolhida)');
    for (const p of r.periodos) paragrafo(p, { marcador: true, recuo: 1 });
    if (r.usa_juros && r.juros_modelo !== 'nenhum' && r.juros_periodos.length) {
      subtitulo('Períodos de juros informados');
      tabela(['Período', 'Critério', 'Fundamento'], r.juros_periodos.map((p) => [`${p.de ? dataBR(p.de) : 'início'} a ${p.ate ? dataBR(p.ate) : 'em diante'}`, p.descricao, p.fundamento ?? 'definido pelo usuário']),
        { fonte: 7.5, colunas: { 0: { cellWidth: 40 } } });
    }
    subtitulo('Como cada valor é calculado');
    const temJuros = r.usa_juros && r.juros_modelo !== 'nenhum';
    const f = ['Correção monetária: valor × fator da tabela do mês final ÷ fator do mês inicial; mês a mês, o índice do mês M leva o valor de M para M+1 (método das tabelas do TJSP).'];
    if (temJuros) f.push('Juros adicionados: juros simples sobre o principal corrigido, contados em dias (convenção 30/360: meses de 30 dias, ano de 360). Taxa anual ÷ 360 por dia; mensal ÷ 30. Os juros já apurados na conta só são corrigidos; não rendem juros.');
    if (temJuros && r.juros_periodos.some((p) => p.tipo === 'poupanca')) f.push('Juros da poupança: 0,5% a.m. até 03/05/2012; desde 04/05/2012, 70% da Selic-meta ÷ 12 ao mês quando a meta for igual ou inferior a 8,5% a.a., apurados dia a dia com a meta vigente.');
    if (r.usa_selic) {
      f.push('Selic: engloba correção e juros; não há juros moratórios em separado no período em que é aplicada.');
      f.push(r.selic_modo === 'simples' ? 'Selic simples: soma das taxas mensais (Selic acumulada do TJSP, Comunicado DEPRE 04/2024).' : 'Selic composta: saldo × (1 + Selic do mês), mês a mês (como o fator "TJ CNJ303" da PGE).');
      if (r.selic_modo_auto) f.push('Acumulação da Selic definida pela data do cálculo: composta até 18/06/2024 (tabelas do TJSP com Selic capitalizada, descontinuadas pelo Comunicado DEPRE 01/2024) e simples desde 19/06/2024 (Comunicado DEPRE 04/2024).');
    }
    if (r.fase === 'pre') {
      const ctbs = [...(r.contribuicoes ?? []), ...(r.credores ?? []).flatMap((c) => c.resultado.contribuicoes ?? [])];
      const bases = new Set(ctbs.map((c) => c.base));
      f.push('Descontos informados (SPPREV, IPESP, IAMSPE e CBPM): sem juros moratórios; aparecem com sinal negativo.' + (!ctbs.length ? '' :
        ' Retenções legais calculadas: alíquota da época de cada competência × ' + (bases.has('principal_juros') && bases.has('principal') ? 'total da verba (principal corrigido + juros) ou só o principal corrigido, conforme a contribuição.'
          : bases.has('principal') ? 'principal corrigido da verba, sem os juros moratórios.' : 'total da verba na data do cálculo (principal corrigido + juros moratórios).')));
      if (r.honorarios?.length) f.push('Honorários: escalonamento do art. 85, §§3º e 5º, do CPC pelo salário mínimo da data indicada; majorações recursais (§11) somadas em cada faixa até o teto. Valor fixo: correção desde o arbitramento e juros desde o trânsito em julgado (§16), conforme a tabela escolhida para o polo da Fazenda.');
    } else if (r.fase === 'pos') {
      f.push('Período de graça (art. 100, §5º, CF; SV 17; Tema 1037/STF) ou prazo da RPV (2 meses): juros suspensos; no período de Selic, só correção (Tema 1335/STF).');
      f.push('Deduções legais (SPPREV, IPESP, IAMSPE, CBPM) e contribuições patronais: só correção, sem juros. IRRF por rendimentos recebidos acumuladamente (RRA): tabela mensal do mês do pagamento aplicada a (base - contribuição previdenciária) ÷ número de meses, multiplicada pelo número de meses; ' + (r.irrf?.base_tipo === 'principal' ? 'base: só o principal (juros moratórios não tributados).' : 'base: principal + juros moratórios atualizados na data do depósito.'));
      f.push('Total atualizado = total requisitado + contribuições patronais (desembolso do Estado). Total pago = total requisitado - deduções legais - IRRF (valor líquido recebido).');
    } else if (r.fase === 'estorno') {
      f.push('IRPF retido a maior: imposto recolhido (pelo número de meses utilizado) - imposto devido pelo número correto de meses (art. 12-A da Lei 7.713/88), com a tabela do mês da retenção. A diferença é atualizada desde a retenção.');
    }
    for (const x of f) paragrafo(x, { marcador: true, recuo: 1 });
  };

  const tabelaVerbas = (r, fonte = 7.5) => {
    const corpo = r.grupos.filter((g) => g.valor_original !== 0).map((g) => {
      const d = g.classe === 'deducao';
      const qt = g.mensal ? `${g.meses} × ${g.valor_mensal != null ? moeda(g.valor_mensal) : 'valores variáveis'}` : dataBR(r.itens.find((x) => x.grupo === g.indice)?.data);
      return [`${g.descricao}${g.tipo !== 'principal' ? ` (${g.tipo_nome})` : ''}${g.fls ? ` · fls. ${g.fls}` : ''}`, g.mensal ? periodoBR(g) : 'avulsa', qt,
        d ? neg(g.valor_original) : moeda(g.valor_original), d ? neg(g.principal) : moeda(g.principal + g.juros_corrigidos), g.incide_juros ? moeda(g.juros_adicionados) : '—', d ? neg(g.total) : moeda(g.total)];
    });
    tabela(['Verba', 'Período', 'Vencimento / meses', 'Valor original', 'Valor corrigido', 'Juros adicionados', 'Total'], corpo,
      { fonte, colunas: { 1: { cellWidth: 19 }, 2: { cellWidth: 22 }, 3: { ...dir, cellWidth: 23 }, 4: { ...dir, cellWidth: 23 }, 5: { ...dir, cellWidth: 22 }, 6: { ...dir, cellWidth: 24 } } });
  };

  const blocoContribuicoes = (r, porMes = detalhado) => {
    for (const c of r.contribuicoes) {
      subtitulo(`${c.nome} — calculada sobre ${c.base === 'principal_juros' ? 'principal + juros' : 'o principal (sem juros)'}: ${neg(c.total)}`);
      if (!porMes) {
        // Agrupada por verba lançada e alíquota
        const grupos = [];
        for (const x of c.linhas) {
          const g = grupos.find((k) => k.grupo === x.grupo && k.aliquota === x.aliquota);
          if (g) { g.ate = x.data; g.n++; g.base += x.base; g.orig += x.valor_original; g.total += x.total; }
          else grupos.push({ grupo: x.grupo, aliquota: x.aliquota, nome: r.grupos?.find((k) => k.indice === x.grupo)?.descricao ?? x.verba, de: x.data, ate: x.data, n: 1, base: x.base, orig: x.valor_original, total: x.total });
        }
        tabela(['Verba', 'Competências', 'Base (principal)', 'Alíquota', 'Contribuição original', 'Atualizada'],
          grupos.map((g) => [g.nome, g.n > 1 ? `${dataBR(g.de)} a ${dataBR(g.ate)} (${g.n})` : dataBR(g.de), moeda(g.base), `${n(g.aliquota, 2)}%`, neg(g.orig), neg(g.total)])
            .concat([[{ content: 'Total', colSpan: 4, styles: { fontStyle: 'bold' } }, neg(c.valor_original), neg(c.total)]]),
          { fonte: 7.2, colunas: { 2: dir, 3: dir, 4: dir, 5: dir }, didParseCell: negrito([grupos.length]) });
        continue;
      }
      tabela(['Verba', 'Competência', 'Base (principal)', 'Alíquota', 'Contribuição original', 'Atualizada'],
        c.linhas.map((x) => [x.verba, dataBR(x.data), moeda(x.base), `${n(x.aliquota, 2)}%`, neg(x.valor_original), neg(x.total)]).concat([[{ content: 'Total', colSpan: 4, styles: { fontStyle: 'bold' } }, neg(c.valor_original), neg(c.total)]]),
        { fonte: 7.2, colunas: { 2: dir, 3: dir, 4: dir, 5: dir }, didParseCell: negrito([c.linhas.length]) });
    }
  };

  const blocoAcessorios = (r) => {
    if (!r.custas.length && !r.despesas.length) return;
    titulo('Custas e despesas');
    tabela(['Item', 'Fls.', 'Desembolso', 'Valor original', 'Juros adicionados', 'Total'], [...r.custas, ...r.despesas].map((c) => [`${c.grupo}: ${c.descricao}`, c.fls ?? '', dataBR(c.data), moeda(c.valor_original), c.juros_desde ? moeda(c.juros_adicionados) : '—', moeda(c.total)]),
      { fonte: 7.5, colunas: { 1: { cellWidth: 14 }, 3: dir, 4: dir, 5: dir } });
  };

  const blocoHonorarios = (r) => {
    if (!r.honorarios.length) return;
    titulo('Honorários de sucumbência');
    for (const h of r.honorarios) {
      subtitulo(`${h.descricao}: ${moeda(h.total)}`);
      paragrafo(`Critério: ${h.criterio}.${h.base !== undefined ? ` Base de cálculo: ${moeda(h.base)}.` : ''}`);
      if (h.proveito) {
        const p = h.proveito;
        tabela(['Proveito econômico', 'Data-base', 'Valor', `Em ${dataBR(p.data_base_comum)}`], [
          ['Valor pretendido pelo autor', dataBR(p.autor.data), moeda(p.autor.valor), moeda(p.autor.equalizado)],
          ['Valor reconhecido / do réu', dataBR(p.reu.data), moeda(p.reu.valor), moeda(p.reu.equalizado)],
          [{ content: 'Diferença (proveito econômico)', colSpan: 3, styles: { fontStyle: 'bold' } }, moeda(p.diferenca)],
          [{ content: `Diferença atualizada até ${dataBR(r.data_calculo)} (${p.tabela_nome})`, colSpan: 3, styles: { fontStyle: 'bold' } }, moeda(p.base_atualizada)]
        ], { fonte: 7.5, colunas: { 2: dir, 3: dir } });
      }
      if (h.detalhe_faixas) {
        const d = h.detalhe_faixas;
        paragrafo(`Salário mínimo em ${dataBR(d.data_sm)}: ${moeda(d.salario_minimo)}; base = ${n(d.base_em_sm, 2)} SM; escalonamento por faixa (art. 85, §5º).` +
          (d.majoracoes?.length ? ` Majorações recursais: ${d.majoracoes.map((m) => `${m.descricao} ${n(m.pp, 2)} p.p.`).join('; ')} (limitadas ao teto de cada faixa).` : ''));
        tabela(['Faixa (§3º)', 'Valor na faixa', '% fixado', '% aplicado', 'Honorários'], d.faixas.map((x) => [x.inciso, moeda(x.valor_na_faixa), `${n(x.percentual_fixado, 2)}%`, `${n(x.percentual, 2)}%`, moeda(x.honorarios)]),
          { fonte: 7.5, colunas: { 1: dir, 2: dir, 3: dir, 4: dir } });
      }
      if (h.detalhe && h.criterio.startsWith('Valor fixo')) paragrafo(`Valor arbitrado ${moeda(h.valor_original)} · corrigido ${moeda(h.principal)} · juros ${moeda(h.juros_adicionados)} · total ${moeda(h.total)}.`, { tam: 7.5 });
    }
  };

  const blocoResumoPre = (r) => {
    const t = r.totais;
    const linhas = [
      ['Principal corrigido', moeda(t.principal)], ['Juros moratórios já apurados (corrigidos)', moeda(t.juros_corrigidos)], ['Juros adicionados', moeda(t.juros_adicionados)],
      ['Condenação (bruto)', moeda(t.condenacao)], ['Descontos informados (SPPREV, IAMSPE etc.)', neg(t.descontos_informados)],
      ['Contribuições calculadas', neg(t.contribuicoes)], ['Líquido ao credor', moeda(t.liquido_credor)],
      ['Custas', moeda(t.custas)], ['Despesas', moeda(t.despesas)], ['Honorários de sucumbência', moeda(t.honorarios)],
      ['TOTAL GERAL (condenação bruta + acessórios)', moeda(t.geral)]
    ];
    tabela(['Rubrica', 'Valor'], linhas, { colunas: { 1: { ...dir, cellWidth: 45 } }, didParseCell: negrito([3, 6, 10]) });
  };

  const blocoContaPos = (r) => {
    const t = r.totais;
    const corpo = r.creditos.map((x) => [x.descricao, moeda(x.valor_original), moeda(x.principal + x.juros_corrigidos), x.juros_adicionados ? moeda(x.juros_adicionados) : '—', moeda(x.total)]);
    corpo.push(['Total requisitado', moeda(r.valores_originais.requisitado), '', moeda(t.juros_adicionados), moeda(t.requisitado)]);
    const iTot = corpo.length - 1;
    if (r.deducoes.length || r.irrf) corpo.push(faixa('Deduções legais'));
    for (const x of r.deducoes) corpo.push([x.descricao, neg(x.valor_original), neg(x.total), '—', neg(x.total)]);
    if (r.irrf) corpo.push([`IRRF (RRA, ${r.irrf.meses} mês(es); base ${moeda(r.irrf.base)}; ${n(r.irrf.aliquota, 1)}%)`, '', '', '', neg(r.irrf.imposto)]);
    if (r.patronais.length) {
      corpo.push(faixa('Contribuições patronais'));
      for (const x of r.patronais) corpo.push([x.descricao, moeda(x.valor_original), moeda(x.total), '—', moeda(x.total)]);
    }
    const iAt = corpo.length; corpo.push(['TOTAL ATUALIZADO (desembolso do Estado)', '', '', '', moeda(t.total_atualizado)]);
    const iPg = corpo.length; corpo.push(['TOTAL PAGO (líquido ao credor)', '', '', '', moeda(t.total_pago)]);
    tabela(['Rubrica', 'Valor requisitado', 'Valor corrigido', 'Juros adicionados', 'Total atualizado'], corpo,
      { fonte: 7.5, colunas: { 1: dir, 2: dir, 3: dir, 4: dir }, didParseCell: negrito([iTot, iAt, iPg]) });
    if (r.renuncia) {
      const R = r.renuncia;
      subtitulo(`Renúncia ao excedente (${dataBR(R.data)}) — critério aplicado: ${R.criterio === 'apj' ? 'tese da APJ' : 'Tema 792/STF'}`);
      tabela(['Critério', 'Lei e UFESP', 'Teto', 'Crédito na renúncia', 'Após a renúncia', 'Renunciado'],
        [['Tese da APJ (data da renúncia)', R.opcoes.apj], ['Tema 792 (trânsito; UFESP da data-base)', R.opcoes.tema792]].filter(([, x]) => x)
          .map(([rot, x]) => [rot + (((R.criterio === 'apj') === rot.startsWith('Tese')) ? ' — aplicado' : ''), `${x.lei}; UFESP ${x.ano} (${moeda(x.ufesp)})`, moeda(x.teto), moeda(x.valor_antes), moeda(x.valor_depois), moeda(x.renunciado)]),
        { fonte: 7.5, colunas: { 2: dir, 3: dir, 4: dir, 5: dir } });
    }
    if (r.pagamentos.length) {
      subtitulo('Pagamentos abatidos');
      tabela(['Data', 'Descrição', 'Forma', 'Saldo antes', 'Valor pago', 'Saldo depois'], r.pagamentos.map((p) => [dataBR(p.data),
        p.descricao + (p.rubricas ? ` (${p.rubricas.map((x) => `${x.rubrica}: ${moeda(x.valor)}`).join('; ')})` : ''), p.forma === 'rubrica' ? 'por rubrica' : 'proporcional', moeda(p.saldo_antes), moeda(p.valor), moeda(p.saldo_depois)]),
        { fonte: 7.5, colunas: { 3: dir, 4: dir, 5: dir } });
    }
  };

  // Tabela mês a mês de uma rubrica
  const memoria = (detalhe, valorInicial, { semJuros = false } = {}) => {
    let fator = 1, prevP = valorInicial;
    const linhas = [], dest = [];
    for (const d of detalhe) {
      if (d.tipo === 'mes') {
        if (prevP > 0 && !d.parcial) fator *= (d.P * (d.divisor ?? 1)) / prevP;
        prevP = d.P;
        linhas.push([d.parcial ? `${mesBR(d.mes)}*` : mesBR(d.mes), d.juros_rotulo && !semJuros ? `${d.rotulo}; ${d.juros_rotulo}` : d.rotulo, d.correcao ? n(d.correcao * 100, 4) : '—',
          d.juros && !semJuros ? n(d.juros * 100, 4) : '—', d.selic ? n(d.selic * 100, 4) : '—', n(fator, 6), n(d.P, 2), semJuros ? '—' : n(d.A, 2), n(d.P + d.J + d.A, 2)]);
        if (d.divisor) { dest.push(linhas.length); linhas.push([{ content: `Conversão de moeda: valores divididos por ${d.divisor.toLocaleString('pt-BR')}.`, colSpan: 9 }]); }
      } else if (d.tipo === 'teto') {
        dest.push(linhas.length);
        linhas.push([{ content: `Teto Selic, ${mesBR(d.de)} a ${mesBR(d.ate)}: índice + juros = ${moeda(d.total_indice_juros)}; Selic = ${moeda(d.total_selic)}. Aplicado: ${d.aplicado}.`, colSpan: 6 }, n(d.P, 2), semJuros ? '—' : n(d.A, 2), n(d.P + d.J + d.A, 2)]);
        if (prevP > 0) fator *= d.P / prevP; prevP = d.P;
      } else if (d.tipo === 'pagamento' || d.tipo === 'renuncia') {
        dest.push(linhas.length);
        const txt = d.tipo === 'renuncia' ? `${dataBR(d.data)}: ${d.descricao}; crédito de ${moeda(d.saldo_antes)} reduzido ao teto (renunciados ${moeda(d.valor)}).`
          : `${dataBR(d.data)}: ${d.descricao} de ${moeda(d.valor)} (saldo anterior ${moeda(d.saldo_antes)}), ${d.forma === 'rubrica' ? 'abatido rubrica por rubrica' : 'abatido proporcionalmente'}.`;
        linhas.push([{ content: txt, colSpan: 6 }, n(d.P, 2), semJuros ? '—' : n(d.A, 2), n(d.P + d.J + d.A, 2)]);
        prevP = d.P;
      }
    }
    if (!linhas.length) { paragrafo('Sem atualização (mesmo mês do cálculo).', { tam: 7, cor: 110 }); return; }
    tabela(['Mês', 'Regime', 'Correção %', 'Juros %', 'Selic %', 'Fator acum.', 'Principal', 'Juros adicionados', 'Total'], linhas, {
      fonte: 6.2, colunas: { 0: { cellWidth: 13 }, 1: { cellWidth: 48 }, 2: dir, 3: dir, 4: dir, 5: dir, 6: dir, 7: dir, 8: dir },
      didParseCell: (c) => { if (c.section === 'body' && dest.includes(c.row.index)) { c.cell.styles.fillColor = DEST; c.cell.styles.fontStyle = 'italic'; } }
    });
    if (detalhe.some((d) => d.parcial)) paragrafo('* Mês do cálculo: só juros dos dias decorridos, sem correção.', { tam: 6.5, cor: 110 });
  };
  const cabecalhoMemoria = () => {
    doc.addPage(); y = M + 6;
    titulo('Atualização mês a mês');
    paragrafo('Cada linha: mês-índice, regime de correção e juros, taxas do mês, fator acumulado sobre o principal e saldos ao final do passo. "Juros adicionados" é o acumulado dos juros apurados pelo cálculo; "Total" inclui principal, juros já apurados na conta e juros adicionados.', { tam: 7.5, cor: 90 });
    return secao;
  };
  const itemMemoria = (sec, k, it, { semJuros = false, nota = '' } = {}) => {
    subtitulo(`${sec}.${k}  ${it.descricao}`);
    paragrafo(`Data: ${dataBR(it.data)} · valor original ${moeda(it.valor_original)} · ${semJuros ? 'sem juros (só correção)' : `juros ${it.juros_desde ? `desde ${dataBR(it.juros_desde)}` : 'não incidem'}`} · ` +
      `resultado: valor corrigido ${moeda(it.principal + it.juros_corrigidos)}${semJuros ? '' : ` + juros adicionados ${moeda(it.juros_adicionados)}`} = ${moeda(it.total)}${nota}`, { tam: 7.5 });
    memoria(it.detalhe, it.valor_original || 0, { semJuros });
  };

  // Quadro por competência (como nas planilhas de contadoria): índices da tabela, juros acumulados (%) e retenções
  const quadroVerbas = (x) => {
    const ord = { mensal: 0, avulsa: 0, decimo: 1, ferias: 2 };
    const its = x.itens.filter((it) => it.valor_original !== 0).map((it, i) => [it, i])
      .sort((a, b) => (a[0].competencia || '').localeCompare(b[0].competencia || '') || (ord[a[0].espec] ?? 0) - (ord[b[0].espec] ?? 0) || a[1] - b[1]).map(([it]) => it);
    if (!its.length) return;
    const tipos = [...new Set(x.contribuicoes.map((c) => c.tipo))];
    const ret = (it, tipo) => { const c = x.contribuicoes.find((k) => k.tipo === tipo); const l = c && c.linhas.find((k) => k.verba === it.descricao); return l ? l.total : 0; };
    const comIndices = its.some((it) => it.indice_inicial);
    const head = ['Competência', 'Devido', ...(comIndices ? ['Índice inicial', `Índice final`] : ['Fator']), 'Corrigido', 'Juros %', 'Juros', 'Total', ...tipos.map((t) => NOME_RET[t] || t)];
    const corpo = its.map((it) => {
      const d = it.classe === 'deducao', m = (v) => (d ? neg(v) : n(v, 2));
      return [rotuloCompetencia(it), m(it.valor_original), ...(comIndices ? [it.indice_inicial ? n(it.indice_inicial, 7) : '—', it.indice_final ? n(it.indice_final, 7) : '—'] : [it.fator_correcao ? n(it.fator_correcao, 6) : '—']),
        m(it.principal + it.juros_corrigidos), it.juros_desde ? `${n(it.juros_pct, 4)}%` : '—', it.juros_adicionados ? n(it.juros_adicionados, 2) : '—', m(it.total), ...tipos.map((t) => (ret(it, t) ? n(ret(it, t), 2) : '—'))];
    });
    const soma = (f) => its.reduce((s, it) => s + (it.classe === 'deducao' ? -f(it) : f(it)), 0);
    corpo.push(['Total', n(soma((it) => it.valor_original), 2), ...(comIndices ? ['', ''] : ['']), n(soma((it) => it.principal + it.juros_corrigidos), 2), '', n(soma((it) => it.juros_adicionados), 2),
      n(soma((it) => it.total), 2), ...tipos.map((t) => n(x.contribuicoes.find((c) => c.tipo === t)?.total ?? 0, 2))]);
    const cols = {}; for (let i = 1; i < head.length; i++) cols[i] = dir; cols[0] = { cellWidth: comIndices ? 17 : 22 };
    tabela(head, corpo, { fonte: 6.6, colunas: cols, didParseCell: negrito([corpo.length - 1]) });
  };
  const blocoResumoCredores = (r) => {
    const tipos = Object.keys(r.totais.retencoes || {});
    const head = ['Credor', 'Principal corrigido', 'Juros', 'Juros %', ...tipos.map((t) => NOME_RET[t] || t), 'Total bruto', 'Líquido'];
    const corpo = r.resumo_credores.map((c) => [c.nome, n(c.principal, 2), n(c.juros, 2), `${n(c.juros_pct, 4)}%`, ...tipos.map((t) => n(c.retencoes[t] ?? 0, 2)), n(c.condenacao, 2), n(c.liquido, 2)]);
    const t = r.totais;
    corpo.push([`Total (${r.resumo_credores.length} credores)`, n(t.principal, 2), n(t.juros, 2), '', ...tipos.map((k) => n(t.retencoes[k], 2)), n(t.condenacao, 2), n(t.liquido_credor, 2)]);
    const cols = { 0: { cellWidth: 46 } }; for (let i = 1; i < head.length; i++) cols[i] = dir;
    tabela(head, corpo, { fonte: 7, colunas: cols, didParseCell: negrito([corpo.length - 1]) });
    paragrafo('Retenções legais com sinal positivo (valores a descontar do credor). Total bruto = principal corrigido + juros.', { tam: 7, cor: 90 });
  };
  const anexoMensal = (x) => {
    const ind = x.tabela_indices || [], jur = x.tabela_juros || [];
    if (!ind.length && !jur.length) return;
    const porMes = new Map(jur.map((j) => [j.mes, j]));
    const meses = [...new Set([...ind.map((i) => i.mes), ...jur.map((j) => j.mes)])].sort();
    const temFator = ind.some((i) => i.fator);
    const head = ['Mês', 'Regime', ...(temFator ? ['Índice da tabela'] : []), 'Variação %', 'Selic %', 'Juros do mês %', 'Dias', 'Juros acumulados %'];
    const corpo = meses.map((m) => {
      const i = ind.find((k) => k.mes === m) || {}, j = porMes.get(m);
      return [mesBR(m), i.rotulo ?? (j ? j.criterio : ''), ...(temFator ? [i.fator ? n(i.fator, 7) : '—'] : []), i.final ? '—' : n(i.correcao ?? 0, 4), i.selic ? n(i.selic, 4) : '—',
        j && j.taxa ? n(j.taxa, 4) : '—', j && j.dias ? String(j.dias) : '—', j ? n(j.acumulado, 4) : '—'];
    });
    const cols = { 0: { cellWidth: 13 }, 1: { cellWidth: 46 } }; for (let i = 2; i < head.length; i++) cols[i] = dir;
    tabela(head, corpo, { fonte: 6.4, colunas: cols });
    if (jur.length) paragrafo(`Juros acumulados: soma das taxas do mês até a data do cálculo. Verbas vencidas antes do termo inicial (${dataBR(x.termo_inicial_juros)}) recebem ${n(jur[0].acumulado, 4)}%; as posteriores, o acumulado desde o mês do vencimento, que decresce mês a mês.`, { tam: 7, cor: 90 });
  };

  // ------------------------------------------------------------------ PRÉ
  if (r.fase === 'pre') {
    titulo('Parâmetros do cálculo'); blocoParametros(r);
    if (detalhado) blocoCriterios(r);
    const lista = r.multi ? r.credores : [{ nome: null, resultado: r }];
    if (r.multi && lista.length > 1) { titulo('Resumo por credor'); blocoResumoCredores(r); }
    for (const c of lista) {
      const x = c.resultado;
      if (!x.itens.some((it) => it.valor_original !== 0)) continue;
      titulo(c.nome ? `Credor: ${c.nome}` : 'Verbas');
      if (detalhado) quadroVerbas(x);
      else { tabelaVerbas(x); if (x.contribuicoes.length) blocoContribuicoes(x, false); }
      if (c.nome && lista.length > 1) paragrafo(`Total do credor: principal corrigido ${moeda(x.totais.principal)}; juros ${moeda(x.totais.juros)}; retenções ${neg(x.totais.descontos)}; total bruto ${moeda(x.totais.condenacao)}; líquido ${moeda(x.totais.liquido_credor)}.`, { tam: 7.5, negrito: true });
    }
    if (!r.multi && !detalhado && r.contribuicoes.length) { /* já listadas no quadro do credor */ }
    blocoAcessorios(r); blocoHonorarios(r);
    titulo('Resumo'); blocoResumoPre(r);
    if (r.avisos.length) { titulo('Observações'); for (const a of r.avisos) paragrafo(a, { marcador: true, recuo: 1 }); }
    if (detalhado) {
      const base = lista.map((c) => c.resultado).sort((a, b) => (b.tabela_indices?.length ?? 0) - (a.tabela_indices?.length ?? 0))[0];
      if (base && (base.tabela_indices?.length || base.tabela_juros?.length)) { doc.addPage(); y = M + 6; titulo('Índices e juros mês a mês'); anexoMensal(base); }
      const sec = cabecalhoMemoria();
      let k = 0;
      for (const it of [...r.custas, ...r.despesas]) itemMemoria(sec, ++k, it);
      for (const h of r.honorarios) {
        if (h.detalhe) itemMemoria(sec, ++k, h);
        if (h.proveito?.atualizacao?.detalhe?.length) itemMemoria(sec, ++k, { ...h.proveito.atualizacao, descricao: `${h.descricao}: atualização do proveito econômico` }, { semJuros: true });
      }
    }
  }

  // ------------------------------------------------------------------ PÓS
  if (r.fase === 'pos') {
    titulo('Parâmetros do cálculo'); blocoParametros(r);
    for (const a of r.alertas || []) alerta(a);
    if (detalhado) blocoCriterios(r);
    if (r.multi) {
      titulo('Credores e participação no requisitório');
      const corpo = r.credores.map((c) => [c.nome, n(c.resultado.valores_originais.requisitado, 2), `${n(c.percentual, 4)}%`, n(c.resultado.totais.total_atualizado, 2),
        n(c.resultado.totais.deducoes + c.resultado.totais.irrf, 2), n(c.resultado.totais.total_pago, 2), `${n(c.percentual_atualizado, 4)}%`]);
      const t = r.totais;
      corpo.push(['Total', n(r.valores_originais.requisitado, 2), '100,0000%', n(t.total_atualizado, 2), n(t.deducoes + t.irrf, 2), n(t.total_pago, 2), '100,0000%']);
      tabela(['Credor', 'Requisitado (data-base)', '% requisitado', 'Total atualizado', 'Deduções + IRRF', 'Total pago', '% atualizado'], corpo,
        { fonte: 7, colunas: { 0: { cellWidth: 46 }, 1: dir, 2: dir, 3: dir, 4: dir, 5: dir, 6: dir }, didParseCell: negrito([corpo.length - 1]) });
      for (const c of r.credores) { titulo(`Credor: ${c.nome}`); blocoContaPos(c.resultado); }
    } else { titulo('Conta atualizada'); blocoContaPos(r); }
    if (r.avisos.length) { titulo('Observações'); for (const a of r.avisos) paragrafo(a, { marcador: true, recuo: 1 }); }
    if (detalhado) {
      const sec = cabecalhoMemoria();
      subtitulo(`${sec}.1  Conta requisitada (rubricas de crédito)`);
      paragrafo(`Saldo da conta requisitada na data-base (${dataBR(r.data_base)}), somadas as rubricas de crédito: ${moeda(r.valores_originais.requisitado)}.`, { tam: 7.5 });
      const rm = r.multi ? r.credores[0].resultado : r;
      if (r.multi) paragrafo(`Vários credores: a evolução mês a mês é a mesma para todos (mesmos índices e juros); abaixo, a do primeiro credor (${r.credores[0].nome}).`, { tam: 7.5 });
      const p0 = rm.creditos.reduce((s, x) => s + (x.tipo === 'juros' ? 0 : x.valor_original), 0);
      memoria(rm.detalhe, p0);
      let k = 1;
      for (const it of [...(r.multi ? [] : r.deducoes), ...(r.multi ? [] : r.patronais)].filter((x) => x.valor_original && x.detalhe)) {
        itemMemoria(sec, ++k, { ...it, data: r.data_base, juros_desde: null }, { semJuros: true });
      }
    }
  }

  // ------------------------------------------------------------------ SIMULAÇÃO e COMPLEMENTAÇÃO
  if (r.fase === 'simulacao' || r.fase === 'complementacao') {
    const rs = r.cenarios.map((c) => c.resultado);
    const nomes = r.cenarios.map((c) => c.nome);
    const nc = nomes.length;
    if (r.fase === 'complementacao') {
      titulo('Requisitório');
      tabela(null, [['Requisitório', `${r.requisitorio === 'rpv' ? 'RPV' : 'Precatório'} · data-base ${dataBR(r.data_base)} · apresentação ${dataBR(r.apresentacao)}`],
        ['Data do cálculo', dataBR(r.data_calculo)]], { zebra: false, colunas: { 0: { cellWidth: 42, fontStyle: 'bold', textColor: [60, 70, 85] } } });
    }
    if (r.fase === 'complementacao') {
      titulo('Saldo da complementação');
      const s = r.saldo;
      const pj = s.situacao.startsWith('sem') ? '' : ` (principal ${moeda(Math.abs(s.principal))}; juros ${moeda(Math.abs(s.juros))}${s.patronal ? `; patronais ${moeda(Math.abs(s.patronal))}` : ''})`;
      destaque(`Saldo ${s.situacao}: ${moeda(Math.abs(s.total_atualizado))}${pj}`);
      paragrafo(`Valores em ${dataBR(r.data_calculo)} (data do cálculo / do depósito). Saldo = cálculo devido - cálculo pago.`, { tam: 7.5, cor: 90 });
      const corpoS = s.quadro.map((l) => [`${l.op ? `(${l.op}) ` : ''}${l.rotulo}`, moeda(l.pago), moeda(l.devido), sinal(l.saldo)]);
      tabela(['Rubrica', r.cenarios[0].nome, r.cenarios[1].nome, 'Saldo'], corpoS, { fonte: 7.5, colunas: { 1: dir, 2: dir, 3: { ...dir, fontStyle: 'bold' } },
        didParseCell: negrito(s.quadro.map((l, i) => (l.op === '=' ? i : -1))) });
      if (r.saldo_atualizado) {
        const a = r.saldo_atualizado;
        subtitulo(`Saldo atualizado até ${dataBR(a.ate)}`);
        paragrafo(`${a.tabela_nome}; juros: ${a.juros_modelo_nome}${a.juros_efetivos?.length ? ` (${a.juros_efetivos.map((x) => `${dataBR(x.de)} a ${dataBR(x.ate)}: ${x.descricao}`).join('; ')})` : ''}.`, { tam: 7.5 });
        const la = [['Principal corrigido', sinal(a.principal)], ['Juros moratórios anteriores (corrigidos)', sinal(a.juros_anteriores)], ['Juros moratórios do novo período', sinal(a.juros_novos)],
          ['Total requisitado atualizado', sinal(a.requisitado)]];
        if (a.deducoes) la.push(['(-) Deduções legais (corrigidas)', sinal(-a.deducoes)]);
        if (a.irrf) la.push(['(-) IRRF (corrigido; recalcular no pagamento)', sinal(-a.irrf)]);
        la.push(['Líquido ao credor', sinal(a.total_pago)]);
        if (a.patronal) la.push(['(+) Contribuições patronais', sinal(a.patronal)]);
        la.push([`TOTAL (desembolso do Estado) — ${a.situacao}`, sinal(a.total_atualizado)]);
        tabela(['Rubrica', `Em ${dataBR(a.ate)}`], la, { fonte: 7.5, colunas: { 1: { ...dir, cellWidth: 45 } }, didParseCell: negrito([3, la.length - 1]) });
      }
    }
    titulo('Critérios comparados');
    paragrafo('Linhas destacadas: critérios que diferem entre os cenários.', { tam: 7.5, cor: 90 });
    const crit = r.comparacao.criterios;
    tabela(['Critério', ...nomes], crit.map((c) => [c.rotulo, ...c.valores]), {
      fonte: nc > 3 ? 6.5 : 7.2, colunas: { 0: { cellWidth: 28, fontStyle: 'bold' } },
      didParseCell: (d) => { if (d.section === 'body' && crit[d.row.index]?.diferente) d.cell.styles.fillColor = AMARELO; }
    });
    titulo('Valores comparados');
    const cab = ['Rubrica', ...nomes.map((nm, i) => (i ? `${nm} (dif.)` : nm))];
    const celula = (l, i) => (i ? `${moeda(l.valores[i])}\n${sinal(l.diferencas[i])}${l.percentuais[i] != null ? ` (${n(l.percentuais[i], 2)}%)` : ''}` : moeda(l.valores[0]));
    const colsNum = Object.fromEntries(nomes.map((_, i) => [i + 1, dir]));
    const tot = r.comparacao.totais;
    tabela(cab, tot.map((l) => [l.rotulo, ...nomes.map((_, i) => celula(l, i))]), { fonte: nc > 3 ? 6.5 : 7.2, colunas: colsNum,
      didParseCell: negrito(tot.map((l, i) => (l.destaque ? i : -1))) });
    if (r.fase === 'simulacao' && r.comparacao.verbas.length > 1) {
      subtitulo('Por verba (total atualizado)');
      tabela(['Verba', 'Período', ...nomes], r.comparacao.verbas.map((l) => [l.rotulo, l.periodo, ...nomes.map((_, i) => celula(l, i))]), { fonte: nc > 3 ? 6.2 : 7, colunas: Object.fromEntries(nomes.map((_, i) => [i + 2, dir])) });
    }
    if (r.fase === 'complementacao') {
      subtitulo('Conta requisitada, por rubrica (total atualizado)');
      tabela(['Rubrica', nomes[0], nomes[1], 'Diferença'], r.comparacao.rubricas.map((l) => [l.rotulo + (l.presenca.every(Boolean) ? '' : ' (só em um cálculo)'),
        l.presenca[0] ? moeda(l.valores[0]) : '—', l.presenca[1] ? moeda(l.valores[1]) : '—', sinal(l.diferencas[1])]), { fonte: 7.2, colunas: { 1: dir, 2: dir, 3: dir } });
    }
    if (r.avisos.length) { titulo('Observações'); for (const a of r.avisos) paragrafo(a, { marcador: true, recuo: 1 }); }
    // Cada cenário
    rs.forEach((x, i) => {
      doc.addPage(); y = M + 6;
      titulo(`${nomes[i]}`);
      blocoParametros(x);
      if (detalhado) for (const p of x.periodos) paragrafo(p, { marcador: true, recuo: 1, tam: 7.5 });
      if (x.fase === 'pre') {
        if (x.grupos.some((g) => g.valor_original !== 0)) { subtitulo('Verbas'); tabelaVerbas(x, 7); }
        if (x.contribuicoes.length) blocoContribuicoes(x, false);
        blocoResumoPre(x);
      } else {
        subtitulo('Conta atualizada'); blocoContaPos(x);
        if (detalhado) { subtitulo('Atualização mês a mês da conta requisitada'); memoria(x.detalhe, x.creditos.reduce((s, c) => s + (c.tipo === 'juros' ? 0 : c.valor_original), 0)); }
      }
    });
  }

  // ------------------------------------------------------------------ COMPARAÇÃO COM O EXEQUENTE
  if (r.fase === 'comparacao') {
    titulo('Parâmetros do cálculo da calculadora'); blocoParametros(r.nosso);
    const g = r.geral;
    if (g.excesso != null) {
      const txt = g.excesso > 0.004 ? `Excesso de execução: ${moeda(g.excesso)} (${n(g.excesso_pct, 2)}% acima do valor devido)`
        : g.excesso < -0.004 ? `Conta do exequente inferior à da calculadora em ${moeda(-g.excesso)}` : 'Conta do exequente igual à da calculadora';
      destaque(`${txt}. Calculadora: ${moeda(g.nosso)} · exequente: ${moeda(g.exequente)}`, g.excesso > 0.004 ? DEST : AMARELO, { tam: 9.5 });
    }
    if (r.exequente_fls) paragrafo(`Conta do exequente: fls. ${r.exequente_fls}.`, { tam: 7.5 });
    titulo('Diferenças por credor');
    const corpo = r.linhas.map((l) => [l.nome, l.nosso.total != null ? n(l.nosso.total, 2) : '—', l.exequente.total != null ? n(l.exequente.total, 2) : '—',
      l.diferenca.total != null ? sinal(l.diferenca.total) : '—', l.excesso_pct != null ? `${n(l.excesso_pct, 2)}%` : '—']);
    const t = r.totais;
    corpo.push(['Total', n(t.total.nosso ?? 0, 2), t.total.exequente != null ? n(t.total.exequente, 2) : '—', t.total.diferenca != null ? sinal(t.total.diferenca) : '—', '']);
    tabela(['Credor', 'Calculadora', 'Exequente', 'Diferença (excesso)', '%'], corpo, { fonte: 7.2, colunas: { 0: { cellWidth: 60 }, 1: dir, 2: dir, 3: dir, 4: dir }, didParseCell: negrito([corpo.length - 1]) });
    titulo('Diferenças por rubrica');
    const rub = [['principal', 'Principal corrigido'], ['juros', 'Juros moratórios'], ['retencoes', 'Retenções legais'], ['total', 'Total bruto'], ['liquido', 'Líquido']];
    const corpoR = rub.map(([k, rot]) => [rot, t[k].nosso != null ? n(t[k].nosso, 2) : '—', t[k].exequente != null ? n(t[k].exequente, 2) : '—', t[k].diferenca != null ? sinal(t[k].diferenca) : '—']);
    corpoR.splice(2, 0, ['Índice total de juros (juros ÷ principal)', t.juros_pct.nosso != null ? `${n(t.juros_pct.nosso, 4)}%` : '—', t.juros_pct.exequente != null ? `${n(t.juros_pct.exequente, 4)}%` : '—',
      t.juros_pct.nosso != null && t.juros_pct.exequente != null ? `${n(t.juros_pct.exequente - t.juros_pct.nosso, 4)} p.p.` : '—']);
    for (const a of r.acessorios) corpoR.push([a.rotulo, n(a.nosso, 2), a.exequente != null ? n(a.exequente, 2) : '—', a.diferenca != null ? sinal(a.diferenca) : '—']);
    tabela(['Rubrica', 'Calculadora', 'Exequente', 'Diferença'], corpoR, { fonte: 7.5, colunas: { 1: dir, 2: dir, 3: dir } });
    if (r.linhas.length > 1 || detalhado) {
      for (const l of r.linhas) {
        subtitulo(`${l.nome}`);
        const lin = [['Principal corrigido', 'principal'], ['Juros moratórios', 'juros'], ['Índice total de juros', 'juros_pct'], ['Retenções', 'retencoes'], ['Total bruto', 'total'], ['Líquido', 'liquido']]
          .map(([rot, k]) => (k === 'juros_pct' ? [rot, l.nosso[k] != null ? `${n(l.nosso[k], 4)}%` : '—', l.exequente[k] != null ? `${n(l.exequente[k], 4)}%` : '—', l.diferenca[k] != null ? `${n(l.diferenca[k], 4)} p.p.` : '—']
            : [rot, l.nosso[k] != null ? n(l.nosso[k], 2) : '—', l.exequente[k] != null ? n(l.exequente[k], 2) : '—', l.diferenca[k] != null ? sinal(l.diferenca[k]) : '—']));
        tabela(['Rubrica', 'Calculadora', 'Exequente', 'Diferença'], lin, { fonte: 7.2, colunas: { 1: dir, 2: dir, 3: dir } });
        if (l.verbas.length) {
          tabela(['Competência', 'Principal (calc.)', 'Principal (exeq.)', 'Juros % (calc.)', 'Juros % (exeq.)', 'Total (calc.)', 'Total (exeq.)', 'Diferença'],
            l.verbas.map((v) => [v.rotulo, v.nosso.principal != null ? n(v.nosso.principal, 2) : '—', v.exequente.principal != null ? n(v.exequente.principal, 2) : '—',
              v.nosso.juros_pct != null ? n(v.nosso.juros_pct, 4) : '—', v.exequente.juros_pct != null ? n(v.exequente.juros_pct, 4) : '—',
              v.nosso.total != null ? n(v.nosso.total, 2) : '—', v.exequente.total != null ? n(v.exequente.total, 2) : '—', v.diferenca.total != null ? sinal(v.diferenca.total) : '—']),
            { fonte: 6.4, colunas: { 1: dir, 2: dir, 3: dir, 4: dir, 5: dir, 6: dir, 7: dir } });
        }
      }
    }
    if (r.avisos.length) { titulo('Observações'); for (const a of r.avisos) paragrafo(a, { marcador: true, recuo: 1 }); }
    if (detalhado) {
      const lista = r.nosso.multi ? r.nosso.credores : [{ nome: null, resultado: r.nosso }];
      doc.addPage(); y = M + 6; titulo('Cálculo da calculadora');
      for (const c of lista) { if (c.nome) subtitulo(`Credor: ${c.nome}`); quadroVerbas(c.resultado); }
      const base = lista[0].resultado;
      if (base.tabela_indices?.length) { titulo('Índices e juros mês a mês'); anexoMensal(base); }
    }
  }

  // ------------------------------------------------------------------ ESTORNO
  if (r.fase === 'estorno') {
    titulo('Parâmetros'); blocoParametros(r);
    if (detalhado) blocoCriterios(r);
    const irs = r.itens.filter((x) => x.tipo === 'irpf');
    if (irs.length) {
      titulo('IRPF retido a maior (RRA)');
      for (const x of irs) {
        subtitulo(`${x.descricao}${x.fls ? ` · fls. ${x.fls}` : ''}`);
        const o = x.irrf_original, c = x.irrf_correto;
        tabela(['', 'Como retido', 'Como devido'], [
          ['Rendimento tributável (base)', moeda(x.base), moeda(x.base)], ['Número de meses (RRA)', String(x.rra_original), String(x.rra_correto)],
          ['Base mensal', moeda(o.base_mensal), moeda(c.base_mensal)], ['Alíquota / dedução mensal', `${n(o.aliquota, 1)}% / ${moeda(o.deducao_mensal)}`, `${n(c.aliquota, 1)}% / ${moeda(c.deducao_mensal)}`],
          ['Imposto', `${moeda(x.imposto_recolhido)}${x.recolhido_informado ? ' (informado)' : ''}`, moeda(x.imposto_devido)],
          [{ content: `Diferença retida a maior em ${dataBR(x.data)}`, colSpan: 2, styles: { fontStyle: 'bold' } }, moeda(x.diferenca)]
        ], { fonte: 7.5, colunas: { 1: dir, 2: dir }, didParseCell: negrito([5]) });
        paragrafo(`Tabela mensal do IR vigente desde ${mesBR(o.tabela_desde)} (mês da retenção: ${mesBR(x.data.slice(0, 7))}).`, { tam: 7, cor: 90 });
      }
    }
    titulo('Atualização dos valores a restituir');
    const corpo = r.itens.map((x) => [`${x.descricao}${x.tipo === 'contribuicao' && x.fls ? ` · fls. ${x.fls}` : ''}`, dataBR(x.data), moeda(x.diferenca), moeda(x.principal), x.juros_adicionados ? moeda(x.juros_adicionados) : '—', moeda(x.total)]);
    corpo.push(['TOTAL A RESTITUIR', '', moeda(r.totais.original), '', r.totais.juros ? moeda(r.totais.juros) : '—', moeda(r.totais.total)]);
    tabela(['Valor', 'Data-base', 'Original', 'Corrigido', 'Juros', 'Atualizado'], corpo, { fonte: 7.5, colunas: { 2: dir, 3: dir, 4: dir, 5: dir }, didParseCell: negrito([corpo.length - 1]) });
    destaque(`Total a restituir em ${dataBR(r.data_calculo)}: ${moeda(r.totais.total)}`);
    if (r.avisos.length) { titulo('Observações'); for (const a of r.avisos) paragrafo(a, { marcador: true, recuo: 1 }); }
    if (detalhado) { const sec = cabecalhoMemoria(); r.itens.forEach((it, k) => itemMemoria(sec, k + 1, it, { semJuros: !it.juros_desde })); }
  }

  const rodape = { pre: 'pré-requisitorial', pos: 'pós-requisitorial', simulacao: 'simulação (pré-requisitorial)', complementacao: 'complementação (pós-requisitorial)', estorno: 'estorno de IRPF e contribuições', comparacao: 'comparação com o exequente' }[r.fase];
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...CINZA);
    if (i > 1) doc.text(`${tit} · ${rodape} · data do cálculo ${dataBR(r.data_calculo)}`, M, M);
    doc.setDrawColor(214, 219, 226); doc.line(M, alt - 11, larg - M, alt - 11);
    doc.text(`Calculadora de Débitos da Fazenda Pública · CEFAP · motor v${r.versao}${r.codigo ? ` · verificação ${r.codigo.codigo}` : ''} · cálculo estimativo, sujeito a conferência`, M, alt - 7);
    doc.text(`Página ${i} de ${total}`, larg - M, alt - 7, { align: 'right' });
  }
  return doc.output('arraybuffer');
}

// ---------------------------------------------------------------------------------------------
// Informativo pós-requisitorial no formato dos demonstrativos de pagamento do sistema de requisitórios
// gerarInformativo(inf, jsPDF, { geradoEm, qrcode, qrTexto }) -> ArrayBuffer (inf = informativoPos(...))
// ---------------------------------------------------------------------------------------------
export function gerarInformativo(inf, JsPDF, { geradoEm = new Date(), qrcode = null, qrTexto = null } = {}) {
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const larg = doc.internal.pageSize.getWidth(), alt = doc.internal.pageSize.getHeight();
  const lista = inf.multi ? inf.credores.map((c) => ({ ...c.informativo, credor: c.informativo.credor ?? c.nome })) : [inf];
  const v2 = (x) => (x == null ? '' : n(x, 2));
  const dir = { halign: 'right' };
  let y = M;
  const espaco = (h) => { if (y + h > alt - 18) { doc.addPage(); y = M + 4; } };
  const linhaTxt = (rot, val, { x = M, w = 48, tam = 8.2 } = {}) => {
    doc.setFontSize(tam); doc.setFont('helvetica', 'bold'); doc.setTextColor(40); doc.text(limpar(rot), x, y + 3.2);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(20);
    const ls = doc.splitTextToSize(limpar(val ?? ''), larg - M - x - w); doc.text(ls, x + w, y + 3.2); y += Math.max(1, ls.length) * 3.6 + 0.6;
  };
  const tituloSecao = (txt) => {
    espaco(16); doc.setFillColor(...FUNDO); doc.rect(M, y, larg - 2 * M, 6, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(20); doc.text(limpar(txt), M + 1.5, y + 4.2); y += 7.5;
  };
  const tab = (head, body, colunas, destaques = []) => {
    doc.autoTable({ startY: y, head: head ? [head] : undefined, body, theme: 'plain', margin: { left: M, right: M, top: M + 4, bottom: 18 },
      styles: { font: 'helvetica', fontSize: 7.8, cellPadding: { top: 0.7, bottom: 0.7, left: 1.2, right: 1.2 }, textColor: 20 },
      headStyles: { fontStyle: 'bold', textColor: 60, lineWidth: { bottom: 0.2 }, lineColor: [160, 160, 160] },
      columnStyles: colunas, didParseCell: (d) => { if (d.section === 'body' && destaques.includes(d.row.index)) d.cell.styles.fontStyle = 'bold'; } });
    y = doc.lastAutoTable.finalY + 3;
  };
  const grupo = (t) => [{ content: t, colSpan: 6, styles: { fontStyle: 'bold', textColor: 60, cellPadding: { top: 1.6, bottom: 0.6, left: 1.2 } } }];

  lista.forEach((I, k) => {
    if (k) { doc.addPage(); y = M; }
    // Cabeçalho
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...AZUL);
    doc.text(`Informativo de pagamento${I.tipo === 'detalhado' ? ' (com atualizações)' : ''}`, M, y + 5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...CINZA);
    doc.text(`Calculadora de Débitos da Fazenda Pública · CEFAP · gerado em ${geradoEm.toLocaleDateString('pt-BR')} ${geradoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, M, y + 10);
    doc.text('No formato do demonstrativo de pagamento do sistema de requisitórios. Simulação: não substitui o demonstrativo oficial.', M, y + 14);
    if (I.codigo) {
      const lado = 18, x0 = larg - M - lado, y0 = M - 4;
      if (qrcode) { try { const q = qrcode(0, 'M'); q.addData(qrTexto || I.codigo.codigo); q.make(); const nm = q.getModuleCount(), t = lado / nm; doc.setFillColor(17, 17, 17);
        for (let a = 0; a < nm; a++) for (let b = 0; b < nm; b++) if (q.isDark(a, b)) doc.rect(x0 + b * t, y0 + a * t, t + 0.01, t + 0.01, 'F'); } catch (e) { /* sem QR */ } }
      doc.setFontSize(6.5); doc.setTextColor(...CINZA); doc.text(`Verificação: ${I.codigo.codigo}`, larg - M, y0 + lado + 3, { align: 'right' });
    }
    y += 19; doc.setDrawColor(...AZUL); doc.setLineWidth(0.4); doc.line(M, y, larg - M, y); y += 2.5;
    const id = I.identificacao || {};
    const req = I.requisitorio === 'rpv' ? 'Requisição de Pequeno Valor' : 'Precatório';
    if (id.executado) linhaTxt('Entidade devedora:', id.executado);
    linhaTxt(`${req}:`, `${I.natureza === 'tributaria' ? 'Tributário' : 'Não tributário'}${id.tipo ? ` · ${id.tipo}` : ''}`);
    linhaTxt('Ofício requisitório:', `Recebido em ${dataBR(I.apresentacao)}${I.transito_julgado ? ` (Trâns. julgado: ${dataBR(I.transito_julgado)})` : ''}`);
    if (I.credor) linhaTxt('Credor:', I.credor);
    if (id.processo || id.vara) linhaTxt('Processo de origem:', [id.processo, id.vara].filter(Boolean).join(' · '));
    if (id.pasta) linhaTxt('Pasta:', id.pasta);
    y += 1.5;
    // Parâmetros
    tituloSecao('Parâmetros para cálculo');
    tab(null, [
      ...I.indexadores.map((x) => ['Indexador:', x.nome, `${dataBR(x.de)} a ${dataBR(x.ate)}`]),
      ...I.juros.map((j) => ['Juro moratório:', `${j.regra} (principal bruto corrigido)`, `${dataBR(j.de)} a ${dataBR(j.ate)}`]),
      ...(I.periodo_suspensao ? [[`${I.periodo_suspensao.rotulo}:`, 'juros suspensos (só correção)', `${dataBR(I.periodo_suspensao.de)} a ${dataBR(I.periodo_suspensao.ate)}`]] : []),
      ...(I.teto_rpv && I.teto_rpv.teto ? [['Teto de RPV:', `${n(I.teto_rpv.ufesps, 6)} UFESPs (${I.teto_rpv.lei}) × UFESP ${I.teto_rpv.ano}`, moeda(I.teto_rpv.teto)]] : [])
    ], { 0: { cellWidth: 30, fontStyle: 'bold' }, 2: { halign: 'right', cellWidth: 42 } });
    for (const a of I.alertas || []) { espaco(10); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(168, 12, 36); const ls = doc.splitTextToSize(limpar(a), larg - 2 * M); doc.text(ls, M, y + 3); y += ls.length * 3.6 + 2; doc.setTextColor(0); }

    for (const s of I.secoes) {
      tituloSecao(`${s.titulo}${s.complementar && s.tipo === 'deposito' ? ' (complementar)' : ''} (valores em ${dataBR(s.data)} - expressos em R$)`);
      if (s.indices?.length) tab(null, s.indices.map((x) => [`Indexador: ${x.nome}`, x.indice != null ? `Índice: ${n(x.indice, 6)}` : '']), { 1: { halign: 'right' } });
      if (s.tipo === 'deposito') {
        const L = s.linhas, body = [], dest = [];
        const lin = (l) => [`${l.nome}${l.dias ? ` (${l.dias} dias)` : ''}`, v2(l.corrigido ?? l.total), v2(l.juros ?? 0), v2(l.total), v2(l.deposito), v2(l.saldo)];
        for (const l of L.creditos) body.push(lin(l));
        dest.push(body.length); body.push(['Total requisitado', v2(s.requisitado.total), v2(0), v2(s.requisitado.total), v2(s.requisitado.deposito), v2(s.requisitado.saldo)]);
        if (L.patronais.length) { body.push(grupo('Contribuições patronais')); for (const l of L.patronais) body.push(lin({ ...l, corrigido: l.total, juros: 0 })); }
        if (L.deducoes.length) { body.push(grupo('Deduções legais')); for (const l of L.deducoes) body.push(lin({ ...l, corrigido: l.total, juros: 0 })); }
        body.push(grupo('Totais'));
        dest.push(body.length); body.push(['Total a depositar', v2(s.totais.a_depositar.total), v2(0), v2(s.totais.a_depositar.total), v2(s.totais.a_depositar.deposito), v2(s.totais.a_depositar.saldo)]);
        dest.push(body.length); body.push(['Total a pagar', v2(s.totais.a_pagar.total), v2(0), v2(s.totais.a_pagar.total), v2(s.totais.a_pagar.deposito), v2(s.totais.a_pagar.saldo)]);
        tab(['', 'Valor corrigido', 'Juros adicionados', 'Total atualizado', 'Depósito', 'Saldo'], body, { 1: dir, 2: dir, 3: dir, 4: dir, 5: dir }, dest);
        if (s.estornos?.length) tab(null, s.estornos.map((x) => [`${x.nome} (a estornar)`, v2(x.total)]), { 1: dir });
        continue;
      }
      if (s.tipo === 'estorno') {
        tab(['', 'Valor'], [grupo('Deduções legais'), [`Estorno de IRRF (retido em ${dataBR(s.estorno.retencao)}: ${moeda(s.estorno.valor_retido)})`, v2(s.estorno.total)], ['Total IRRF estornado', v2(s.estorno.total)]], { 1: dir }, [2]);
        continue;
      }
      const R = s.rubricas, body = [], dest = [];
      for (const l of R.creditos) body.push([l.nome, v2(l.total)]);
      dest.push(body.length); body.push(['Total requisitado', v2(R.requisitado)]);
      if (R.patronais.length) { body.push([{ content: 'Contribuições patronais', colSpan: 2, styles: { fontStyle: 'bold', textColor: 60 } }]); for (const l of R.patronais) body.push([l.nome, v2(l.total)]); }
      if (R.deducoes.length) { body.push([{ content: 'Deduções legais', colSpan: 2, styles: { fontStyle: 'bold', textColor: 60 } }]); for (const l of R.deducoes) body.push([l.nome, v2(l.total)]); }
      if (s.estornos?.length) { for (const x of s.estornos) body.push(['Estorno de IRRF', v2(x.total)]); dest.push(body.length); body.push(['Total IRRF estornado', v2(s.estornos.reduce((a, x) => a + x.total, 0))]); }
      body.push([{ content: 'Totais', colSpan: 2, styles: { fontStyle: 'bold', textColor: 60 } }]);
      dest.push(body.length); body.push(['Total a depositar', v2(s.totais.a_depositar)]);
      dest.push(body.length); body.push(['Total a pagar', v2(s.totais.a_pagar)]);
      tab(['', s.tipo === 'conta' || s.tipo === 'renuncia' ? 'Valor requisitado' : 'Total atualizado'], body, { 1: { halign: 'right', cellWidth: 40 } }, dest);
      if (s.tipo === 'renuncia' && s.renuncia) {
        const R2 = s.renuncia, a = R2.opcoes.apj, b = R2.opcoes.tema792;
        tab(['Critério da renúncia', 'Teto', 'Crédito na data', 'Após a renúncia', 'Renunciado'],
          [['Tese da APJ (lei e UFESP da data da renúncia)', a], ['Tema 792 (lei do trânsito, UFESP da data-base)', b]].filter(([, x]) => x)
            .map(([rot, x]) => [`${rot}${(R2.criterio === 'apj') === rot.startsWith('Tese') ? ' — aplicado' : ''}`, v2(x.teto), v2(x.valor_antes), v2(x.valor_depois), v2(x.renunciado)]),
          { 1: dir, 2: dir, 3: dir, 4: dir });
      }
    }
    if (I.avisos?.length) { tituloSecao('Observações'); for (const a of I.avisos) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(50); const ls = doc.splitTextToSize(`• ${limpar(a)}`, larg - 2 * M); espaco(ls.length * 3.3 + 1); doc.text(ls, M, y + 3); y += ls.length * 3.3 + 1; } }
  });
  const tot = doc.internal.getNumberOfPages();
  for (let p = 1; p <= tot; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...CINZA);
    doc.setDrawColor(200); doc.setLineWidth(0.1); doc.line(M, alt - 12, larg - M, alt - 12);
    doc.text(`Calculadora de Débitos da Fazenda Pública · CEFAP · motor v${lista[0].versao}${lista[0].codigo ? ` · verificação ${lista[0].codigo.codigo}` : ''} · simulação`, M, alt - 8);
    doc.text(`Página ${p} de ${tot}`, larg - M, alt - 8, { align: 'right' });
  }
  return doc.output('arraybuffer');
}
