# FANATIC Arena 2.0

Plataforma de esports da **eQuipeFANATIC** em HTML, CSS e JavaScript puro (sem build, sem dependências).

## Como executar

- Abra `index.html` diretamente no navegador, **ou**
- Sirva a pasta com qualquer servidor estático, por exemplo:
  - `npx serve .` (Node)
  - `python -m http.server 8137` (Python)
  - IIS / Nginx / Apache / Cloudflare Pages

> Recomendado servir por HTTP: algumas APIs do navegador (ex.: áudio do Bingo) pedem uma origem `http(s)`.

## Estrutura

```
index.html
assets/
  css/   tokens.css, base.css, components.css, layout.css, pages.css
  js/    icons.js, data.js, ui.js, views.js, app.js
  img/   logo FANATIC, logo REET, banners e artes
```

Ordem dos scripts: `icons.js` → `data.js` → `ui.js` → `views.js` → `app.js`.

## O que tem no protótipo

- Início, Temporada, Brasileirão (ativável no ADM), Roleta, Premiações, Loja, Sorteios, Bingo, Área do Membro, Área do Auxiliar e Painel ADM.
- Painel ADM com edição de contas, jogadores, partidas (prints), Loja, Sorteios, Bingo, Premiações, Temporada, Conquistas e Logs.
- Bingo com cartelas 75 bolas, vitória só com cartela cheia, marcação manual, pedido de BINGO com conferência automática e globo animado.
- Envio de prints de partida com leitura simulada, validação, pontos por posição e FANATIC Gold.

## Dados e limitações

- **Sem backend:** todo o estado fica no `localStorage` do navegador de cada visitante (`fanaticArenaV2.state`). Não há dados compartilhados entre pessoas ou dispositivos.
- A sessão de demonstração usa o gate de login com a senha **`fanatic`** (não é uma credencial real; autenticação de verdade exige servidor).
- Leitura real dos prints (OCR/IA de visão), sorteio do Bingo no servidor e contas entre dispositivos precisam de backend.
- Nenhuma configuração, arquivo ou código do projeto antigo foi importado.

## Publicação

- **Hospedagem oficial:** Vercel — `https://arena-fanatic.vercel.app`
- Repositório: `github.com/equipefanatic/fanatic-arena-v2` (branch `main`)
- Configuração no Vercel: Framework `Other`, sem build command, output directory na raiz `.`
- Qualquer push na `main` publica automaticamente no Vercel.
- Depois de publicar, configure as abas e os dados no **Painel ADM** do domínio.
