# Auditoria — FANATIC Arena 2.0 × Manual Funcional Master

> **Tipo:** auditoria somente leitura (nenhum arquivo existente foi alterado).
> **Base analisada:** `index.html`, `assets/css/*` (5 arquivos), `assets/js/*` (5 arquivos), `assets/img/*`.
> **Data:** 21/12/2026.
> **Legenda de status**
> - ✅ **Funcional (no protótipo)** — interação real e estado persistido, porém apenas no navegador (sem servidor/banco).
> - 🟡 **Parcial** — parte funcional e/ou estrutura visual pronta, mas faltam regras, gestão ou dados reais.
> - ⭕ **Ausente** — não existe no projeto.
> - ⚠️ **Divergente** — existe, mas a regra atual difere do Manual e precisa de decisão do Master.

---

## 1. Diagnóstico executivo

1. **O projeto atual é um protótipo front-end estático e sofisticado.** Não há back-end, banco de dados, API, autenticação real, sessão, perfis de acesso nem validação de servidor. Tudo roda em HTML + CSS + JavaScript puro sobre `file://` ou qualquer hospedagem estática.
2. **Os "dados reais" de hoje são mock:** `assets/js/data.js` (314 linhas) concentra usuário, ranking, temporada, Brasileirão, loja, sorteios, notificações, logs etc. O estado mutável (saldo FG, giros, compras, bilhetes, chamados, conquistas) vive em `localStorage` na chave `fanaticArenaV2.state`, **por navegador**.
3. **Consequência direta:** dois membros em dispositivos diferentes não compartilham nada; não existe login; qualquer visitante acessa o Painel ADM; o saldo oficial de FG não é controlado por banco; sorteios são decididos no cliente (`Math.random()`); o histórico de FG é truncado em 40 lançamentos (`addLedger`).
4. **A FASE 1 do Manual (Fundação: cadastro, login, perfis, permissões, banco de dados) está inteiramente ausente.** Sem ela, nenhum módulo consegue cumprir as regras de segurança e integridade (§20).
5. **A estrutura visual, a navegação, os componentes e a responsividade estão prontos e devem ser preservados.** 11 das 12 áreas do Manual já têm tela (falta apenas **Bingo**). Vários fluxos já têm lógica de cliente que pode ser reaproveitada como camada de interface quando houver back-end.
6. **Existem regras e valores no protótipo que divergem do Manual** (bônus de 150 FG em vez de 0,5 FG; roleta com custo de 15 FG e prêmios em FG em vez de giros conquistados e prêmios Cash/FPSPRO/REET; bilhetes de sorteio a 10/20/25 FG em vez de 0,25 FG por número; moeda "Gold" que não existe no Manual; "Como pontuar" inventado). Precisam de decisão do Master antes de qualquer implementação (§10 deste documento).

---

## 2. Inventário técnico

| Arquivo | Papel | Observação para o Manual |
|---|---|---|
| `index.html` | Casca fixa: topbar, nav, sidebars, `#view`, `#modalRoot`, `#toastRegion` | Sem tela de login/cadastro; usuário sempre logado como `GhostSniper` |
| `assets/css/tokens.css` | Paleta, fontes, espaçamentos, z-index, breakpoint de 1500px | OK, preservar |
| `assets/css/base.css` | Reset, tipografia, animações, `prefers-reduced-motion` | OK |
| `assets/css/components.css` | Botões, cards, badges, tabelas, modais, toasts, dropdowns | OK |
| `assets/css/layout.css` | Topbar, shell 3 colunas, sidebars, gaveta, responsivo (1180/900/768/640/560/400) | OK |
| `assets/css/pages.css` | Estilos por página | OK |
| `assets/js/icons.js` | ~60 ícones SVG | OK |
| `assets/js/data.js` | **Todos os dados mock** | Deve virar seed do banco, não fonte de verdade |
| `assets/js/ui.js` | Helpers de UI (formatação, contagem, progresso, tabela de ranking, conquistas) | `fmt` usa `Intl.NumberFormat` inteiro — não formata frações de 0,25 FG |
| `assets/js/views.js` | 11 views (`inicio`, `temporada`, `partidas`, `brasileirao`, `roleta`, `premiacoes`, `loja`, `sorteios`, `membro`, `auxiliar`, `adm`) | Só leitura de `FANATIC_DATA` + estado local |
| `assets/js/app.js` | Estado, roteador hash, layout, modais, ações | Sem API/rede; `localStorage` é o "banco" |

**Estado persistido hoje (`fanaticArenaV2.state`):** `fg`, `gold`, `lastBonusDate`, `bonusStreak`, `goldDoubleUntil`, `wheelRotation`, `bonusSpins`, `spins`, `ledger` (máx. 40), `claimedAchievements`, `ownedItems`, `tickets`, `joinedRooms`, `customRooms`, `storeSales`, `auxTickets`, `auxReports`, `readNotifications`, `rankingSort`, `admTab`, `profile`, `deadlines`.

**Mecanismo de demonstração importante:** `loadState()` recria os prazos (`resetDeadlines`) quando a temporada está a menos de 1h de acabar, com duração fixa de ~12 dias restantes. Ou seja, **a temporada nunca encerra de fato** — é um recurso de demo que precisará ser substituído pelo encerramento real.

---

## 3. Resumo por módulo do Manual

| # | Módulo / Seção do Manual | Status | Existe hoje | Lacuna principal |
|---|---|---|---|---|
| — | §2 Cadastro, login e contas | ⭕ | Nada (usuário fixo `GhostSniper`) | Contas, senha, sessão, duplicidade, status, renomeação |
| — | §20 Segurança e integridade | ⭕ | Validações simples no cliente | Tudo precisa migrar para o servidor |
| 1 | §3 Início | 🟡 | Tela completa, bonita e responsiva; bônus, saldo, notificações, Gold em Dobro e meta reagem a ações locais | Quase todos os números são mock; sem auxiliares/membros online reais; sem promoções da loja na home |
| 2 | §4 Temporada | 🟡 | Página completa, contagem funcional, pódio, ranking ordenável, prêmios por colocação | Status fixo "Ativa"; sem CRUD do Master; sem histórico de temporadas; ranking sem kills/mortes/assistências/KD/derrotas/patente/variação; sem encerramento/consolidação |
| 3 | §5 Partidas (print) | ⭕ / 🟡 | Tela de **salas** (filtros, entrar/sair com FG, criar sala — ideia própria) + histórico mock | Não existe envio de print, TAG, prazo de 1h, código da partida, duplicidade, aprovação/recusa nem atualização de ranking/FG |
| 4 | §6 FG | 🟡 ⚠️ | Saldo, créditos/débitos, extrato de 8 lançamentos | Tabela de FG por posição (1 FG / 0,25 FG) não aplicada; sem decimais; extrato truncado em 40; sem filtros/categorias; sem visão do admin |
| 5 | §7 Bônus diário | 🟡 ⚠️ | Resgate, sequência de 7 dias, registro no extrato, bloqueio "hoje" | Valor 150 FG (Manual: 0,5 FG); janela por dia civil (Manual: 24h); sem contador até liberar; sem configuração pelo Master |
| 6 | §8 Ranking e Brasileirão | 🟡 | Ranking top 10 ordenável; Brasileirão completo (tabela, jogos, resultados, artilharia) | Tudo mock; ranking não deriva de partidas; Brasileirão sem regras definidas, sem participantes/gestão |
| 7 | §9 Roleta FANATIC | 🟡 ⚠️ | Giro funcional no cliente, 8 prêmios em FG com pesos, animação coerente com o resultado, modal, histórico, Gold em Dobro, giro bônus | Modelo divergente: giro pago com 15 FG vs giros concedidos; prêmios FG vs Cash/FPSPRO/REET; sem CRUD de prêmios/probabilidades; sem sorteio no servidor |
| 8 | §10 Premiações | 🟡 | Conquistas com resgate em FG (8), vitrine da temporada, quadro de medalhas, faixas de premiação | Não é o painel central de prêmios do Manual (roleta, Master, compras, eventos, sorteios, resgates) com status de entrega |
| 9 | §11 Loja FANATIC | 🟡 ⚠️ | 12 produtos, 5 categorias, compra com confirmação, débito FG/Gold, pacotes creditam FG, "Meus itens", contador da meta, extrato | Sem estoque, entrega, prazo de 1h, cancelamento/devolução; catálogo diferente do Manual; sem CRUD do admin; Gold em Dobro auto-ativável pelo usuário; meta sem recompensa |
| 10 | §12 Bingo FANATIC | ⭕ | Nada | Módulo inteiro |
| 11 | §13 Sorteios | 🟡 ⚠️ | 4 sorteios, bilhete grátis (1/conta), bilhetes pagos com FG, contadores, "meus bilhetes", ganhadores mock | Preço 0,25 FG por número e números aleatórios; sorteio real com animação de ~10s; CRUD/administração; atomicidade |
| 12 | §14 Área do Membro | 🟡 | Perfil, edição de nick/equipe (local), estatísticas mock, extrato, itens, conquistas | Estatísticas e posição reais, partidas enviadas/aprovadas/recusadas, giros, sorteios inscritos, cartelas de bingo, compras/prêmios |
| 13 | §15 Área do Auxiliar | 🟡 | Fila de chamados (assumir/resolver), denúncias (advertir/arquivar) — estado local | Sem permissões, sem membros/recrutamento/partidas pendentes/eventos; ações não afetam membros reais nem geram auditoria |
| 14 | §16 Painel Master/ADM | 🟡 | Abas Visão geral / Usuários / Logs; gráficos e tabelas mock; modal de usuário somente leitura | Nenhuma função de gestão; sem permissões; sem auditoria real |
| 15 | §17 Notificações | 🟡 | 5 notificações estáticas, sino com contador, marcar lida/todas, navegação ao clicar | Sem geração automática por eventos; sem paginação 10+10; sem retenção de 24h; sem push |
| 16 | §18 Recrutamento e cargos | ⭕ | Nada | Registro de recrutamento, giro por recrutamento, promoção/rebaixamento/permissões, histórico |
| 17 | §19 Membros online | ⭕ | Apenas números/status mock | Monitor de atividade real |

**Totais:** 0 módulos 100% conforme o Manual; 10 módulos parciais (9 com regras divergentes); 5 blocos ausentes (Bingo, contas/login, permissões, recrutamento/cargos, segurança de servidor) — além de notificações automáticas e monitor online.

---

## 4. Detalhamento por módulo

### 4.1 Fundação — Cadastro, Login, Contas (§2), Segurança (§20)
**Existe:** perfil único mock em `data.js` (`GhostSniper`, plano Premium, nível 42, XP 6840/9000, equipe FANATIC ELITE, desde Mar 2025, e-mail fixo). `renderLeft`/`renderHeaderBits` mostram esse usuário. "Editar perfil" altera `nick` e `team` em `S.profile` (rótulo "Demonstração"). "Sair" apenas exibe um toast.
**Lacunas:** cadastro (nick PB, senha, data, auxiliar responsável, patente, status, histórico); login/logout reais; sessão segura; nick único; aprovação/bloqueio/status pelo admin; renomeação administrativa com migração de histórico; perfis de acesso (Membro/Auxiliar/Master); auditoria; validação de saldo, estoque, duplicidade e permissões no servidor.

### 4.2 Início (§3)
**Existe e funciona localmente:** bônus diário (resgate, sequência, bloqueio), saldo FG, Gold em Dobro (ativação/expiração/contador), meta da loja (avança com compras), notificações (leitura), pódio/ranking/últimas partidas (mock), eventos (2 cartões estáticos), parceiros (4 estáticos), status da arena (mock), atalhos.
**Lacunas:** todos os números "gerais" são mock e não mudam com ações; "informações dos auxiliares" não existe como bloco na home (só a página do Auxiliar); "membros online" é número fixo; "promoções da loja" não aparecem na home (só o banner de Gold em Dobro na Loja).

### 4.3 Temporada (§4)
**Existe:** `viewTemporada` com overview, contagem regressiva real (com base em `deadlines`), barra de progresso, pódio top 3, ranking com ordenação por Pontos/Vitórias/FG, "Premiações da Temporada" (4 faixas), "Como pontuar" (Vitória +150, Abate +15, Top 1 +80, Participação +20 — regra criada no protótipo), botão "Jogar agora".
**Lacunas:** status Em breve/Ativa/Encerrada (hoje é badge fixo "Ativa"); criar/editar/iniciar/pausar/encerrar (Master); nome/descrição/datas configuráveis; histórico de temporadas anteriores; encerramento com consolidação, pódio final, premiações registradas e preservação; ranking com patente, kills, mortes, assistências, KD, vitórias, derrotas, FG e variação de posição; "Atualizado em" baseado no horário do envio do print; atualização automática por aprovação de partidas.
**Atenção:** o protótipo **reinicia os prazos** quando a temporada expira (recurso de demo) — incompatível com encerramento real.

### 4.4 Partidas (§5)
**Existe (ideia própria a preservar):** salas em `D.matchRooms` + salas criadas pelo membro (`S.customRooms`), filtros por status, contagem regressiva, entrar/sair com taxa em FG, reembolso e registro no extrato, "Assistir ao vivo" (toast), tabela "Suas últimas partidas" (mock).
**Lacunas (núcleo do Manual):** envio de print (upload), validação de TAG FANATIC/FNTC, conferência do nick cadastrado, prazo de 1 hora, código da partida, bloqueio de reutilização/duplicidade com exibição de quem enviou/código/data-hora, fila de aprovação para Auxiliar/Master, aprovar/recusar com responsável/motivo/data/hora, atualização automática de vitórias/derrotas/kills/mortes/assistências/KD/ranking/FG/histórico, FG por posição (1º = 1 FG; 2º–8º = 0,25 FG), derrota = 0 FG sem desconto.

### 4.5 FG (§6)
**Existe:** `S.fg`, débito/crédito com checagem simples de saldo, `addLedger(tipo, rótulo, valor, moeda)`, exibição do extrato na Área do Membro (8 últimos) e histórico da roleta.
**Lacunas/divergências:** não aplica a tabela do Manual; saldo tratado como inteiro (não suporta 0,25); `ledger` limitado a 40 itens (perde histórico); sem separação por "recebido / gasto / devolvido / por partidas / por bônus / por eventos"; sem "histórico de compras" dedicado; sem filtros nem data/hora completa na interface; sem visão administrativa completa; sem moeda única (o protótipo tem FG + "Gold", que não existe no Manual).

### 4.6 Bônus diário (§7)
**Existe:** resgate com crédito no saldo e no extrato, sequência visual de 7 dias, bloqueio por dia (`isSameDay`), liberação na virada do dia (tick), valor dobrado com Gold em Dobro ativo.
**Lacunas/divergências:** valor 150 FG (Manual: **0,5 FG**); janela por dia civil em vez de **24 horas**; não exibe contagem regressiva até o próximo resgate; valor não é configurável pelo Master; sem proteção contra resgate simultâneo em dois dispositivos (porque não há servidor).

### 4.7 Ranking e Brasileirão (§8)
**Ranking:** `D.ranking` (10 membros) com pontos, partidas, vitórias, FG; tabela e pódio reutilizados em Início, Temporada, Premiações e ADM. **Lacunas:** todos os campos exigidos pelo Manual, atualização por partidas aprovadas, histórico e evolução de posição.
**Brasileirão:** página completa e bonita, 100% estática (`D.league`): 8 equipes (P, J, V, SG), zona de classificação, próximos confrontos, resultados, artilharia. **Lacunas:** regras de classificação/pontuação não estão definidas em lugar nenhum (o protótipo apenas exibe); sem módulo de participantes, registro de partidas, resultados lançáveis, histórico ou gestão. **Nada deve ser inventado aqui** — aguarda definição do Master.

### 4.8 Roleta FANATIC (§9)
**Existe:** roda em `conic-gradient`, 8 segmentos (10 a 1.000 FG) com pesos somando 100%, `pickSegment()` ponderado, sorteio no cliente, animação de 6 voltas alinhada ao segmento sorteado, custo de 15 FG por giro (ou consumo de `bonusSpins`), prêmio creditado na hora e dobrado com Gold em Dobro, modal de resultado com "Girar novamente", histórico (6 últimos), estatísticas (giros, total ganho, maior prêmio), peso exibido como "%".
**Lacunas/divergências:** o Manual prevê **giros concedidos** (recrutamento aprovado, compras na loja, eventos, premiações administrativas), não comprados; prêmios previstos são **6.000 Cash, 10.000 Cash, FPSPRO 7 dias, FPSPRO 30 dias, REET 1 dia, REET 30 dias** (hoje são valores em FG); prêmio deve ir para inventário ou saldo; sorteio deve ocorrer no servidor; Master precisa de CRUD de prêmios (adicionar/editar/remover/ativar/desativar), configuração de probabilidades, histórico e ganhadores.

### 4.9 Premiações (§10)
**Existe:** página "Central de Premiações" com: vitrine de prêmios da temporada (3), conquistas (8) com progresso dinâmico em 3 delas (giros, itens, sorteios), resgate individual e em lote creditando FG, quadro de medalhas (mock) e faixas de premiação da temporada (mock).
**Lacunas:** o Manual pede um **registro central de tudo que os membros ganharam** (roleta, lançamentos do Master, compras, recompensas, eventos, sorteios, resgates), com membro, prêmio, origem, data, hora, status de entrega e responsável; e o Master deve consultar todos e atualizar o status da entrega. O sistema de conquistas pode continuar como recurso próprio, mas não substitui esse livro-razão.

### 4.10 Loja FANATIC (§11)
**Existe e funciona localmente:** 5 categorias (Todos, Pacotes FG, Skins, Benefícios, Gift Cards), 12 produtos; compra com modal de confirmação, checagem de saldo, débito em FG **ou Gold**; pacotes de FG creditam FG; "Pacote 5 Giros" adiciona 5 giros bônus; itens não consumíveis vão para "Meus itens"; `storeSales` avança e move a barra da meta (1560/2000); tudo registrado no extrato; banner "Gold em Dobro" que **o próprio membro ativa** por 24h de graça, dobrando bônus diário e prêmios da roleta.
**Lacunas/divergências:**
- Catálogo e categorias diferentes do Manual (faltam FPSPRO 7/14/30, REET 7/14/30, Cash, Mouse Redragon M711, Teclado Redragon Fizz Brown, Fone KZ EDX).
- Sem **estoque**; sem status de pedido/entrega; sem **prazo de 1 hora** para confirmação; sem cancelamento com devolução de FG, restauração de estoque, motivo e notificação.
- Sem CRUD de produtos (criar/editar/excluir/ativar/desativar/preço/estoque), frete, consulta de compras, cancelamento de pedidos e histórico pelo Master.
- **Gold em Dobro**: no Manual é evento promocional configurável pelo Master (início, fim, horário, duração, regras, multiplicador); hoje é um botão livre para o membro.
- **Meta da loja**: no Manual é configurável (vendas, período, recompensa, meta em FG, ação ao atingir, notificação); hoje é apenas uma barra com alvo fixo 2000 e rótulo "Dezembro", sem recompensa.
- Moeda "Gold" (320 inicial) não é prevista no Manual e não tem fonte de aquisição no protótipo (só o saldo inicial) — decisão pendente.

### 4.11 Bingo FANATIC (§12)
**Ausente por completo:** sem rota, view, dados, estilos ou lugar na navegação. O Manual exige: criação de bingo (nome, descrição, quantidade de cartelas, valor, modalidade grátis/paga, prêmios, data, hora, status); compra de cartelas com débito de FG; cartelas e números visíveis; marcação manual pelo membro; botão de conferência do administrador; globo com animação; sorteio de uma bola por vez com registro/histórico/notificação; encerramento com conferência de ganhadores, números sorteados, prêmios, data/hora e responsável.

### 4.12 Sorteios (§13)
**Existe:** 4 sorteios mock, sendo 1 grátis (1 bilhete por conta) em destaque e 3 pagos; compra de bilhetes com desconto de FG e registro no extrato; contagem regressiva por sorteio; "Seus bilhetes"; total de participantes = mock + bilhetes do usuário; "Ganhadores recentes" e "Como funcionam" estáticos.
**Lacunas/divergências:** preço por bilhete 10/20/25 FG (Manual: **0,25 FG por número**, números gerados aleatoriamente, múltiplos por conta); não há exibição dos números do membro; não há sorteio (nem animação de ~10s, nem revelação gradual, nem ganhadores, nem servidor); campos do evento incompletos (patrocinador/doador, quantidade de ganhadores, abertura/encerramento das inscrições, data/hora do sorteio, modalidade); sem painel administrativo (criar/editar/abrir/encerrar/sortear/cancelar/histórico/participantes/números); sem atomicidade.

### 4.13 Área do Membro (§14)
**Existe:** perfil (avatar, nick, plano, selo, tag/equipe, desde, nível/XP), edição de nick/equipe, 4 indicadores estáticos (342 partidas, 187 vitórias, 54,7% win rate, 18.450 FG ganho), extrato de FG (8 últimos, inclui lançamentos em Gold), "Meus itens", conquistas em badges.
**Lacunas:** Os indicadores são fixos (não batem nem com o ranking mock); sem posição no ranking, partidas enviadas/aprovadas/recusadas, giros disponíveis, status do bônus diário na página, sorteios inscritos, cartelas de bingo, histórico de compras/prêmios, filtros no extrato.

### 4.14 Área do Auxiliar (§15)
**Existe:** plantão (contadores derivados dos chamados), fila de 4 chamados (assumir → resolver), 3 denúncias (analisar → aplicar advertência ou arquivar), orientações estáticas. Estado em `localStorage`.
**Lacunas:** sem vínculo com membros reais, recrutamentos, partidas pendentes ou ranking; sem consulta de estatísticas/atividades; sem criação de eventos; sem permissões definidas pelo Master; ações não geram notificação nem auditoria; textos de apoio ("responder em até 10 minutos", "advertência") são regras inventadas no protótipo que precisam ser validadas.

### 4.15 Painel Master/ADM (§16)
**Existe:** cabeçalho + "Exportar relatório" (toast de demonstração), 4 indicadores mock (membros, receita, partidas, FG circulante), 3 sub-abas: Visão geral (gráfico semanal e distribuição de modos mock, usuários recentes), Usuários (tabela de 5 recentes + ranking, modal somente leitura), Logs (6 linhas estáticas). Modal de usuário diz explicitamente que a edição viria com back-end.
**Lacunas:** praticamente todo o controle administrativo listado no Manual e a auditoria de ações.

### 4.16 Notificações (§17)
**Existe:** 5 notificações estáticas em `D.notifications`; sino com contador de não lidas; painel com "Marcar lidas"; clicar marca uma e navega; card lateral com as 4 primeiras; estado de leitura em `localStorage`.
**Lacunas:** nenhuma notificação é gerada por eventos; "marcar lidas" marca todas de uma vez (não há "lidas + carregar mais 10"); não há retenção/limpeza após 24h; sem central administrativa; sem push.

### 4.17 Recrutamento e Cargos (§18) e Membros Online (§19)
**Ausentes.** Não há registro de quem recrutou quem, giro por recrutamento, promoção/rebaixamento, permissões por auxiliar, remoção de cargo em caso de banimento, histórico de cargos, nem monitor de atividade (nick, online, última atividade, aba atual). O que existe são rótulos estáticos ("Auxiliar", "Admin", "Nível 2").

---

## 5. Regras do protótipo que divergem do Manual

| Tema | No protótipo hoje | No Manual | Decisão necessária |
|---|---|---|---|
| Bônus diário | 150 FG/dia (300 com Gold em Dobro), janela por dia civil, sequência de 7 dias | 0,5 FG a cada 24h, não cumulativo, valor configurável pelo Master | Valor, janela e sequência |
| FG por partida | Histórico mock mostra +120/+160/+95 FG | 1º = 1 FG; 2º–8º = 0,25 FG | Confirmar e definir exibição de frações |
| Segunda moeda | "Gold" (320 inicial) usado em pacotes FG, VIP, gift cards | Não existe | Manter como ideia própria ou remover da economia? |
| Roleta | Giro comprado por 15 FG; prêmios de 10 a 1.000 FG; giro bônus via Loja | Giros concedidos (recrutamento, compras, eventos, admin); prêmios Cash/FPSPRO/REET | Modelo de aquisição e catálogo de prêmios |
| Gold em Dobro | Membro ativa sozinho, grátis, 24h; dobra bônus e roleta | Evento configurável pelo Master (datas, duração, regras, multiplicador) | Quem ativa e o que é dobrado |
| Sorteios pagos | 10/20/25 FG por bilhete, sem números | 0,25 FG por número, números aleatórios | Preço e modelo de números |
| Loja | Pacotes FG, skins, benefícios, gift cards; preços em FG/Gold | FPSPRO, REET, Cash, Equipamentos, Produtos especiais, Outros | Catálogo final e moedas aceitas |
| Temporada "Como pontuar" | Vitória +150, Abate +15, Top 1 +80, Participação +20 | Não define pontuação de temporada | Validar ou ajustar |
| Expiração da temporada | Prazos recriados automaticamente (~12 dias) | Encerramento real com consolidação | Substituir na implementação |
| Brasileirão | Tabela com P/J/V/SG, top 4 playoffs, 7º–8º saída | Regras não definidas | Master definir regulamento |
| Histórico de FG | Limitado a 40 lançamentos no total | Histórico completo e individual | Corrigir com banco |
| Observação de "demonstração" | Vários textos e números mock aparecem como se fossem reais | Não apresentar dados fictícios como reais | Migrar para dados reais por fase; marcar o que ainda for demo |

---

## 6. O que deve ser preservado (regra prioritária)

- Toda a identidade visual: paleta, fontes, logo, banners, cards, ícones, animações, brilho verde, dourado de destaque.
- Layout de 3 colunas no desktop, gaveta lateral no tablet/celular, cabeçalho fixo com 8 abas, sino e menu do usuário, todos os breakpoints (1500/1400/1180/900/768/640/560/400).
- As 11 telas existentes e seus blocos: hero e atalhos da home, pódio, gráficos do ADM, quadro de medalhas, conquistas, cartões de eventos, "Como pontuar", "Como funcionam os sorteios", orientações do plantão, modal de criação de sala, modal de edição de perfil, sistema de reset da demo, etc.
- As ideias próprias: **salas de partida** (entrar/sair/criar), **conquistas com resgate em FG**, **Gold em Dobro como multiplicador visível**, **meta da loja com barra**, **medalhas**, **nível/XP**, **temas e microinterações**, **toasts**, **acessibilidade** (Esc, foco preso, `prefers-reduced-motion`).
- A arquitetura de código simples (sem build) pode ser mantida na camada de apresentação, trocando a fonte de dados (`FANATIC_DATA` + `localStorage`) por uma camada de API.

---

## 7. Dependências e riscos

1. **Back-end e banco são pré-requisito de quase tudo** (§2, §5, §6, §9, §11–§13, §16, §18–§20). Sem definir stack/hospedagem, só é possível fazer mais telas mock — o que contraria o Manual.
2. **Frações de FG (0,25):** exige representação decimal no banco (ex.: inteiro em centésimos) e ajuste de formatação na UI.
3. **Localização do Bingo na navegação:** o cabeçalho tem 8 abas e a sidebar tem 4 links; o Manual lista 12 módulos. Adicionar "Bingo" exige uma decisão mínima de posicionamento (aba no cabeçalho, item na sidebar ou ambos).
4. **Dados mock atuais:** ao conectar o banco, precisarão virar dados de seed claramente marcados ou serem substituídos por dados reais. Não apresentar mock como real.
5. **O "reset da demo" e os textos "Demonstração":** devem continuar existindo enquanto o sistema real conviver com o modo demo, ou ser removidos apenas quando o back-end assumir.
6. **Permissões:** hoje o link "Painel ADM" aparece para todos e a Área do Auxiliar também; no sistema real precisam ser ocultados/bloqueados por papel.

---

## 8. Fases propostas (preservando o existente)

- **Fase 0 — Decisões do Master** (stack/back-end, moedas, valores e regras divergentes, posição do Bingo, regulamento do Brasileirão).
- **Fase 1 — Fundação:** banco de dados, API, cadastro/login/sessão, perfis (nick, patente, status, auxiliar responsável, histórico), papéis e permissões (Membro/Auxiliar/Master), renomeação administrativa, auditoria. Adaptar cabeçalho/menu do usuário para login/logout reais e ocultar ADM/Auxiliar sem permissão.
- **Fase 2 — Competição:** enviar print (upload) + fila de aprovação + regras de duplicidade/prazo + FG por posição + estatísticas/ranking automáticos; Temporada gerenciável com histórico e encerramento; manter as salas como módulo extra; Brasileirão conforme regulamento do Master.
- **Fase 3 — Economia:** FG com histórico completo e fracionário, bônus 24h configurável, loja com catálogo do Manual + estoque + pedidos + cancelamento + prazo, Gold em Dobro e Meta configuráveis, painel central de Premiações, Área do Membro com dados reais.
- **Fase 4 — Jogos:** Roleta no servidor com prêmios/itens/probabilidades do Master e giros concedidos; Bingo completo; Sorteios com números aleatórios, sorteio de ~10s e administração.
- **Fase 5 — Administração:** Painel Master completo (membros, auxiliares, permissões, temporadas, loja, roleta, bingo, sorteios, premiações, notificações, eventos, relatórios), Área do Auxiliar com permissões, recrutamento, notificações automáticas, monitor online, auditoria.
- **Fase 6 — Validação:** testes funcionais, de permissão, de saldo/FG, de concorrência (duplicidade), mobile e desempenho.

---

## 9. Decisões e confirmações necessárias do Master

1. **Back-end/banco:** qual stack e onde será hospedado (ex.: Node + SQLite/Postgres, PHP + MySQL em hospedagem compartilhada, Supabase/Firebase)? O ambiente atual não tem servidor nem banco.
2. **Moeda "Gold"** (criada no protótipo): permanece como segunda moeda ou a economia passa a ser só FG?
3. **Bônus diário:** passa a valer 0,5 FG a cada 24h (Manual) ou mantém 150 FG/dia do protótipo? A sequência de 7 dias continua?
4. **Roleta:** giros passam a ser concedidos (recrutamento, compras, eventos, admin) com prêmios Cash/FPSPRO/REET; o giro pago com FG e os prêmios em FG do protótipo continuam como opção extra?
5. **Sorteios pagos:** 0,25 FG por número (Manual) substitui os bilhetes de 10/20/25 FG?
6. **Loja:** manter os produtos atuais (pacotes FG, skins, gift cards) e acrescentar os do Manual, ou substituir o catálogo? Preços só em FG?
7. **"Como pontuar" e premiações da temporada** exibidos no protótipo (Vitória +150 etc.) são regras reais ou apenas conteúdo de exemplo?
8. **Brasileirão:** qual regulamento (pontuação, número de rodadas, playoffs, acesso/descida)? O Manual não define.
9. **Notificações:** qual política de retenção além das 24h para lidas? Push é obrigatório já na Fase 5?
10. **Bingo:** onde deve ficar na navegação (nova aba no cabeçalho, item na sidebar ou ambos)?

---

## 10. Conclusão

O projeto tem **excelente base visual e de interação** (11 telas, responsivo, componentes ricos), mas hoje é uma **demonstração local**: nenhuma regra é validada em servidor e os dados não são compartilhados. O Manual exige uma plataforma real; a Fundação (Fase 1) é o caminho crítico. Nada do que existe precisa ser descartado: a recomendação é preservar a interface e as ideias próprias, trocar a fonte de dados mock por API/banco e implementar as regras do Manual módulo a módulo, começando pelas decisões listadas na seção 9.
