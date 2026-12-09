#!/usr/bin/env python3
"""Extrai as tabelas oficiais do TJSP (PDFs em dados/fontes) para dados/tjsp.json.

Uso: python3 dados/extrair-tjsp.py      (requer pdftotext / poppler-utils)

Gera, para cada tabela, a variação mensal "pura" (% no mês-índice M, que leva o valor de M
para M+1, já descontadas as conversões de moeda) e o mapa de conversões de moeda usado pela
própria tabela. Com isso o motor reproduz exatamente a razão F(final)/F(inicial) do TJSP.
"""
import json, re, subprocess, os

AQUI = os.path.dirname(os.path.abspath(__file__))
FONTES = os.path.join(AQUI, 'fontes')
MES = {'jan': 1, 'fev': 2, 'mar': 3, 'abr': 4, 'mai': 5, 'jun': 6, 'jul': 7, 'ago': 8, 'set': 9, 'out': 10, 'nov': 11, 'dez': 12}
MOEDAS = ['NCr$', 'NCz$', 'Cz$', 'CR$', 'Cr$', 'R$']

def texto(pdf):
    return subprocess.run(['pdftotext', '-layout', os.path.join(FONTES, pdf), '-'], capture_output=True, text=True, check=True).stdout

def num(t):
    return float(t.replace('.', '').replace(',', '.').replace('%', ''))

def prox(m):
    a, mm = map(int, m.split('-'))
    return f"{a + (mm == 12)}-{(mm % 12) + 1:02d}"

# ------------------------------------------------------------------ TabelasFP-TJSP (fatores)
COLUNAS = [
    ('inpc_ipca', 'INPC + IPCA (IPCA desde 07/2009) - Tabela Prática', 'ipca'),
    ('inpc_ipcae', 'INPC + IPCA-E (IPCA-E desde 07/2009)', 'ipcae'),
    ('ipcae_9201', 'INPC + IPCA-E (IPCA-E desde 01/1992)', 'ipcae'),
    ('fazendas_tr', 'Tabela Prática Fazendas - TR', 'tr'),
    ('modulada', 'Tabela Prática Fazendas (Antiga Modulada)', 'ipcae'),
    ('cnj303', 'Tabela Res. CNJ 303/19 - IPCA-E', 'ipcae'),
    ('ec113', 'Tabela Emenda Constitucional 113/2021', 'ipcae'),
]
linhas = {}
colunas_ref = None  # posições (fim de cada número) da última linha completa: alinham as linhas com colunas vazias
for linha in texto('TabelasFP-TJSP.pdf').splitlines():
    m = re.match(r'^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/(\d\d)\s+(.*)$', linha)
    if not m:
        continue
    yy = int(m.group(2)); ano = 1900 + yy if yy >= 64 else 2000 + yy
    mes = f"{ano}-{MES[m.group(1)]:02d}"
    resto, base = m.group(3), m.start(3)
    mm = re.search(r'(?<!\S)(' + '|'.join(re.escape(x) for x in MOEDAS) + r')(?!\S)', resto)
    if not mm:
        continue
    numeros = [(base + x.end(), x.group()) for x in re.finditer(r'\S+', resto[mm.end():]) if not re.match(r'^[a-z]{3}/\d\d$', x.group())]
    numeros = [(fim + mm.end(), t) for fim, t in numeros]
    if len(numeros) >= 8 or (len(numeros) == 7 and colunas_ref is None):
        colunas_ref = [fim for fim, _ in numeros[:8]]
        fat = [num(t) for _, t in numeros[:7]]
        linhas[mes] = {'moeda': mm.group(1), 'fatores': fat, 'selic_acum': num(numeros[7][1]) if len(numeros) > 7 else None}
        continue
    if colunas_ref is None or len(numeros) < 2:
        continue
    # linha com colunas vazias (ex.: último mês, ainda sem INPC+IPCA): cada número vai para a coluna de fim mais próximo
    fat = [None] * 7; selic = None
    for fim, t in numeros:
        c = min(range(len(colunas_ref)), key=lambda k: abs(colunas_ref[k] - fim))
        if abs(colunas_ref[c] - fim) > 4:
            continue
        if c < 7: fat[c] = num(t)
        else: selic = num(t)
    linhas[mes] = {'moeda': mm.group(1), 'fatores': fat, 'selic_acum': selic}

meses = sorted(linhas)
saida = {'fonte': 'TJSP - Tabelas de atualização monetária (TabelasFP-TJSP.pdf)', 'tabelas': {}}
for c, (nome, titulo, ext) in enumerate(COLUNAS):
    var, conv = {}, {}
    for a, b in zip(meses, meses[1:]):
        fa, fb = linhas[a]['fatores'], linhas[b]['fatores']
        if len(fa) <= c or len(fb) <= c or not fa[c] or not fb[c]:
            continue
        r = fb[c] / fa[c]
        if r < 0.01:  # conversão de moeda embutida na tabela
            d = 2750 if a == '1994-06' else 1000  # CR$ -> R$ (07/1994); demais: divisão por mil
            conv[a] = d
            r *= d
        var[a] = round((r - 1) * 100, 10)
    ult = max(var)
    saida['tabelas'][nome] = {'titulo': titulo, 'inicio': min(var), 'fim': ult, 'extensao': ext,
                              'var': var, 'conv': conv,
                              'fatores_amostra': {m: linhas[m]['fatores'][c] for m in meses if len(linhas[m]['fatores']) > c and linhas[m]['fatores'][c]}}
saida['selic_acumulada'] = {m: linhas[m]['selic_acum'] for m in meses if linhas[m]['selic_acum'] is not None}

# ------------------------------------------------------------------ tabelas mensais (IPCA, IPCA-E, UFESP)
def mensal(pdf):
    out = {}
    for linha in texto(pdf).splitlines():
        m = re.match(r'^\s+(\d{4})\s+(.*)$', linha)
        if not m:
            continue
        ano = int(m.group(1))
        vals = [t for t in m.group(2).split() if re.match(r'^(-?[\d\.]+,\d+%?|\*\*\*)$', t)]
        for k, t in enumerate(vals[:12]):
            if t != '***':
                out[f"{ano}-{k + 1:02d}"] = num(t)
    return out

saida['ipca_tjsp'] = mensal('TabelaIPCA.pdf')
saida['ipcae_tjsp'] = mensal('Tabela-IPCA-E.pdf')
uf = mensal('Tabela-UFESP.pdf')
# UFESP: valores por mês (na moeda da época); variação pura com as conversões de moeda
uvar, uconv = {}, {}
CONV_GLOBAL = {'1967-01': 1000, '1986-02': 1000, '1988-12': 1000, '1993-07': 1000, '1994-06': 2750}
for a in sorted(uf):
    b = prox(a)
    if b in uf:
        d = CONV_GLOBAL.get(a, 1)
        if d != 1:
            uconv[a] = d
        uvar[a] = round((uf[b] * d / uf[a] - 1) * 100, 10)
saida['ufesp'] = {'titulo': 'UFESP', 'valores': uf, 'var': uvar, 'conv': uconv, 'inicio': min(uvar), 'fim': max(uvar)}

json.dump(saida, open(os.path.join(AQUI, 'tjsp.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
for n, t in saida['tabelas'].items():
    print(f"{n:12s} {t['inicio']} a {t['fim']}  conversões {t['conv']}")
print('UFESP', saida['ufesp']['inicio'], saida['ufesp']['fim'], 'IPCA-E TJSP', min(saida['ipcae_tjsp']), max(saida['ipcae_tjsp']))
