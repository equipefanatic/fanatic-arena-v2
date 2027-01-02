/* ==========================================================================
   FANATIC ARENA 2.0 — DADOS DA DEMONSTRAÇÃO
   Conteúdo estático (mock) usado pelo protótipo. Nenhum dado real é alterado.
   ========================================================================== */
(function () {
  'use strict';

  var FANATIC_DATA = {
    /* ---------- Usuário logado (conta real Master da exportação de 21/12/2026) ---------- */
    user: {
      nick: 'NeghajuFNTC',
      tag: '@neghajufntc',
      initials: 'NE',
      team: 'FANATIC',
      plan: 'Master',
      role: 'master',
      since: 'Nov 2026',
      patente: 'pb-46',
      fg: 59.8,
      points: 890,
      wins: 257,
      losses: 207,
      matches: 464,
      kills: 2596,
      deaths: 2173,
      assists: 1060,
      spinsTotal: 104,
      bonusSpins: 100,
      results: 104
    },

    /* ---------- Navegação principal (cabeçalho) ---------- */
    tabs: [
      { id: 'inicio', label: 'Início', icon: 'home' },
      { id: 'temporada', label: 'Temporada', icon: 'trophy' },
      { id: 'brasileirao', label: 'Brasileirão', icon: 'flag' },
      { id: 'roleta', label: 'Roleta', icon: 'wheel' },
      { id: 'premiacoes', label: 'Premiações', icon: 'gift' },
      { id: 'loja', label: 'Loja', icon: 'bag' },
      { id: 'sorteios', label: 'Sorteios', icon: 'ticket' },
      { id: 'bingo', label: 'Bingo', icon: 'bingo' }
    ],

    /* ---------- Navegação lateral ---------- */
    sideNav: [
      { id: 'inicio', label: 'Início', icon: 'home' },
      { id: 'membro', label: 'Área do Membro', icon: 'user' },
      { id: 'auxiliar', label: 'Área do Auxiliar', icon: 'life-buoy' },
      { id: 'adm', label: 'Painel ADM', icon: 'dashboard', tag: 'ADM' }
    ],

    partners: [
      { name: 'REET FPS', logo: 'assets/img/logo-reet.png', href: 'https://reetfps.com/@fanatic' }
    ],

    /* ---------- Grupos oficiais do clã ---------- */
    groups: [
      { name: 'Discord', label: 'Comunidade', icon: 'discord', tone: 'discord', href: 'https://discord.gg/Cf9A3XmaC6' },
      { name: 'WhatsApp', label: 'Grupo oficial', icon: 'whatsapp', tone: 'whatsapp', href: 'https://chat.whatsapp.com/2PQMAzBpH3B98FjBNle3ji' }
    ],

    /* ---------- Patentes PB (faixa 33–51 informada pelo Master) ----------
       PB-51 = Herói de Guerra (topo); a lista segue para trás até PB-33 = Major 2.
       Valores fora dessa faixa continuam exibidos como "PB-N". */
    pbRanks: {
      33: 'Major 2',
      34: 'Major 3',
      35: 'Major 4',
      36: 'Major 5',
      37: 'Tenente-Coronel 1',
      38: 'Tenente-Coronel 2',
      39: 'Tenente-Coronel 3',
      40: 'Tenente-Coronel 4',
      41: 'Tenente-Coronel 5',
      42: 'Coronel 1',
      43: 'Coronel 2',
      44: 'Coronel 3',
      45: 'Coronel 4',
      46: 'Coronel 5',
      47: 'General de Brigada',
      48: 'General de Divisão',
      49: 'General de Exército',
      50: 'Marechal',
      51: 'Herói de Guerra'
    },

    /* ---------- Patentes PB (ícones do jogo) — escolhidas pelo membro ----------
       Cada arquivo em assets/img/patentes tem o nome da patente. O membro escolhe
       a sua no painel do membro e ela aparece junto do nick no ranking do site.
       Mais patentes podem ser adicionadas depois nesta lista. */
    /* ---------- Escada de XP das patentes do Point Blank ----------
       Usada para calcular automaticamente a próxima patente e quanto XP falta.
       Valores em XP total acumulado necessário para alcançar cada patente. */
    pbRankLadder: [
      { name: 'Novato', xp: 0 },
      { name: 'Recruta', xp: 2000 },
      { name: 'Soldado', xp: 5000 },
      { name: 'Cabo', xp: 9000 },
      { name: 'Sargento', xp: 14000 },
      { name: 'Terceiro-Sargento 1', xp: 21000 },
      { name: 'Terceiro-Sargento 2', xp: 30000 },
      { name: 'Terceiro-Sargento 3', xp: 41000 },
      { name: 'Segundo-Sargento 1', xp: 54500 },
      { name: 'Segundo-Sargento 2', xp: 70500 },
      { name: 'Segundo-Sargento 3', xp: 89000 },
      { name: 'Segundo-Sargento 4', xp: 110000 },
      { name: 'Primeiro-Sargento 1', xp: 134000 },
      { name: 'Primeiro-Sargento 2', xp: 161000 },
      { name: 'Primeiro-Sargento 3', xp: 191000 },
      { name: 'Primeiro-Sargento 4', xp: 224000 },
      { name: 'Primeiro-Sargento 5', xp: 260000 },
      { name: 'Segundo-Tenente 1', xp: 301000 },
      { name: 'Segundo-Tenente 2', xp: 347000 },
      { name: 'Segundo-Tenente 3', xp: 398000 },
      { name: 'Segundo-Tenente 4', xp: 454000 },
      { name: 'Primeiro-Tenente 1', xp: 516000 },
      { name: 'Primeiro-Tenente 2', xp: 584000 },
      { name: 'Primeiro-Tenente 3', xp: 658000 },
      { name: 'Primeiro-Tenente 4', xp: 738000 },
      { name: 'Primeiro-Tenente 5', xp: 824000 },
      { name: 'Capitão 1', xp: 917000 },
      { name: 'Capitão 2', xp: 1017000 },
      { name: 'Capitão 3', xp: 1124000 },
      { name: 'Capitão 4', xp: 1238000 },
      { name: 'Capitão 5', xp: 1359000 },
      { name: 'Major 1', xp: 1510000 },
      { name: 'Major 2', xp: 1691000 },
      { name: 'Major 3', xp: 1902000 },
      { name: 'Major 4', xp: 2143000 },
      { name: 'Major 5', xp: 2414000 },
      { name: 'Tenente-Coronel 1', xp: 2725000 },
      { name: 'Tenente-Coronel 2', xp: 3076000 },
      { name: 'Tenente-Coronel 3', xp: 3467000 },
      { name: 'Tenente-Coronel 4', xp: 3898000 },
      { name: 'Tenente-Coronel 5', xp: 4369000 },
      { name: 'Coronel 1', xp: 4890000 },
      { name: 'Coronel 2', xp: 5461000 },
      { name: 'Coronel 3', xp: 6082000 },
      { name: 'Coronel 4', xp: 6753000 },
      { name: 'Coronel 5', xp: 7474000 },
      { name: 'General de Brigada', xp: 8255000 },
      { name: 'General de Divisão', xp: 12834800 },
      { name: 'General de Exército', xp: 17059000 },
      { name: 'Marechal', xp: 52200000 },
      { name: 'Herói de Guerra', xp: 99950000 },
      { name: 'Lendário', xp: 100000000 }
    ],

    pbPatents: [
      { key: 'segundo-sargento-2', name: 'Segundo-Sargento 2', img: 'assets/img/patentes/segundo-sargento-2.png?v=2', stars: 0 },
      { key: 'segundo-sargento-3', name: 'Segundo-Sargento 3', img: 'assets/img/patentes/segundo-sargento-3.png?v=2', stars: 0 },
      { key: 'terceiro-sargento-3', name: 'Terceiro-Sargento 3', img: 'assets/img/patentes/terceiro-sargento-3.png?v=2', stars: 0 },
      { key: 'primeiro-sargento-4', name: 'Primeiro-Sargento 4', img: 'assets/img/patentes/primeiro-sargento-4.png?v=2', stars: 0 },
      { key: 'segundo-tenente-2', name: 'Segundo-Tenente 2', img: 'assets/img/patentes/segundo-tenente-2.png?v=2', stars: 0 },
      { key: 'segundo-tenente-4', name: 'Segundo-Tenente 4', img: 'assets/img/patentes/segundo-tenente-4.png?v=2', stars: 0 },
      { key: 'primeiro-tenente-1', name: 'Primeiro-Tenente 1', img: 'assets/img/patentes/primeiro-tenente-1.png?v=2', stars: 0 },
      { key: 'primeiro-tenente-3', name: 'Primeiro-Tenente 3', img: 'assets/img/patentes/primeiro-tenente-3.png?v=2', stars: 0 },
      { key: 'primeiro-tenente-5', name: 'Primeiro-Tenente 5', img: 'assets/img/patentes/primeiro-tenente-5.png?v=2', stars: 0 },
      { key: 'capitao-3', name: 'Capitão 3', img: 'assets/img/patentes/capitao-3.png?v=2', stars: 0 },
      { key: 'major-1', name: 'Major 1', img: 'assets/img/patentes/major-1.png?v=2', stars: 0 },
      { key: 'major-2', name: 'Major 2', img: 'assets/img/patentes/major-2.png?v=2', stars: 0 },
      { key: 'major-3', name: 'Major 3', img: 'assets/img/patentes/major-3.png?v=2', stars: 0 },
      { key: 'major-4', name: 'Major 4', img: 'assets/img/patentes/major-4.png?v=2', stars: 0 },
      { key: 'major-5', name: 'Major 5', img: 'assets/img/patentes/major-5.png?v=2', stars: 0 },
      { key: 'tenente-coronel-1', name: 'Tenente-Coronel 1', img: 'assets/img/patentes/tenente-coronel-1.png?v=2', stars: 0 },
      { key: 'tenente-coronel-2', name: 'Tenente-Coronel 2', img: 'assets/img/patentes/tenente-coronel-2.png?v=2', stars: 0 },
      { key: 'tenente-coronel-3', name: 'Tenente-Coronel 3', img: 'assets/img/patentes/tenente-coronel-3.png?v=2', stars: 0 },
      { key: 'tenente-coronel-4', name: 'Tenente-Coronel 4', img: 'assets/img/patentes/tenente-coronel-4.png?v=2', stars: 0 },
      { key: 'tenente-coronel-5', name: 'Tenente-Coronel 5', img: 'assets/img/patentes/tenente-coronel-5.png?v=2', stars: 0 },
      { key: 'coronel-1', name: 'Coronel 1', img: 'assets/img/patentes/coronel-1.png?v=2', stars: 0 },
      { key: 'coronel-2', name: 'Coronel 2', img: 'assets/img/patentes/coronel-2.png?v=2', stars: 0 },
      { key: 'coronel-3', name: 'Coronel 3', img: 'assets/img/patentes/coronel-3.png?v=2', stars: 0 },
      { key: 'coronel-4', name: 'Coronel 4', img: 'assets/img/patentes/coronel-4.png?v=2', stars: 0 },
      { key: 'coronel-5', name: 'Coronel 5', img: 'assets/img/patentes/coronel-5.png?v=2', stars: 0 },
      { key: 'general-de-brigada', name: 'General de Brigada', img: 'assets/img/patentes/general-de-brigada.png?v=2', stars: 1 },
      { key: 'general-de-divisao', name: 'General de Divisão', img: 'assets/img/patentes/general-de-divisao.png?v=2', stars: 2 },
      { key: 'general-de-exercito', name: 'General de Exército', img: 'assets/img/patentes/general-de-exercito.png?v=2', stars: 3 },
      { key: 'marechal', name: 'Marechal', img: 'assets/img/patentes/marechal.png?v=2', stars: 4 },
      { key: 'heroi-de-guerra', name: 'Herói de Guerra', img: 'assets/img/patentes/heroi-de-guerra.png?v=2', stars: 5 },
      { key: 'lendario', name: 'Lendário', img: 'assets/img/patentes/lendario.png?v=2', stars: 5 }
    ],

    /* ---------- Temporada ---------- */
    season: {
      number: '1.1',
      year: '2026/2027',
      name: 'FANATIC 1.1',
      startLabel: '21 dez 2026',
      endLabel: '21 jan 2027',
      startAt: '2026-12-21T00:00:00-03:00',
      endAt: '2027-01-21T23:59:59-03:00',
      prizePool: 250000,
      participants: 23,
      matches: 2080,
      daysTotal: 32
    },

    /* ---------- Status da Arena ---------- */
    arena: {
      totalMembers: 12486,
      online: 2318,
      matches: 38920,
      wins: 21344,
      fgDistributed: 1284500,
      uptime: '99,9%'
    },

    /* ---------- Atalhos da home ---------- */
    shortcuts: [
      { title: 'Temporada', text: 'Ranking e prêmios', icon: 'trophy', tone: 'neon', route: '#/temporada', bg: '/assets/img/shortcuts/temporada.svg' },
      { title: 'Roleta FG', text: 'Gire e ganhe', icon: 'wheel', tone: 'gold', route: '#/roleta', bg: '/assets/img/shortcuts/roleta.svg' },
      { title: 'Loja', text: 'Pacotes e itens', icon: 'bag', tone: 'neon', route: '#/loja', bg: '/assets/img/shortcuts/loja.svg' },
      { title: 'Sorteios', text: 'Prêmios ativos', icon: 'ticket', tone: 'gold', route: '#/sorteios', bg: '/assets/img/shortcuts/sorteios.svg' }
    ],

    /* ---------- Catálogo de jogadores da base anterior (21/12/2026) ----------
       Formato "nick;status_na_origem". O status vem do ANEXO A:
       CONTA_APROVADA = tinha conta aprovada na origem.
       SEM_CONTA_HISTORICO = jogador sem conta, mas com partidas aprovadas/ajustes.
       SEM_CONTA_CATALOGO = jogador sem conta, só no catálogo.
       O nick é exibido exatamente como na origem (grafia canônica). */
    playerDirectory: [
      'cryForlovFNTC;CONTA_APROVADA',
      'DéeppFNTC;CONTA_APROVADA',
      'FNTCmatador;CONTA_APROVADA',
      'geerente;CONTA_APROVADA',
      'GeerenteFANATIC;CONTA_APROVADA',
      'JacareFNTC;CONTA_APROVADA',
      'GrowllarFNTC;CONTA_APROVADA',
      'IProViniFNTC;CONTA_APROVADA',
      'itzFNTC;CONTA_APROVADA',
      'KevinFANATIC;CONTA_APROVADA',
      'Maelkar98FANATIC;CONTA_APROVADA',
      'MaiaFNTC;CONTA_APROVADA',
      'mkrzFNTC;CONTA_APROVADA',
      'NeghajuFNTC;CONTA_APROVADA',
      'OrDepFANATIC;CONTA_APROVADA',
      'PaatrãoFANATIC;CONTA_APROVADA',
      'RockLeeFANATIC;CONTA_APROVADA',
      'RTZ180hz;CONTA_APROVADA',
      'teste;CONTA_APROVADA',
      'TONYPKSxFNTC;CONTA_APROVADA',
      'TwitchLingrubs;CONTA_APROVADA',
      'ViniciusFANATIC;CONTA_APROVADA',
      'VznFNTC;CONTA_APROVADA',
      '[ONYX] SEVÉN;SEM_CONTA_HISTORICO',
      '1ClickFOREVER;SEM_CONTA_HISTORICO',
      '1ClickGREVER;SEM_CONTA_HISTORICO',
      '3ee3;SEM_CONTA_HISTORICO',
      'AlbaniaFNTC;SEM_CONTA_HISTORICO',
      'Avk;SEM_CONTA_HISTORICO',
      'AzevedoGaming;SEM_CONTA_HISTORICO',
      'BNYIvirus;SEM_CONTA_HISTORICO',
      'BOTEQUINHA;SEM_CONTA_HISTORICO',
      'CoyotezinGod;SEM_CONTA_HISTORICO',
      'd4nnL;SEM_CONTA_HISTORICO',
      'DRYxBolsonaro22;SEM_CONTA_HISTORICO',
      'DRYxPRIMÃO;SEM_CONTA_HISTORICO',
      'fenixFCHT;SEM_CONTA_HISTORICO',
      'flavinnnnnkkj;SEM_CONTA_HISTORICO',
      'gnzFOREST;SEM_CONTA_HISTORICO',
      'haxxx;SEM_CONTA_HISTORICO',
      'Ilandra;SEM_CONTA_HISTORICO',
      'iPortoJr;SEM_CONTA_HISTORICO',
      'KhanabS;SEM_CONTA_HISTORICO',
      'Kinnnng;SEM_CONTA_HISTORICO',
      'Lorkats;SEM_CONTA_HISTORICO',
      'luiizin;SEM_CONTA_HISTORICO',
      'Lukinha047SC;SEM_CONTA_HISTORICO',
      'Luxúria1DeusÚP;SEM_CONTA_HISTORICO',
      'M1RAND4;SEM_CONTA_HISTORICO',
      'Maofirme;SEM_CONTA_HISTORICO',
      'MateusVBS;SEM_CONTA_HISTORICO',
      'MEGAFOOOX4K;SEM_CONTA_HISTORICO',
      'MENDONÇA4K;SEM_CONTA_HISTORICO',
      'nrzera;SEM_CONTA_HISTORICO',
      'PaarkFNTC;CONTA_APROVADA',
      'PaatrãoFANATC;SEM_CONTA_HISTORICO',
      'papavem;SEM_CONTA_HISTORICO',
      'Piolhoo;SEM_CONTA_HISTORICO',
      'PSICOPATAAAA;SEM_CONTA_HISTORICO',
      'PsicopataFANATIC;SEM_CONTA_HISTORICO',
      'Rafitella;SEM_CONTA_HISTORICO',
      'reetchapelinnn;SEM_CONTA_HISTORICO',
      'rKingg;SEM_CONTA_HISTORICO',
      'RockLeeFANALIC;SEM_CONTA_HISTORICO',
      'rpzero;SEM_CONTA_HISTORICO',
      'tank1ng;SEM_CONTA_HISTORICO',
      'TBKxJunin;SEM_CONTA_HISTORICO',
      'TENENTEBIDU;SEM_CONTA_HISTORICO',
      'trueLove;SEM_CONTA_HISTORICO',
      'XRosiin;SEM_CONTA_HISTORICO',
      'ZemaaaR;SEM_CONTA_HISTORICO',
      'Karainem;SEM_CONTA_CATALOGO',
      'zNeghajuFANATIC;SEM_CONTA_CATALOGO'
    ],

    /* ---------- Aliases históricos confirmados (ANEXO B) ----------
       Formato "alias_antigo;nick_atual". O alias nunca vira o nick exibido. */
    playerAliases: [
      'eRothmansFANATIC;cryForlovFNTC',
      'kiBalaFANATIC;cryForlovFNTC',
      'cryForlovFNTIC;cryForlovFNTC',
      'Deepp;DéeppFNTC',
      'DeeppFNTC;DéeppFNTC',
      'DééppFNTC;DéeppFNTC',
      'MaiaFANATIC;MaiaFNTC',
      'MaiaFFNTC;MaiaFNTC',
      'Maia;MaiaFNTC',
      'GGSxdockmatador;FNTCmatador',
      'GrowllarYT;GrowllarFNTC',
      'JacaréFANATIC;JacareFNTC',
      'GrazieleFNTC;JacareFNTC',
      'DrDepFANATIC;OrDepFANATIC',
      'gutinho02MEC;IProViniFNTC',
      'itzFANATIC;itzFNTC',
      'TattooFANATIC;AlbaniaFNTC',
      'Irlanda;Ilandra',
      'KhanabS`;KhanabS',
      'TONYPKSAwK;TONYPKSxFNTC',
      'patraofanatic;PaatrãoFANATIC',
      'patraovalency;PaatrãoFANATIC',
      'paatraofanatic;PaatrãoFANATIC',
      'PAARK;PaarkFNTC',
      'Paark;PaarkFNTC'
    ],

    /* ---------- Membros (contas reais da exportação de 21/12/2026) ----------
       Campos: cargo, status da conta, datas (UTC), saldo FG, pontos, vitórias,
       derrotas, CFs (partidas = vitórias + derrotas), kills, mortes, assistências,
       patente PB, giros realizados, giros bônus disponíveis e resultados registrados. */
    members: [
      { nick: 'cryForlovFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-18 04:58', approvedAt: '2026-11-18 04:59', lastLogin: '2026-12-15 01:24', fg: 14.3, points: 493, wins: 164, losses: 98, matches: 262, kills: 1363, deaths: 1146, assists: 164, patente: 'pb-51', spinsTotal: 17, bonusSpins: 2, results: 17 },
      { nick: 'DéeppFNTC', role: 'Auxiliar', status: 'Aprovada', createdAt: '2026-11-20 00:48', approvedAt: '2026-11-22 02:17', lastLogin: '2026-12-15 03:45', fg: 0.05, points: 180, wins: 53, losses: 46, matches: 99, kills: 399, deaths: 404, assists: 189, patente: 'pb-47', spinsTotal: 2, bonusSpins: 1, results: 2 },
      { nick: 'FNTCmatador', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-01 04:32', approvedAt: '2026-12-01 04:42', lastLogin: '2026-12-01 04:43', fg: 0, points: 43, wins: 15, losses: 12, matches: 27, kills: 109, deaths: 149, assists: 41, patente: 'pb-39', spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'geerente', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-20 04:56', approvedAt: '2026-12-20 04:56', lastLogin: null, fg: 0, points: 0, wins: 0, losses: 0, matches: 0, kills: 0, deaths: 0, assists: 0, patente: null, spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'GeerenteFANATIC', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-20 04:57', approvedAt: '2026-12-20 04:57', lastLogin: '2026-12-20 04:58', fg: 0.3, points: 24, wins: 9, losses: 8, matches: 17, kills: 87, deaths: 86, assists: 7, patente: null, spinsTotal: 1, bonusSpins: 0, results: 1 },
      { nick: 'JacareFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-29 14:52', approvedAt: '2026-11-29 14:52', lastLogin: '2026-12-16 22:05', fg: 0.05, points: 71, wins: 32, losses: 15, matches: 47, kills: 204, deaths: 218, assists: 56, patente: 'pb-46', spinsTotal: 3, bonusSpins: 0, results: 3 },
      { nick: 'GrowllarFNTC', role: 'Auxiliar', status: 'Aprovada', createdAt: '2026-11-18 18:15', approvedAt: '2026-11-18 18:16', lastLogin: '2026-12-13 00:50', fg: 37.55, points: 801, wins: 225, losses: 113, matches: 338, kills: 2152, deaths: 1422, assists: 782, patente: 'pb-51', spinsTotal: 16, bonusSpins: 1, results: 16 },
      { nick: 'IProViniFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-16 02:39', approvedAt: '2026-12-16 02:39', lastLogin: '2026-12-16 02:42', fg: 0, points: 102, wins: 44, losses: 26, matches: 70, kills: 271, deaths: 309, assists: 72, patente: 'pb-43', spinsTotal: 4, bonusSpins: 0, results: 4 },
      { nick: 'itzFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-23 15:30', approvedAt: '2026-11-23 15:30', lastLogin: '2026-12-05 15:16', fg: 0.1, points: 29, wins: 9, losses: 7, matches: 16, kills: 82, deaths: 75, assists: 17, patente: 'pb-42', spinsTotal: 2, bonusSpins: 2, results: 2 },
      { nick: 'KevinFANATIC', role: 'Auxiliar', status: 'Aprovada', createdAt: '2026-11-18 20:21', approvedAt: '2026-11-22 02:16', lastLogin: '2026-11-23 15:28', fg: 0, points: 40, wins: 16, losses: 6, matches: 22, kills: 95, deaths: 102, assists: 68, patente: 'pb-47', spinsTotal: 2, bonusSpins: 2, results: 2 },
      { nick: 'Maelkar98FANATIC', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-06 17:52', approvedAt: '2026-12-06 17:52', lastLogin: '2026-12-06 17:53', fg: 0, points: 19, wins: 6, losses: 2, matches: 8, kills: 61, deaths: 45, assists: 4, patente: null, spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'MaiaFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-19 00:00', approvedAt: '2026-11-22 02:16', lastLogin: '2026-12-17 11:21', fg: 11.8, points: 597, wins: 198, losses: 139, matches: 337, kills: 1753, deaths: 1401, assists: 444, patente: 'pb-46', spinsTotal: 19, bonusSpins: 1, results: 19 },
      { nick: 'mkrzFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-08 21:26', approvedAt: '2026-12-08 21:26', lastLogin: '2026-12-08 21:26', fg: 0, points: 0, wins: 0, losses: 0, matches: 0, kills: 0, deaths: 0, assists: 0, patente: null, spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'NeghajuFNTC', role: 'Master', status: 'Aprovada', createdAt: '2026-11-18 03:16', approvedAt: '2026-11-18 03:16', lastLogin: '2026-12-21 00:22', fg: 59.8, points: 890, wins: 257, losses: 207, matches: 464, kills: 2596, deaths: 2173, assists: 1060, patente: 'pb-46', spinsTotal: 104, bonusSpins: 100, results: 104 },
      { nick: 'OrDepFANATIC', role: 'Auxiliar', status: 'Aprovada', createdAt: '2026-12-04 02:50', approvedAt: '2026-12-04 03:02', lastLogin: '2026-12-18 03:41', fg: 6.65, points: 99, wins: 34, losses: 39, matches: 73, kills: 248, deaths: 298, assists: 105, patente: 'pb-46', spinsTotal: 2, bonusSpins: 0, results: 2 },
      { nick: 'PaatrãoFANATIC', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-23 16:33', approvedAt: '2026-11-23 16:34', lastLogin: '2026-11-23 16:34', fg: 0, points: 16, wins: 4, losses: 5, matches: 9, kills: 44, deaths: 31, assists: 6, patente: null, spinsTotal: 0, bonusSpins: 1, results: 0 },
      { nick: 'RockLeeFANATIC', role: 'Auxiliar', status: 'Aprovada', createdAt: '2026-12-06 03:36', approvedAt: '2026-12-06 03:36', lastLogin: '2026-12-17 02:56', fg: 1.9, points: 109, wins: 37, losses: 52, matches: 89, kills: 294, deaths: 448, assists: 120, patente: 'pb-47', spinsTotal: 6, bonusSpins: 0, results: 6 },
      { nick: 'RTZ180hz', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-18 23:06', approvedAt: '2026-11-22 02:16', lastLogin: null, fg: 0, points: 2, wins: 2, losses: 0, matches: 2, kills: 6, deaths: 5, assists: 0, patente: 'pb-41', spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'teste', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-06 23:45', approvedAt: '2026-12-06 23:45', lastLogin: '2026-12-17 16:46', fg: 0, points: 0, wins: 0, losses: 0, matches: 0, kills: 0, deaths: 0, assists: 0, patente: null, spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'TONYPKSxFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-06 05:26', approvedAt: '2026-12-06 05:26', lastLogin: '2026-12-17 05:29', fg: 0.7, points: 152, wins: 50, losses: 29, matches: 79, kills: 500, deaths: 355, assists: 207, patente: 'pb-48', spinsTotal: 5, bonusSpins: 0, results: 5 },
      { nick: 'TwitchLingrubs', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-22 02:16', approvedAt: '2026-11-22 02:16', lastLogin: '2026-11-22 03:10', fg: 0, points: 25, wins: 9, losses: 2, matches: 11, kills: 29, deaths: 18, assists: 1, patente: 'pb-42', spinsTotal: 0, bonusSpins: 0, results: 0 },
      { nick: 'ViniciusFANATIC', role: 'Membro', status: 'Aprovada', createdAt: '2026-12-16 02:46', approvedAt: '2026-12-16 02:46', lastLogin: '2026-12-16 02:46', fg: 0.55, points: 97, wins: 40, losses: 28, matches: 68, kills: 279, deaths: 302, assists: 94, patente: 'pb-38', spinsTotal: 5, bonusSpins: 0, results: 5 },
      { nick: 'VznFNTC', role: 'Membro', status: 'Aprovada', createdAt: '2026-11-24 00:12', approvedAt: '2026-11-24 00:15', lastLogin: '2026-12-13 16:44', fg: 2.55, points: 75, wins: 27, losses: 15, matches: 42, kills: 234, deaths: 214, assists: 93, patente: 'pb-37', spinsTotal: 2, bonusSpins: 0, results: 2 }
    ],
    ranking: [],

    /* ---------- Premiações por colocação na temporada ---------- */
    seasonTiers: [
      { rank: '1º', title: 'Campeão da Temporada', text: 'Skin lendária Gold Champion + título exclusivo + destaque no Hall da Fama.', value: 50000, top: true },
      { rank: '2º', title: 'Vice-campeão', text: 'Título exclusivo e pacote de skins da temporada.', value: 25000 },
      { rank: '3º', title: 'Terceiro lugar', text: 'Título exclusivo e caixa de skins raras.', value: 12000 },
      { rank: '4º–10º', title: 'Elite da Temporada', text: 'Bônus em FG e badge de elite no perfil.', value: 5000 },
      { rank: '11º–50º', title: 'Esquadrão de Elite', text: 'Recompensa em FG creditada ao fim da temporada.', value: 1500 }
    ],

    /* ---------- Como pontuar (conteúdo informativo) ---------- */
    scoring: [
      { icon: 'trophy', label: 'Vitória', value: '+150' },
      { icon: 'target', label: 'Abate', value: '+15' },
      { icon: 'crown', label: 'Top 1 da sala', value: '+80' },
      { icon: 'check-circle', label: 'Participação', value: '+20' }
    ],

    /* ---------- Prints de partida — regras de pontuação e FG ----------
       matchPoints: pontos por colocação no placar da equipe FANATIC,
       conforme o tamanho da equipe (1 a 8 jogadores). Derrota = lossPoint.
       Cada partida aprovada guarda uma cópia da tabela usada.
       matchFg: FANATIC GOLD por partida (vitória: 1º = first, 2º ao 8º = others;
       derrota = 0). O FG fica disponível para resgate por fgWindowMin. */
    matchPoints: {
      lossPoint: 1,
      win: {
        1: [1],
        2: [2, 1],
        3: [3, 2, 1],
        4: [4, 3, 2, 1],
        5: [4, 3, 2, 1, 1],
        6: [4, 4, 3, 3, 2, 2],
        7: [4, 4, 4, 4, 3, 3, 3],
        8: [4, 4, 4, 4, 4, 4, 4, 4]
      }
    },
    matchFg: { first: 0.25, others: 0.25, loss: 0, windowMin: 60 },

    /* ---------- Mapas de Point Blank (referência para leitura dos prints) ---------- */
    pbMaps: [
      'Luxville', 'SandStorm', 'Broken Alley', 'Midtown', 'SafeHouse', 'Downtown', 'Mansão Secreta',
      'Red Rock', 'Crimson Creek', 'Shattered', 'Burnville', 'Sandbox', 'Cargo',
      'Mist', 'District', 'Hallway', 'Pit', 'Ruin', 'Factory', 'Outpost', 'Steel Yard',
      'Bunker', 'Cracked', 'Piazza', 'Sub Base', 'Lighthouse', 'Training Camp'
    ],

    /* ---------- Fotos dos mapas de Destruição (galeria da tela inicial) ---------- */
    mapGallery: [
      { name: 'Luxville (X-Mas)', img: 'assets/img/maps/luxville-x-mas.png' },
      { name: 'Villa', img: 'assets/img/maps/villa.png' },
      { name: 'Downtown', img: 'assets/img/maps/downtown.png' },
      { name: 'Luxville', img: 'assets/img/maps/luxville.png' },
      { name: 'Blowcity', img: 'assets/img/maps/blowcity.png' },
      { name: 'Stormtube', img: 'assets/img/maps/stormtube.png' },
      { name: 'Sentrybase', img: 'assets/img/maps/sentrybase.png' },
      { name: 'SandStorm', img: 'assets/img/maps/sandstorm.png' },
      { name: 'Shopping Center', img: 'assets/img/maps/shopping-center.png' },
      { name: 'Outpost', img: 'assets/img/maps/outpost.png' },
      { name: 'Hospital', img: 'assets/img/maps/hospital.png' },
      { name: 'Midtown', img: 'assets/img/maps/midtown.png' },
      { name: 'Cargoship', img: 'assets/img/maps/cargoship.png' },
      { name: 'Airport', img: 'assets/img/maps/airport.png' },
      { name: 'SafeHouse', img: 'assets/img/maps/safehouse.png' },
      { name: 'FalluCity', img: 'assets/img/maps/fallucity.png' },
      { name: 'Marine Wave', img: 'assets/img/maps/marine-wave.png' },
      { name: 'Antiga Doca', img: 'assets/img/maps/antiga-doca.png' },
      { name: 'Broken Alley', img: 'assets/img/maps/broken-alley.png' },
      { name: 'Provence', img: 'assets/img/maps/provence.png' },
      { name: 'Forte Santiago', img: 'assets/img/maps/forte-santiago.png' },
      { name: 'Estrada', img: 'assets/img/maps/estrada.png' },
      { name: 'Cemitério', img: 'assets/img/maps/cemiterio.png' },
      { name: 'Midtown2', img: 'assets/img/maps/midtown2.png' },
      { name: 'Gustav', img: 'assets/img/maps/gustav.png' },
      { name: 'Fábrica de Alum', img: 'assets/img/maps/fabrica-de-alum.png' },
      { name: 'Mansão Secreta', img: 'assets/img/maps/mansao-secreta.png' }
    ],

    /* ---------- TAGs oficiais usadas para reconhecer a equipe FANATIC ---------- */
    matchTags: ['FANATIC', 'FNTC'],

    /* ---------- Últimas partidas do membro ---------- */
    latestMatches: [
      { mode: 'BR 4x4', map: 'Bermuda', result: 'VITÓRIA', placement: '1º lugar', kills: 9, fg: 160, time: 'Hoje, 14:32', status: 'win' },
      { mode: 'X1 Snipe', map: 'Purgatório', result: 'VITÓRIA', placement: '1º lugar', kills: 6, fg: 95, time: 'Hoje, 13:10', status: 'win' },
      { mode: 'Ranqueada 5v5', map: 'Kalahari', result: 'DERROTA', placement: '3º lugar', kills: 11, fg: 0, time: 'Ontem, 21:48', status: 'loss' },
      { mode: 'Ponto Rush', map: 'Alpine', result: 'VITÓRIA', placement: '2º lugar', kills: 14, fg: 120, time: 'Ontem, 20:15', status: 'win' },
      { mode: 'BR 4x4', map: 'Nexterra', result: 'VITÓRIA', placement: '1º lugar', kills: 8, fg: 160, time: 'Ontem, 18:02', status: 'win' }
    ],

    /* ---------- Salas de partida (Partidas) ---------- */
    modos: ['BR 4x4', 'X1 Snipe', 'Ranqueada 5v5', 'Ponto Rush'],
    mapas: ['Bermuda', 'Purgatório', 'Kalahari', 'Alpine', 'Nexterra'],
    matchRooms: [
      { id: 'mr1', mode: 'BR 4x4', map: 'Bermuda', when: 'Hoje, 20:00', status: 'open', slots: 12, filled: 7, prizeFg: 240, entryFg: 0, afterMin: 38, host: 'FANATIC ELITE', room: 'FAN-4821', req: 'Nível 10+' },
      { id: 'mr2', mode: 'X1 Snipe', map: 'Purgatório', when: 'Agora', status: 'live', slots: 2, filled: 2, prizeFg: 300, entryFg: 10, afterMin: 0, host: 'Arena FANATIC', room: 'FAN-4790', req: 'Livre' },
      { id: 'mr3', mode: 'Ranqueada 5v5', map: 'Kalahari', when: 'Hoje, 21:30', status: 'open', slots: 10, filled: 4, prizeFg: 500, entryFg: 15, afterMin: 92, host: 'Arena FANATIC', room: 'FAN-4830', req: 'Nível 25+' },
      { id: 'mr4', mode: 'Ponto Rush', map: 'Alpine', when: 'Hoje, 22:00', status: 'full', slots: 8, filled: 8, prizeFg: 180, entryFg: 0, afterMin: 124, host: 'TROPA DE AÇO', room: 'FAN-4836', req: 'Nível 10+' },
      { id: 'mr5', mode: 'BR 4x4', map: 'Nexterra', when: 'Amanhã, 19:00', status: 'open', slots: 12, filled: 3, prizeFg: 240, entryFg: 0, afterMin: 1290, host: 'FANATIC ELITE', room: 'FAN-4850', req: 'Livre' },
      { id: 'mr6', mode: 'Ranqueada 5v5', map: 'Bermuda', when: 'Ontem, 22:15', status: 'finished', slots: 10, filled: 10, prizeFg: 500, entryFg: 15, afterMin: 0, host: 'Arena FANATIC', room: 'FAN-4764', req: 'Nível 25+' }
    ],

    /* ---------- Brasileirão FANATIC ---------- */
    league: {
      name: 'Brasileirão FANATIC',
      split: 'Série Ouro • Split 2026',
      round: 'Rodada 14 de 18',
      teams: [
        { pos: 1, tag: 'FNT', name: 'FANATIC ELITE', pts: 33, j: 14, v: 11, d: 3, sg: 42, zone: 'leader', tone: 'gold' },
        { pos: 2, tag: 'LOB', name: 'Lobos da Aurora', pts: 30, j: 14, v: 10, d: 4, sg: 31, zone: 'playoff', tone: 'green' },
        { pos: 3, tag: 'TAC', name: 'Tropa de Aço', pts: 27, j: 14, v: 9, d: 5, sg: 24, zone: 'playoff', tone: 'green' },
        { pos: 4, tag: 'SPC', name: 'Spectre Gaming', pts: 24, j: 14, v: 8, d: 6, sg: 11, zone: 'playoff', tone: 'green' },
        { pos: 5, tag: 'LGV', name: 'Legião Verde', pts: 18, j: 14, v: 6, d: 8, sg: -2, zone: 'mid', tone: 'gray' },
        { pos: 6, tag: 'GDM', name: 'Guardiões MG', pts: 15, j: 14, v: 5, d: 9, sg: -9, zone: 'mid', tone: 'gray' },
        { pos: 7, tag: 'CBS', name: 'Cobras do Asfalto', pts: 9, j: 14, v: 3, d: 11, sg: -21, zone: 'out', tone: 'gray' },
        { pos: 8, tag: 'RNB', name: 'Renegados BR', pts: 6, j: 14, v: 2, d: 12, sg: -34, zone: 'out', tone: 'gray' }
      ],
      nextMatches: [
        { home: 'FANATIC ELITE', homeTag: 'FNT', away: 'Lobos da Aurora', awayTag: 'LOB', when: 'Hoje • 20:00', live: true },
        { home: 'Tropa de Aço', homeTag: 'TAC', away: 'Spectre Gaming', awayTag: 'SPC', when: 'Amanhã • 19:30', live: false },
        { home: 'Legião Verde', homeTag: 'LGV', away: 'Guardiões MG', awayTag: 'GDM', when: 'Qua • 21:00', live: false },
        { home: 'Cobras do Asfalto', homeTag: 'CBS', away: 'Renegados BR', awayTag: 'RNB', when: 'Qui • 18:00', live: false }
      ],
      results: [
        { home: 'FANATIC ELITE', away: 'Tropa de Aço', hs: 3, as: 1 },
        { home: 'Spectre Gaming', away: 'Legião Verde', hs: 2, as: 2 },
        { home: 'Guardiões MG', away: 'Cobras do Asfalto', hs: 1, as: 0 },
        { home: 'Renegados BR', away: 'Lobos da Aurora', hs: 0, as: 3 }
      ],
      scorers: [
        { name: 'NeghajuFNTC', initials: 'NE', tone: 'gold', team: 'FANATIC ELITE', goals: 148 },
        { name: 'GrowllarFNTC', initials: 'GR', tone: 'gold', team: 'LOBOS DA AURORA', goals: 131 },
        { name: 'MaiaFNTC', initials: 'MA', tone: 'green', team: 'TROPA DE AÇO', goals: 119 },
        { name: 'cryForlovFNTC', initials: 'CR', tone: 'green', team: 'SPECTRE GAMING', goals: 104 },
        { name: 'TONYPKSxFNTC', initials: 'TO', tone: 'green', team: 'LEGIÃO VERDE', goals: 96 }
      ]
    },

    /* ---------- Roleta FG ---------- */
    roulette: {
      cost: 0,
      segments: [
        { value: 1, weight: 22, color: '#123414' },
        { value: 5, weight: 20, color: '#191919' },
        { value: 10, weight: 18, color: '#0E2A10' },
        { value: 20, weight: 16, color: '#16241A' },
        { value: 50, weight: 12, color: '#123414' },
        { value: 100, weight: 7, color: '#3B300F' },
        { value: 200, weight: 3, color: '#191919' },
        { value: 500, weight: 2, color: '#4A3A10' }
      ]
    },

    /* ---------- Conquistas (Premiações) ----------
       Valem para todas as contas. As de progresso automático são calculadas
       pelas estatísticas da própria conta. A entrega do FG é automática. */
    achievements: [
      { id: 'ac1', name: '10 vitórias na temporada', desc: 'Vença 10 partidas na temporada.', icon: 'trophy', reward: 2, goal: 10, progress: 0, dynamic: 'wins' },
      { id: 'ac2', name: '200 kills na temporada', desc: 'Alcance 200 abates na temporada.', icon: 'target', reward: 2, goal: 200, progress: 0, dynamic: 'kills' },
      { id: 'ac3', name: 'Jogue 10 partidas na temporada', desc: 'Dispute 10 partidas na temporada.', icon: 'gamepad', reward: 1, goal: 10, progress: 0, dynamic: 'matches' },
      { id: 'ac4', name: 'Jogue 50 partidas na temporada', desc: 'Dispute 50 partidas na temporada.', icon: 'gamepad', reward: 1, goal: 50, progress: 0, dynamic: 'matches' },
      { id: 'ac5', name: 'Seja TOP 1', desc: 'Alcance o 1º lugar no ranking da temporada.', icon: 'crown', reward: 5, goal: 1, progress: 0, dynamic: 'top1' },
      { id: 'ac6', name: 'Seja TOP 2', desc: 'Alcance o 2º lugar no ranking da temporada.', icon: 'medal', reward: 3, goal: 1, progress: 0, dynamic: 'top2' },
      { id: 'ac7', name: 'Seja TOP 3 a 10', desc: 'Termine entre o 3º e o 10º lugar no ranking da temporada.', icon: 'star', reward: 0, goal: 1, progress: 0, dynamic: 'top10' },
      { id: 'ac8', name: 'Gire 10x a roleta', desc: 'Gire a roleta de FG 10 vezes.', icon: 'wheel', reward: 2, goal: 10, progress: 0, dynamic: 'spins' },
      { id: 'ac9', name: 'Envie 50 partidas válidas', desc: 'Envie 50 partidas aprovadas pelo sistema de prints.', icon: 'send', reward: 5, goal: 50, progress: 0, dynamic: 'prints' }
    ],

    /* ---------- Quadro de medalhas (Premiações) ---------- */
    medalBoard: [
      { name: 'NeghajuFNTC', initials: 'NE', tone: 'gold', gold: 14, silver: 6, bronze: 3, me: true },
      { name: 'GrowllarFNTC', initials: 'GR', tone: 'gold', gold: 11, silver: 8, bronze: 4 },
      { name: 'MaiaFNTC', initials: 'MA', tone: 'green', gold: 9, silver: 7, bronze: 6 },
      { name: 'cryForlovFNTC', initials: 'CR', tone: 'green', gold: 7, silver: 5, bronze: 8 },
      { name: 'TONYPKSxFNTC', initials: 'TO', tone: 'green', gold: 6, silver: 9, bronze: 5 }
    ],

    premiumPrizes: [
      { icon: 'crown', place: 'top1', title: 'Skin Lendária Gold Champion', text: 'Exclusiva para o campeão da Temporada 07.', tag: '1º lugar' },
      { icon: 'gem', place: 'top3', title: 'Título “Lenda da Arena”', text: 'Título animado exibido no perfil e no ranking.', tag: 'Top 3' },
      { icon: 'coins', place: 'top4-10', title: 'Caixa de 1.000 FG', text: 'Crédito instantâneo para usar na Loja e na Roleta.', tag: 'Top 10' }
    ],

    /* ---------- Loja ---------- */
    storeCategories: [
      { id: 'all', label: 'Todos', icon: 'layers' },
      { id: 'reetfps', label: 'REETFPS', icon: 'shield-check' },
      { id: 'pbcash', label: 'PB Cash', icon: 'coins' },
      { id: 'roleta', label: 'Roleta', icon: 'wheel' },
      { id: 'mascotes', label: 'Mascotes 3D', icon: 'paw' },
      { id: 'dobros', label: 'Itens em Dobro', icon: 'sparkles' }
    ],
    products: [
      { id: 'reetfps-1d', name: 'REETFPS 1D', desc: 'Acesso REETFPS por 1 dia.', category: 'reetfps', catLabel: 'REETFPS', price: 400, currency: 'fg', icon: 'zap', media: 'neon', consumable: true },
      { id: 'reetfps-7d', name: 'REETFPS 7D', desc: 'Acesso REETFPS por 7 dias.', category: 'reetfps', catLabel: 'REETFPS', price: 2000, currency: 'fg', icon: 'flame', media: 'neon', consumable: true },
      { id: 'reetfps-30', name: 'REETFPS 30', desc: 'Acesso REETFPS por 30 dias.', category: 'reetfps', catLabel: 'REETFPS', price: 6000, currency: 'fg', icon: 'rocket', media: 'gold', consumable: true },
      { id: 'pb-6000', name: 'PB CASH X 6,000', desc: 'Pacote de 6.000 PB Cash.', category: 'pbcash', catLabel: 'PB Cash', price: 200, currency: 'fg', icon: 'coins', media: 'gold', consumable: true },
      { id: 'pb-10000', name: 'PB CASH X 10,000', desc: 'Pacote de 10.000 PB Cash.', category: 'pbcash', catLabel: 'PB Cash', price: 340, currency: 'fg', icon: 'coins', media: 'gold', consumable: true },
      { id: 'pb-16000', name: 'PB CASH X 16,000', desc: 'Pacote de 16.000 PB Cash.', category: 'pbcash', catLabel: 'PB Cash', price: 520, currency: 'fg', icon: 'coins', media: 'gold', consumable: true },
      { id: 'pb-24000', name: 'PB CASH X 24,000', desc: 'Pacote de 24.000 PB Cash.', category: 'pbcash', catLabel: 'PB Cash', price: 760, currency: 'fg', icon: 'coins', media: 'gold', consumable: true },
      { id: 'pb-36000', name: 'PB CASH X 36,000', desc: 'Pacote de 36.000 PB Cash.', category: 'pbcash', catLabel: 'PB Cash', price: 1120, currency: 'fg', icon: 'coins', media: 'gold', consumable: true },
      { id: 'pb-52000', name: 'PB CASH X 52,000', desc: 'Pacote de 52.000 PB Cash.', category: 'pbcash', catLabel: 'PB Cash', price: 1600, currency: 'fg', icon: 'coins', media: 'gold', consumable: true },
      { id: 'giro-1', name: '1 GIRO NA ROLETA', desc: 'Um giro extra na Roleta de FG, usado antes do saldo em FG.', category: 'roleta', catLabel: 'Roleta', price: 60, currency: 'fg', icon: 'wheel', media: 'neon', consumable: true, effect: 'spin' },
      { id: 'fg-2x', name: 'ITEM DE FG EM DOBRO', desc: 'Dobra todo o FG que você ganhar por 24 horas (vitórias, bônus diário e prêmios da roleta).', category: 'dobros', catLabel: 'Itens em Dobro', price: 2000, currency: 'fg', icon: 'sparkles', media: 'gold', badge: '2x', consumable: true, effect: 'fg-double' },
      { id: 'pts-2x', name: 'ITEM DE PONTOS DA TEMPORADA EM DOBRO', desc: 'Dobra os pontos conquistados nas partidas por 24 horas.', category: 'dobros', catLabel: 'Itens em Dobro', price: 1200, currency: 'fg', icon: 'trending-up', media: 'neon', badge: '2x', consumable: true, effect: 'points-double' },
      { id: 'mascote-dragao-3d', name: 'DRAGÃO 3D FANATIC', desc: 'Mascote 3D exclusivo da arena. Fica vinculado à sua conta e aparece voando ao lado do seu nick no ranking.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 2500, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'dragon3d' },
      { id: 'mascote-fenix-3d', name: 'FÊNIX 3D FANATIC', desc: 'Mascote fênix que voa ao lado do nick, deixando rastro de chamas.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 2800, currency: 'fg', icon: 'flame', media: 'gold', badge: '3D', consumable: false, petId: 'fenix' },
      { id: 'mascote-lobo-3d', name: 'LOBÃO 3D FANATIC', desc: 'Mascote lobo que anda ao lado do nick, latindo suavemente.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 2200, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'lobo' },
      { id: 'mascote-ursinho-3d', name: 'URSINHO DE PELÚCIA 3D', desc: 'Mascote ursinho que fica parado ao lado do nick, fofinho.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 1800, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'ursinho' },
      { id: 'mascote-elefante-3d', name: 'ELEFANTE 3D FANATIC', desc: 'Mascote elefante que anda ao lado do nick, balançando a tromba.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 3000, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'elefante' },
      { id: 'mascote-pinguim-3d', name: 'PINGUIM 3D FANATIC', desc: 'Mascote pinguim que anda lateralmente ao lado do nick.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 2100, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'pinguim' },
      { id: 'mascote-gato-3d', name: 'GATO 3D FANATIC', desc: 'Mascote gato que fica sentado ao lado do nick, miando suavemente.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 1500, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'gato' },
      { id: 'mascote-ourico-3d', name: 'OURINHO 3D FANATIC', desc: 'Mascote ouriço que corre ao lado do nick, erguendo os espinhos.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 2500, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'ourico' },
      { id: 'mascote-coelho-3d', name: 'COELHO 3D FANATIC', desc: 'Mascote coelho que pula ao lado do nick a cada passo.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 1700, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'coelho' },
      { id: 'mascote-raposa-3d', name: 'RAVANA 3D FANATIC', desc: 'Mascote raposa que voa ao lado do nick, rápida e discreta.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 3200, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'raposa' },
      { id: 'mascote-pegaso-3d', name: 'PÊGASO 3D FANATIC', desc: 'Mascote pégaso que voa suavemente sobre o card do membro, deixando poeira de estrelas.', category: 'mascotes', catLabel: 'Mascotes 3D', price: 3500, currency: 'fg', icon: 'paw', media: 'gold', badge: '3D', consumable: false, petId: 'pegaso' }
    ],

    /* ---------- Mascotes ----------
       Catálogo visual dos mascotes. O render 3D fica em pets3d.js; aqui fica
       o vínculo com a Loja (product.petId) e o tipo de animação no ranking. */
    pets: {
      dragon3d: { id: 'dragon3d', name: 'Dragão 3D FANATIC', animation: 'fly', emoji: '🐉' },
      fenix:      { id: 'fenix', name: 'Fênix 3D FANATIC', animation: 'fly', emoji: '🔥' },
      lobo:       { id: 'lobo', name: 'Lobo 3D FANATIC', animation: 'walk', emoji: '🐺' },
      ursinho:    { id: 'ursinho', name: 'Urso de Pelúcia 3D', animation: 'idle', emoji: '🧸' },
      elefante:   { id: 'elefante', name: 'Elefante 3D FANATIC', animation: 'walk', emoji: '🐘' },
      pinguim:    { id: 'pinguim', name: 'Pinguim 3D FANATIC', animation: 'walk', emoji: '🐧' },
      gato:       { id: 'gato', name: 'Gato 3D FANATIC', animation: 'idle', emoji: '😺' },
      ourico:     { id: 'ourico', name: 'Ourinho 3D FANATIC', animation: 'run', emoji: '🦔' },
      coelho:     { id: 'coelho', name: 'Coelho 3D FANATIC', animation: 'jump', emoji: '🐰' },
      raposa:     { id: 'raposa', name: 'Ravena 3D FANATIC', animation: 'fly', emoji: '🦊' },
      pegaso:     { id: 'pegaso', name: 'Pégaso 3D FANATIC', animation: 'fly', emoji: '✨' }
    },
    /* Mascotes 3D desativados no site e na Loja (não aparecem no ranking,
       no pódio, na Loja nem em "Meus itens"). Para reativar, mude para true. */
    petsEnabled: false,
    /* nick normalizado -> petId equipado (estado compartilhado do site). */
    mascots: {},
    storeGoal: { target: 2000, label: 'Meta da Loja • Dezembro' },

    /* ---------- Clã FANATIC: POP XP, nível e ranking ----------
       Tabela de níveis fornecida pelo Master: nível 1 = Liberado (0 XP),
       nível 2 = 115.000.000 e +4.000.000 por nível até o 50 (307.000.000),
       nível 51 = 310.000.000. O XP é atualizado manualmente no ADM. */
    clan: { name: 'eQuipeeFANATIC', rankName: 'BlackOps Battalion', xp: 112320421, rank: 51 },
    clanLevels: (function () {
      var levels = [0, 0];
      for (var n = 2; n <= 50; n++) levels[n] = 115000000 + (n - 2) * 4000000;
      levels[51] = 310000000;
      return levels;
    })(),

    /* ---------- Bingo ---------- */
    bingo: {
      prize: 5,
      ballEvery: 5,   // segundos entre as bolas
      cardPrice: 0,   // FG por cartela (0 = grátis)
      allowed: null   // null = todos os membros com conta
    },

    /* ---------- Sorteios ---------- */
    draws: [
      { id: 'd1', title: 'Setup Gamer Completo', prizeLabel: 'PC Gamer + Monitor 240Hz', desc: 'Bilhete grátis para membros verificados. O ganhador será anunciado ao vivo na arena.', ticketFg: 0, freeTickets: 1, participants: 3420, icon: 'gamepad', tone: 'gold', art: 'assets/img/art-01.jpg', endsInMin: 3180, badge: 'Grátis', featured: true },
      { id: 'd2', title: 'Skin Gold Champion', prizeLabel: 'Skin Lendária Gold Champion', desc: 'A skin mais cobiçada da Temporada 07 direto no seu inventário.', ticketFg: 25, participants: 1284, icon: 'crown', tone: 'gold', art: 'assets/img/art-02.jpg', endsInMin: 480, badge: 'Destaque' },
      { id: 'd3', title: '5.000 FG em Prêmios', prizeLabel: '5.000 FG', desc: 'Três ganhadores dividem o prêmio: 2.500 + 1.500 + 1.000 FG.', ticketFg: 10, participants: 2841, icon: 'coins', tone: 'gold', endsInMin: 1560 },
      { id: 'd4', title: 'Headset Gamer Pro 7.1', prizeLabel: 'Headset Gamer Pro 7.1', desc: 'Som surround 7.1 com microfone removível e ajuste premium.', ticketFg: 20, participants: 967, icon: 'headset', tone: 'gold', art: 'assets/img/art-04.jpg', endsInMin: 6420 }
    ],
    drawWinners: [
      { name: 'GrowllarFNTC', initials: 'GR', tone: 'gold', draw: 'Roleta de FG', prize: '1.000 FG', date: 'Hoje, 11:42' },
      { name: 'MaiaFNTC', initials: 'MA', tone: 'green', draw: 'Sorteio Relâmpago', prize: 'Headset Gamer Pro', date: 'Ontem, 20:10' },
      { name: 'cryForlovFNTC', initials: 'CR', tone: 'green', draw: 'Sorteio de Boas-vindas', prize: '500 FG', date: 'Ontem, 16:35' },
      { name: 'TONYPKSxFNTC', initials: 'TO', tone: 'green', draw: 'Roleta de FG', prize: '500 FG', date: '18 dez, 22:08' }
    ],

    /* ---------- Notificações ----------
       Geradas dinamicamente em app.js (buildNotifications) a partir do estado
       atual do site (saldo, ranking, sorteios, bônus, loja, temporada etc.).
       Cada item reflete os dados ao vivo e é atualizado a cada refresh. */
    notifications: [],

    /* ---------- Cards promocionais de abertura (um por sessão do navegador) ----------
       A ordem é a sequência de rotação: cada vez que o navegador é fechado e
       aberto de novo, o próximo card da lista aparece (nunca o mesmo em seguida).
       Para adicionar/remover, edite a lista e o conteúdo em app.js. */
    sitePromos: [
      { id: 'meta-pb' },
      { id: 'reet-fps' },
      { id: 'perfil-pb' }
    ],
    sitePromoLinks: {
      reet: 'https://reetfps.com/@fanatic',
      whatsapp: 'https://chat.whatsapp.com/2PQMAzBpH3B98FjBNle3ji',
      discord: 'https://discord.gg/Cf9A3XmaC6'
    },

    /* ---------- Eventos da Arena (sidebar direita) ---------- */
    events: [
      { title: 'Sorteio Relâmpago 5.000 FG', text: 'Bilhete por 10 FG • Encerra em breve', badge: 'Ativo', img: 'assets/img/art-04.jpg', route: '#/sorteios' }
    ],

    /* ---------- Área do Auxiliar ---------- */
    auxStats: [
      { icon: 'message', label: 'Chamados abertos', value: '4', tone: 'neon' },
      { icon: 'check-circle', label: 'Resolvidos hoje', value: '12', tone: 'gold' },
      { icon: 'clock', label: 'Tempo médio', value: '8 min', tone: 'neon' },
      { icon: 'star', label: 'Satisfação', value: '96%', tone: 'gold' }
    ],
    auxTickets: [
      { id: '#4821', user: 'MaiaFNTC', subject: 'Não recebi o FG da última vitória', detail: 'Partida BR 4x4 finalizada às 14:32 — prêmio de 160 FG.', priority: 'alta', time: '4 min', status: 'open' },
      { id: '#4820', user: 'RockLeeFANATIC', subject: 'Dúvida sobre regras do Brasileirão', detail: 'Quer entender o critério de desempate da Série Ouro.', priority: 'media', time: '18 min', status: 'open' },
      { id: '#4818', user: 'TONYPKSxFNTC', subject: 'Erro ao entrar na sala FAN-4821', detail: 'Sala aparece como cheia mesmo com vagas disponíveis.', priority: 'alta', time: '32 min', status: 'open' },
      { id: '#4815', user: 'itzFNTC', subject: 'Troca de nick', detail: 'Solicita orientação para usar o item de renomeação.', priority: 'baixa', time: '1 h', status: 'open' }
    ],
    auxReports: [
      { id: 'R-118', target: 'FNTCmatador', reporter: 'cryForlovFNTC', reason: 'Suspeita de uso de programa externo em partida ranqueada.', time: '10 min', status: 'open' },
      { id: 'R-117', target: 'itzFNTC', reporter: 'ViniciusFANATIC', reason: 'Linguagem ofensiva no chat da sala FAN-4790.', time: '48 min', status: 'open' },
      { id: 'R-116', target: 'Maelkar98FANATIC', reporter: 'TONYPKSxFNTC', reason: 'Abandono de partida (AFK) no Ponto Rush.', time: '2 h', status: 'open' }
    ],

    /* ---------- Painel ADM ---------- */
    admStats: [
      { icon: 'users', label: 'Contas criadas', value: '23', delta: '17 membros', tone: 'neon' },
      { icon: 'gamepad', label: 'Partidas registradas', value: '2.080', delta: '1.231 vitórias', tone: 'neon' },
      { icon: 'coins', label: 'FG nas contas', value: '136,3', delta: '1 master • 5 aux.', tone: 'gold' },
      { icon: 'medal', label: 'Pontos no ranking', value: '3.864', delta: 'média de 168', tone: 'gold' }
    ],
    weeklyActivity: [
      { day: 'Seg', value: 62 }, { day: 'Ter', value: 74 }, { day: 'Qua', value: 58 },
      { day: 'Qui', value: 88 }, { day: 'Sex', value: 100 }, { day: 'Sáb', value: 92 }, { day: 'Dom', value: 81 }
    ],
    modeDistribution: [
      { label: 'BR 4x4', value: 42 }, { label: 'Ranqueada 5v5', value: 28 },
      { label: 'X1 Snipe', value: 18 }, { label: 'Ponto Rush', value: 12 }
    ],
    // Contas recentes e ranking são derivados de D.members no fim deste arquivo.
    recentUsers: [],
    admLogs: [
      { time: '15:52', level: 'INFO', tone: 'neon', text: 'Novo membro registrado: GeerenteFANATIC.' },
      { time: '15:44', level: 'INFO', tone: 'neon', text: 'Sala FAN-4830 criada no modo Ranqueada 5v5.' },
      { time: '15:30', level: 'GOLD', tone: 'gold', text: 'Sorteio 5.000 FG: 28 novos bilhetes vendidos.' },
      { time: '15:12', level: 'INFO', tone: 'neon', text: 'Roleta: prêmio de 1.000 FG pago a GrowllarFNTC.' },
      { time: '14:58', level: 'WARN', tone: 'gold', text: 'Tentativa de compra com saldo insuficiente (FNTCmatador).' },
      { time: '14:41', level: 'INFO', tone: 'neon', text: 'Bônus diário resgatado pelos membros da arena.' }
    ]
  };

  /* ==========================================================================
     MEMBROS — CAMPOS DERIVADOS, RANKING E CONTAS RECENTES
     Fonte: exportação "Contas e estatísticas" de 21/12/2026 (UTC).
     ========================================================================== */
  (function buildMembers() {
    var D = FANATIC_DATA;
    D.members.forEach(function (m) {
      m.initials = m.nick.slice(0, 2).toUpperCase();
      m.tone = m.role === 'Membro' ? 'green' : 'gold';
      m.tag = m.role;
      m.matches = (Number(m.wins) || 0) + (Number(m.losses) || 0);
      m.results = Number(m.spinsTotal) || 0;
    });

    /* Chave interna de busca: Unicode NFKC, trim e minúsculas.
       Separada do nick exibido (a grafia canônica nunca é alterada). */
    function nickKey(value) {
      var s = String(value == null ? '' : value).trim();
      try { s = s.normalize('NFKC'); } catch (err) { /* navegador antigo */ }
      return s.toLowerCase();
    }
    D.nickKey = nickKey;

    /* ---------- Nickname canônico: resolve aliases, renames e learning.nickAliases ----------
       Retorna a representação canonicalizada de um nick. Nunca altera o nick exibido,
       mas todas as buscas internas devem usar o canônico para coerência entre conta e membro. */
    function canonicalNick(nick) {
      if (!nick) return nick;
      var nk = nickKey(nick);
      // 0) Aliases canônicos fixos (ex.: deeppfntc → DéeppFNTC, HiggsFANATIC → HiggSFANATIC)
      var coreAliases = { 'deeppfntc': 'DéeppFNTC', 'higgsfanatic': 'HiggSFANATIC' };
      if (coreAliases[nk]) return coreAliases[nk];
      // 1) playerAliases: formato "alias_antigo;nick_canonico"
      var aliases = D.playerAliases || [];
      for (var i = 0; i < aliases.length; i++) {
        var parts = String(aliases[i]).split(';');
        if (parts.length === 2) {
          var aliasOld = parts[0], aliasNew = parts[1];
          if (nickKey(aliasOld) === nk) return aliasNew;
          if (nickKey(aliasNew) === nk) return aliasNew;
        }
      }
      var target = null;
      // 2) learning.nickAliases
      var learning = D.learning || {};
      var lnk = learning.nickAliases || {};
      if (lnk[nick] || lnk[nk]) target = lnk[nick] || lnk[nk];
      // 3) adminData.renames (se disponível no snapshot)
      if (!target) {
        var renames = (D.adminData && D.adminData.renames) || {};
        if (renames[nick] || renames[nk]) target = renames[nick] || renames[nk];
      }
      if (!target) return nick;
      // Nunca segue corrente/loop (A → B → C): se o alvo também é apelido de
      // outro nick diferente, ignora o apelido e mantém o nick original.
      var targetKey = nickKey(target);
      if (targetKey && targetKey !== nk) {
        if (lnk[target] || lnk[targetKey]) return nick;
        var renamesChk = (D.adminData && D.adminData.renames) || {};
        if (renamesChk[target] || renamesChk[targetKey]) return nick;
      }
      return target;
    }
    D.canonicalNick = canonicalNick;

    /* Recalcula o índice a cada rebuild: membros reconhecidos pelo brasão
       em prints (ex.: Alice4K, HiggsFANATIC) entram em D.members depois da
       carga inicial e precisam vincular ao jogador/ranking sem duplicar. */
    var memberByKey = {};
    D.members.forEach(function (m) {
      m.initials = m.nick.slice(0, 2).toUpperCase();
      m.tone = m.role === 'Membro' ? 'green' : 'gold';
      m.tag = m.role;
      m.matches = (Number(m.wins) || 0) + (Number(m.losses) || 0);
      m.results = Number(m.spinsTotal) || 0;
      memberByKey[nickKey(m.nick)] = m;
    });

    var overrides = D.playerOverrides || {};
    var seenKeys = {};
    D.players = (D.playerDirectory || []).map(function (row, i) {
      var parts = String(row).split(';');
      var originalNick = parts[0];
      var origin = parts[1] || 'SEM_CONTA_CATALOGO';
      var key = nickKey(originalNick);
      if (seenKeys[key]) return null; // chave normalizada deve ser única
      seenKeys[key] = true;
      var id = 'pl-' + (i + 1);
      var ov = overrides[id] || null;
      var member = memberByKey[key] || null;
      var hasAccount = !!(member && member.status !== 'Sem conta');
      var display = member ? member.nick : (ov && ov.nick ? ov.nick : originalNick);
      var aliases = (D.playerAliases || []).filter(function (a) {
        return nickKey(String(a).split(';')[1]) === key;
      }).map(function (a) { return String(a).split(';')[0]; });
      if (ov && Array.isArray(ov.aliases)) aliases = aliases.concat(ov.aliases);
      if (originalNick !== display) aliases.push(originalNick);
      return {
        id: id,
        nick: display,
        originalNick: originalNick,
        key: key,
        // Se o jogador tem conta de acesso, a origem real é CONTA_APROVADA
        // (o catálogo/histórico é só de onde ele veio antes de se cadastrar).
        origin: hasAccount ? 'CONTA_APROVADA' : origin,
        account: hasAccount ? member.nick : null,
        aliases: aliases.filter(function (a, idx, arr) { return a && arr.indexOf(a) === idx; }),
        member: member || null
      };
    }).filter(Boolean);

    /* Jogadores criados pelo cadastro (sem entrada no catálogo original). */
    (D.playerExtras || []).forEach(function (ex, idx) {
      var k = nickKey(ex.nick);
      if (seenKeys[k]) return;
      seenKeys[k] = true;
      var member = memberByKey[k] || null;
      var hasAccount = !!(member && member.status !== 'Sem conta');
      D.players.push({
        id: 'np-' + (idx + 1), nick: member ? member.nick : ex.nick, originalNick: ex.nick, key: k,
        origin: hasAccount ? 'CONTA_APROVADA' : 'SEM_CONTA_CATALOGO', account: hasAccount ? member.nick : null, aliases: [], member: member
      });
    });

    /* Membros confirmados pelo brasão do clã em prints (ex.: Alice4K) entram
       no ranking mesmo sem conta e sem estarem no catálogo estático. */
    D.members.forEach(function (m, idx) {
      var k = nickKey(m.nick);
      if (!k || seenKeys[k]) return;
      seenKeys[k] = true;
      var hasAccount = m.status !== 'Sem conta';
      D.players.push({
        id: 'cm-' + (idx + 1), nick: m.nick, originalNick: m.nick, key: k,
        origin: hasAccount ? 'CONTA_APROVADA' : 'SEM_CONTA_HISTORICO', account: hasAccount ? m.nick : null,
        aliases: [], member: m
      });
    });

    D.playerByKey = {};
    D.players.forEach(function (p) { D.playerByKey[p.key] = p; });

    /* Ranking da temporada: SÓ membros confirmados da FANATIC (contas do clã,
       membros com TAG ou sem TAG reconhecidos pelo brasão do clã em prints).
       O catálogo geral (D.players) continua existindo para busca/histórico,
       mas jogador de fora/sem vínculo não entra no ranking. */
    D.ranking = D.players.filter(function (p) {
      if (!p.member) return false;
      var mm = p.member;
      // Contas banidas/bloqueadas/suspensas não entram no ranking.
      // Membros que saíram do clã não entram no ranking da temporada.
      if (mm.pbClanLeft === true) return false;
      return !(mm.role === 'Banido' || mm.status === 'Bloqueada' || mm.status === 'Suspensa');
    }).map(function (p) {
      return Object.assign({}, p.member, { playerId: p.id, hasAccount: true, playerOrigin: p.origin });
    }).sort(function (a, b) {
      return (b.points - a.points) || (b.wins - a.wins) || (b.kills - a.kills) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
    }).map(function (m, i) {
      return Object.assign({}, m, { rank: i + 1 });
    });

    D.recentUsers = D.members.slice().sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    }).slice(0, 5);

    /* Mascote equipado: o mapa compartilhado D.mascots (nick normalizado ->
       petId) é aplicado aos membros e ao ranking a cada rebuild. Só quem tem o
       pet equipado recebe a propriedade; os demais ficam sem mascote. */
    var petsOn = D.petsEnabled !== false;
    var petMap = (petsOn && D.mascots && typeof D.mascots === 'object' && !Array.isArray(D.mascots)) ? D.mascots : {};
    var petCatalog = petsOn ? (D.pets || {}) : {};
    function petFor(nick) {
      var id = petMap[nickKey(nick)];
      id = typeof id === 'string' ? id : '';
      return (id && Object.prototype.hasOwnProperty.call(petCatalog, id)) ? id : '';
    }
    function stampPet(row) {
      var pet = petFor(row.nick);
      if (pet) row.pet = pet;
      else if ('pet' in row) delete row.pet;
    }
    D.members.forEach(stampPet);
    D.ranking.forEach(stampPet);
    D.players.forEach(function (p) { if (p.member) stampPet(p.member); });

    D.rebuild = buildMembers;
  })();

  window.FANATIC_DATA = FANATIC_DATA;
})();
