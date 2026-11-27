# Publicar a calculadora num site

A página `web/calculadora.html` é um arquivo único e estático: o motor, as tabelas do TJSP e os índices vão dentro
dele, e o cálculo roda no navegador de quem usa. Não há servidor, banco de dados nem cadastro; nada do que o usuário
digita sai do computador dele. Por isso, qualquer hospedagem de arquivos estáticos serve.

## Caminhos

| Caminho | Custo | Esforço | Observações |
|---|---|---|---|
| Link do artifact no Claude | nenhum | nenhum | Já está público para quem tiver o link; atualizado a cada nova versão publicada aqui. |
| GitHub Pages | gratuito | baixo | Endereço `https://<usuário>.github.io/<repositório>/`; com os workflows deste pacote, os índices se atualizam sozinhos todo mês. |
| Netlify / Vercel / Cloudflare Pages | gratuito (plano básico) | muito baixo | Arrastar a pasta com `index.html` (cópia de `calculadora.html`) no painel; domínio próprio opcional. |
| Servidor próprio ou intranet | o do servidor | baixo | Copiar `calculadora.html` como `index.html` para a pasta pública do servidor web. |

## GitHub Pages, passo a passo

1. Criar um repositório no GitHub e enviar o conteúdo deste pacote (sem `node_modules`).
2. Em **Settings → Pages**, escolher **Source: GitHub Actions**.
3. Em **Settings → Actions → General**, permitir "Read and write permissions" (para o commit mensal dos índices).
4. Rodar o workflow **Publicar no GitHub Pages** (aba Actions → Run workflow). O endereço aparece no resumo da execução.
5. Todo dia 12, **Atualizar índices** baixa as séries do Banco Central, roda os testes, regenera a página e a publica de novo.
   As tabelas do TJSP (`dados/tjsp.json`) continuam a ser reextraídas à mão quando o tribunal publicar novos fatores
   (`python3 dados/extrair-tjsp.py`).

## Relatar problema

O botão **Relatar problema** (no alto, à direita, e no rodapé) baixa o arquivo de cálculos salvos e o demonstrativo
detalhado do cálculo atual e abre um e-mail preenchido (descrição, versão, código de verificação, tabela, data). O
usuário anexa os arquivos baixados e, se houver, o cálculo de comparação. O destinatário fica em `web/config.json`
(`contato_email`); a página o guarda codificado, para dificultar a coleta por robôs, mas ele continua público.
Como o site é estático, não há envio automático de anexos: um e-mail (mailto) não aceita arquivos.

## Cuidados

- **Índices**: sem a atualização mensal, a página não calcula datas posteriores ao último mês da base (ela avisa).
- **Dependências externas**: os demonstrativos usam jsPDF, jsPDF-AutoTable e qrcode-generator (cdnjs) e a fonte Roboto
  (Google Fonts). Em intranet sem internet, é preciso baixar esses três scripts, servi-los ao lado da página e trocar os
  endereços em `web/template.html`; sem a fonte, o navegador usa a do sistema.
- **Identidade e avisos**: a página já traz "cálculo estimativo, sujeito a conferência" e o informativo traz "simulação:
  não substitui o demonstrativo oficial". Num site aberto, convém uma página "Sobre" com o responsável, a versão do motor e
  a data dos índices. Não usar nome ou marca de órgão público sem autorização.
- **Privacidade**: como nada é enviado a servidor, não há tratamento de dados pessoais pelo site; os arquivos salvos ficam
  só no computador do usuário. Se for incluído contador de acessos ou analytics, isso muda e deve ser informado.
- **Versão**: cada demonstrativo traz a versão do motor e o código de verificação; ao publicar versão nova, o mesmo cálculo
  pode gerar outro código. Guardar as versões publicadas (tags no GitHub) permite reproduzir demonstrativos antigos.
