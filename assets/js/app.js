/* ==========================================================================
   FANATIC ARENA 2.0 — APLICAÇÃO
   Estado (localStorage), roteamento por hash, layout compartilhado,
   modais, toasts, roleta e todas as interações do protótipo.
   ========================================================================== */
(function () {
  'use strict';

  var D = window.FANATIC_DATA;
  var U = window.UI;
  var V = window.FANATIC_VIEWS;
  var H = window.FANATIC_HELPERS;
  var icon = window.icon;
  var esc = U.esc;
  var fmt = U.fmt;

  var STORAGE_KEY = 'fanaticArenaV2.state';
  var STATE_VERSION = 2;
  var HOUR = 3600000;
  var DAY = 86400000;
  var seasonResetJustNow = false;

  /* ==========================================================================
     BASE + EDITOR ADM
     O painel ADM salva alterações em S.adminData (sobreposições ao conteúdo
     original). Toda vez que o estado muda, D é remontado a partir da base.
     ========================================================================== */
  var SELF_NICK = D.canonicalNick(D.user.nick);
  var DEFAULT_MISSION_CONFIG = {
    daily: [
      { id: 'bonus', label: 'Resgate o bônus diário', hint: 'Bônus diário disponível na barra lateral', target: 1, reward: 1 },
      { id: 'print', label: 'Envie 1 print hoje', hint: 'Envie o placar de uma partida', target: 1, reward: 1 },
      { id: 'approved', label: 'Tenha 1 partida aprovada hoje', hint: 'Aguardando leitura/aprovação do print', target: 1, reward: 1 },
      { id: 'spin', label: 'Gire a roleta 1 vez hoje', hint: 'Gire a roleta de FG pelo menos 1 vez hoje', target: 1, reward: 1 }
    ],
    weekly: [
      { id: 'wins', label: 'Vença 50 partidas na semana', hint: 'Partidas aprovadas com vitória', target: 50, reward: 10 },
      { id: 'maps', label: 'Jogue em 5 mapas diferentes', hint: 'Mapas distintos em partidas aprovadas', target: 5, reward: 8 },
      { id: 'prints', label: 'Envie 50 prints na semana', hint: 'Envios feitos por você', target: 50, reward: 10 },
      { id: 'kills', label: 'Mate 150 na semana', hint: 'Abates nas partidas aprovadas da semana', target: 150, reward: 10 }
    ]
  };
  function cloneList(list) { return list.map(function (item) { return Object.assign({}, item); }); }
  var BASE = {
    user: Object.assign({}, D.user),
    members: cloneList(D.members),
    products: cloneList(D.products),
    draws: cloneList(D.draws),
    seasonTiers: cloneList(D.seasonTiers),
    premiumPrizes: cloneList(D.premiumPrizes),
    achievements: cloneList(D.achievements),
    scoring: cloneList(D.scoring),
    matchPoints: JSON.parse(JSON.stringify(D.matchPoints || { lossPoint: 1, win: {} })),
    matchFg: Object.assign({}, D.matchFg || { first: 1, others: 0.25, loss: 0, windowMin: 60 }),
    season: Object.assign({}, D.season),
    roulette: { cost: D.roulette.cost, segments: cloneList(D.roulette.segments) },
    storeGoal: Object.assign({}, D.storeGoal)
  };

  /* Jogadores do clã sem conta no site (catálogo histórico): contam como
     membros do clã nas partidas (pontos), mas não recebem FG/giros. */
  var BASE_MEMBER_NICKS = {};
  BASE.members.forEach(function (m) { BASE_MEMBER_NICKS[D.nickKey ? D.nickKey(m.nick) : String(m.nick).toLowerCase()] = true; });
  var ACTIVE_BASE_KEYS = Object.assign({}, BASE_MEMBER_NICKS);
  var BASE_PLAYER_DIRECTORY = (D.playerDirectory || []).slice();
  var BASE_PLAYER_ALIASES = (D.playerAliases || []).slice();
  function buildDirectoryOnly(rows, baseKeys) {
    var list = [], byKey = {}, seen = {};
    (rows || []).forEach(function (row) {
      var parts = String(row || '').split(';');
      var nick = parts[0];
      var origin = parts[1] || 'SEM_CONTA_CATALOGO';
      if (!nick || origin === 'CONTA_APROVADA') return;
      var k = D.nickKey ? D.nickKey(nick) : String(nick).trim().toLowerCase();
      if (!k || seen[k]) return;
      seen[k] = true;
      if (baseKeys[k]) return;
      list.push(nick);
      byKey[k] = nick;
    });
    return { list: list, byKey: byKey };
  }
  var DIRECTORY_ONLY = buildDirectoryOnly(D.playerDirectory, ACTIVE_BASE_KEYS);
  function directoryOnlyNick(nick) {
    var k = D.nickKey ? D.nickKey(nick) : String(nick || '').trim().toLowerCase();
    return DIRECTORY_ONLY.byKey[k] || null;
  }
  function isDirectoryOnlyPlayer(nick) {
    var canon = directoryOnlyNick(nick);
    if (!canon) return false;
    var k = D.nickKey ? D.nickKey(canon) : String(canon).toLowerCase();
    return !ACTIVE_BASE_KEYS[k];
  }
  function clanMemberNicks() {
    var seen = {}, out = [];
    D.members.forEach(function (m) {
      var k = D.nickKey ? D.nickKey(m.nick) : String(m.nick).toLowerCase();
      if (seen[k]) return; seen[k] = true; out.push(m.nick);
    });
    DIRECTORY_ONLY.list.forEach(function (n) {
      var k = D.nickKey ? D.nickKey(n) : String(n).toLowerCase();
      if (seen[k]) return; seen[k] = true; out.push(n);
    });
    return out;
  }

  function round2(n) { return Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100; }
  function toNum(v, fallback) { var n = Number(v); return isFinite(n) ? n : (fallback || 0); }
  function toInt(v, fallback, min) { var n = Math.round(toNum(v, fallback)); return Math.max(min || 0, n); }

  /* ---------- Foto de perfil ---------- */
  function validPhoto(v) {
    if (typeof v !== 'string') return null;
    var s = v.trim();
    if (!s || s.length > 2500000) return null;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(s)) return s;
    if (/^(https?:\/\/|assets\/)[^\s"'<>]+$/i.test(s)) return s;
    return null;
  }

  /* ==========================================================================
     NOTIFICAÇÕES DINÂMICAS (derivadas do estado atual do site)
     ========================================================================== */
  function dayStamp(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function shortRemaining(ms) {
    ms = Math.max(0, ms);
    var mins = Math.ceil(ms / 60000);
    if (mins >= 1440) {
      var d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60);
      return d + 'd' + (h ? ' ' + h + 'h' : '');
    }
    if (mins >= 60) {
      var hh = Math.floor(mins / 60), mm = mins % 60;
      return hh + 'h' + (mm ? ' ' + mm + ' min' : '');
    }
    return Math.max(1, mins) + ' min';
  }

  /* Cronômetro regressivo do FG: mostra minutos e segundos (ou h:mm:ss quando
     passa de 1 hora), atualizando a cada segundo. */
  function fgCountdownClock(ms) {
    var totalSec = Math.ceil(Math.max(0, Number(ms) || 0) / 1000);
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    return h > 0 ? (h + ':' + pad(m) + ':' + pad(s)) : (pad(m) + ':' + pad(s));
  }
  function fgTimerInner(until) {
    return icon('clock') + '<span class="fg-timer__label">Resgate em</span><span class="fg-timer__clock">' + fgCountdownClock(Number(until) - Date.now()) + '</span>';
  }

  function markRead(id) {
    if (!id) return;
    if (!Array.isArray(S.readNotifications)) S.readNotifications = [];
    if (S.readNotifications.indexOf(id) !== -1) return;
    S.readNotifications.push(id);
    if (S.readNotifications.length > 200) S.readNotifications = S.readNotifications.slice(-200);
  }

  function notifTimeHtml(n) {
    if (n.deadline) {
      return '<span class="notif-item__time" data-notif-deadline="' + Number(n.deadline) + '" data-notif-prefix="' + esc(n.timePrefix || 'Encerra em ') + '">' + esc(n.time) + '</span>';
    }
    return '<span class="notif-item__time">' + esc(n.time) + '</span>';
  }

  function buildNotifications() {
    if (!S || !D.user) return [];
    var now = Date.now();
    var list = [];
    var u = D.user;

    /* 1) Bônus diário (disponível x resgatado hoje) */
    var bonusId = 'n-bonus-' + dayStamp(now);
    if (U.isSameDay(S.lastBonusDate, now)) {
      list.push({
        id: bonusId, icon: 'gift', tone: 'neon', priority: 60, at: S.lastBonusDate,
        title: 'Bônus diário resgatado',
        text: 'Você garantiu +' + fmt(S.lastBonusAmount || H.bonusAmount(S)) + ' FG hoje. Volte amanhã para o próximo bônus.',
        time: U.timeAgo(S.lastBonusDate), route: '#/inicio'
      });
    } else {
      list.push({
        id: bonusId, icon: 'gift', tone: 'gold', priority: 100, at: now,
        title: 'Bônus diário disponível',
        text: 'Seu bônus de ' + fmt(H.bonusAmount(S)) + ' FG está esperando por você.',
        time: 'Agora', route: '#/inicio'
      });
    }

    /* 2) Posição no ranking da temporada */
    var selfRow = D.ranking.filter(function (r) { return r.nick === SELF_NICK; })[0];
    if (selfRow) {
      var pos = selfRow.rank, pts = selfRow.points, leader = D.ranking[0];
      var rankTitle, rankText;
      if (pos === 1) {
        rankTitle = 'Você lidera o ranking!';
        rankText = u.nick + ' está em 1º lugar na Temporada ' + D.season.number + ' com ' + fmt(pts) + ' pontos.';
      } else if (pos <= 3) {
        rankTitle = 'Você está no pódio!';
        rankText = u.nick + ' ocupa o ' + pos + 'º lugar com ' + fmt(pts) + ' pontos, a ' + fmt(Math.max(0, (leader ? leader.points : pts) - pts)) + ' pts do líder.';
      } else {
        rankTitle = 'Sua posição no ranking';
        rankText = 'Você está em ' + pos + 'º lugar com ' + fmt(pts) + ' pontos. O pódio começa com ' + fmt(D.ranking[2] ? D.ranking[2].points : pts) + ' pts.';
      }
      list.push({
        id: 'n-rank-' + pos + '-' + pts, icon: pos <= 3 ? 'trending-up' : 'target',
        tone: pos === 1 ? 'gold' : 'neon', priority: 90,
        title: rankTitle, text: rankText, time: 'Atualizado agora', route: '#/temporada'
      });
    }

    /* 3) Conquistas desbloqueadas e ainda não resgatadas (apenas ativas) */
    D.achievements.forEach(function (a) {
      if (a.active === false) return;
      var info = U.achievementInfo(a, S);
      if (info.unlocked && !info.claimed) {
        list.push({
          id: 'n-ach-' + a.id, icon: 'medal', tone: 'gold', priority: 95,
          title: 'Conquista pronta: ' + a.name,
          text: 'Resgate +' + fmt(a.reward) + ' FG em Premiações.',
          time: 'Disponível agora', route: '#/premiacoes'
        });
      }
    });

    /* 4) Sorteios ativos (do que encerra primeiro para o mais distante) */
    var activeDraws = D.draws.map(function (d) {
      return { d: d, dl: S.deadlines['draw-' + d.id] || 0 };
    }).filter(function (x) { return x.dl > now; }).sort(function (a, b) { return a.dl - b.dl; });
    activeDraws.forEach(function (x, i) {
      var d = x.d, tickets = toInt(S.tickets[d.id], 0, 0);
      var ticketTxt = d.ticketFg === 0
        ? 'Bilhete grátis (até ' + fmt(d.freeTickets) + ' por membro)' + (tickets ? ' • Você já garantiu ' + tickets : '')
        : 'Bilhete por ' + fmt(d.ticketFg) + ' FG' + (tickets ? ' • Seus bilhetes: ' + tickets : '');
      list.push({
        id: 'n-draw-' + d.id, icon: 'ticket', tone: d.tone === 'gold' ? 'gold' : 'neon',
        priority: 86 - Math.min(i, 6),
        title: d.title,
        text: d.prizeLabel + ' • ' + ticketTxt + '.',
        time: 'Encerra em ' + shortRemaining(x.dl - now),
        deadline: x.dl, timePrefix: 'Encerra em ', route: '#/sorteios'
      });
    });

    /* 5) Gold em Dobro (ativo x disponível) */
    if (H.goldActive(S)) {
      list.push({
        id: 'n-gold-active-' + S.goldDoubleUntil, icon: 'sparkles', tone: 'gold', priority: 78,
        title: 'Gold em Dobro ativo',
        text: 'Multiplicador 2x de FG ligado. Termina em ' + shortRemaining(S.goldDoubleUntil - now) + '.',
        time: 'Ativo agora', route: '#/loja'
      });
    } else {
      list.push({
        id: 'n-gold-available', icon: 'sparkles', tone: 'gold', priority: 72,
        title: 'Gold em Dobro disponível',
        text: 'Ative o multiplicador e dobre seus ganhos em FG por 24 horas.',
        time: 'Disponível agora', route: '#/loja'
      });
    }

    /* 6) Pontos em Dobro (somente enquanto ativo) */
    if (H.pointsActive(S)) {
      list.push({
        id: 'n-points-active-' + S.pointsDoubleUntil, icon: 'trending-up', tone: 'gold', priority: 70,
        title: 'Pontos em Dobro ativo',
        text: 'Seus pontos em partidas estão sendo dobrados. Termina em ' + shortRemaining(S.pointsDoubleUntil - now) + '.',
        time: 'Ativo agora', route: '#/temporada'
      });
    }

    /* 7) Giros bônus disponíveis */
    var spins = toInt(S.bonusSpins, 0, 0);
    if (spins > 0) {
      list.push({
        id: 'n-spins', icon: 'wheel', tone: 'neon', priority: 62,
        title: 'Giros bônus disponíveis',
        text: 'Você tem ' + fmt(spins) + ' giro' + (spins > 1 ? 's' : '') + ' bônus na Roleta de FG, usados antes do saldo em FG.',
        time: 'Disponível agora', route: '#/roleta'
      });
    }

    /* 8) Meta do Clã (POP XP) */
    var clanNotif = S.clan || { xp: 0, rank: null };
    var clanNotifLv = U.clanLevel(clanNotif.xp);
    list.push({
      id: 'n-clan-' + clanNotifLv.level, icon: 'crown', tone: 'gold', priority: 58,
      title: 'Meta do Clã • Nível ' + clanNotifLv.level,
      text: fmt(clanNotif.xp) + ' XP' + (clanNotifLv.next != null ? ' • faltam ' + fmt(clanNotifLv.toNext) + ' XP para o nível ' + (clanNotifLv.level + 1) : ' • nível máximo') + (clanNotif.rank ? ' • TOP ' + clanNotif.rank + ' no ranking' : '') + '.',
      time: 'Atualizado agora', route: '#/inicio'
    });

    /* 9) Temporada (nome, número, prêmios e dias restantes) */
    var seasonLeft = Math.max(0, (S.deadlines.seasonEnd || now) - now);
    var seasonDays = Math.ceil(seasonLeft / DAY);
    var seasonTitle = seasonDays > 3 ? 'Temporada ' + D.season.number + ' em andamento'
      : (seasonDays > 0 ? 'Reta final da Temporada ' + D.season.number : 'Temporada ' + D.season.number + ' encerrada');
    list.push({
      id: 'n-season-' + D.season.number, icon: 'trophy', tone: 'gold', priority: 40,
      title: seasonTitle,
      text: D.season.name + ' • ' + fmt(D.season.prizePool) + ' FG em prêmios' +
        (seasonDays > 0 ? ' • termina em ' + seasonDays + (seasonDays === 1 ? ' dia' : ' dias') : ' • encerrada') + '.',
      time: seasonDays > 0 ? 'Encerra em ' + shortRemaining(seasonLeft) : 'Encerrada', route: '#/temporada'
    });

    /* 10) Roleta (custo, faixas e prêmio máximo atuais) */
    var maxSeg = D.roulette.segments.reduce(function (m, s) { return Math.max(m, Number(s.value) || 0); }, 0);
    list.push({
      id: 'n-roulette', icon: 'wheel', tone: 'gold', priority: 30,
      title: 'Roleta de FG: até ' + fmt(maxSeg) + ' FG',
      text: 'Cada giro custa ' + fmt(D.roulette.cost) + ' FG e há ' + D.roulette.segments.length + ' faixas de prêmios.',
      time: 'Regras atuais', route: '#/roleta'
    });

    /* 11) Prints de partida — notificações individuais (só quem recebeu pontos/FG) */
    if (S.matchPrints && S.matchPrints.length) {
      var myNick = SELF_NICK || u.nick;
      var myKey = reactionKey(myNick);
      var isMineOwner = function (m) { return !!m && !!myKey && reactionKey(m.owner || '') === myKey; };
      var isCreditedForMe = function (m) {
        if (!m || !m.credited || typeof m.credited !== 'object') return false;
        return Object.keys(m.credited).some(function (k) { return m.credited[k] && reactionKey(k) === myKey; });
      };
      var myAwardsOf = function (m) {
        return (m && Array.isArray(m.awards)) ? m.awards.filter(function (a) { return a && a.nick && reactionKey(a.nick) === myKey; }) : [];
      };
      var processingPrints = 0, pendingPrints = 0;
      var claimablePrints = [];
      S.matchPrints.forEach(function (m) {
        if (!m) return;
        var mineOwner = isMineOwner(m);
        if (m.status === 'processing') {
          if (mineOwner) processingPrints++;
        } else if (m.status === 'pending') {
          pendingPrints++;
        } else if (m.status === 'approved' && mineOwner && !m.fgClaimed && !isCreditedForMe(m) && (m.fgAmount > 0)) {
          var until = (m.approvedAt || m.at) + (m.fgWindowMin || (D.matchFg ? D.matchFg.windowMin : 60)) * 60000;
          if (until > now) claimablePrints.push({ m: m, until: until });
        }
      });
      if (processingPrints) {
        list.push({
          id: 'n-print-processing', icon: 'cpu', tone: 'neon', priority: 97,
          title: 'Print em análise',
          text: processingPrints + ' print' + (processingPrints > 1 ? 's' : '') + ' sendo lido' + (processingPrints > 1 ? 's' : '') + ' em segundo plano. Continue usando o site normalmente.',
          time: 'Agora', route: '#/temporada'
        });
      }
      if (claimablePrints.length) {
        var fgTotal = claimablePrints.reduce(function (a, x) { return round2(a + (x.m.fgAmount || 0)); }, 0);
        var nearest = claimablePrints.reduce(function (min, x) { return Math.min(min, x.until); }, Infinity);
        list.push({
          id: 'n-match-fg', icon: 'coins', tone: 'gold', priority: 98,
          title: 'FG de partida para resgatar',
          text: claimablePrints.length + ' partida' + (claimablePrints.length > 1 ? 's' : '') + ' aprovada' + (claimablePrints.length > 1 ? 's' : '') + ' • +' + fmt(fgTotal) + ' FG. Resgate antes do prazo expirar.',
          time: 'Resgatar em ' + shortRemaining(nearest - now),
          deadline: nearest, timePrefix: 'Resgatar em ', route: '#/membro'
        });
      }
      if (pendingPrints && isMaster()) {
        list.push({
          id: 'n-print-pending', icon: 'scan', tone: 'gold', priority: 93,
          title: 'Partidas aguardando conferência',
          text: pendingPrints + ' print' + (pendingPrints > 1 ? 's' : '') + ' com dados inconclusivos. Confira na aba Partidas do Painel ADM.',
          time: 'Pendente agora', route: '#/adm'
        });
      }
      // Resultado dos envios (aprovado / recusado): individual, só para quem jogou/recebeu.
      var myPrintEvents = S.matchPrints.filter(function (m) {
        if (!m) return false;
        if (m.status === 'rejected') return isMineOwner(m);
        if (m.status === 'approved') return myAwardsOf(m).length > 0;
        return false;
      }).sort(function (a, b) {
        return (Number(b.approvedAt || b.reviewedAt || b.at) || 0) - (Number(a.approvedAt || a.reviewedAt || a.at) || 0);
      }).slice(0, 12);
      myPrintEvents.forEach(function (m) {
        if (m.status === 'rejected') {
          list.push({
            id: 'n-print-rej-' + m.id, icon: 'x-circle', tone: 'muted', priority: 80,
            at: m.reviewedAt || m.at, kind: 'event', printId: m.id,
            title: 'Print recusado',
            text: (m.rejectNote || 'A partida não foi aceita.') + ' Toque para ver o print.',
            time: U.timeAgo(m.reviewedAt || m.at), route: '#/membro'
          });
        } else if (m.status === 'approved') {
          var myAwards = myAwardsOf(m);
          var myPts = 0, myFg = 0;
          myAwards.forEach(function (a) {
            myPts += Number(a.pts) || 0;
            myFg += Number(a.fg) || 0;
          });
          var pf = (m.analysis && m.analysis.fields) || {};
          var gainParts = [];
          if (myPts > 0) gainParts.push('+' + fmt(myPts) + ' pt' + (myPts === 1 ? '' : 's'));
          if (myFg > 0) gainParts.push('+' + fmt(myFg) + ' FG');
          list.push({
            id: 'n-print-ok-' + m.id, icon: 'check-circle', tone: 'neon', priority: 74,
            at: m.approvedAt || m.at, kind: 'event', printId: m.id,
            title: 'Partida aprovada' + (myPts > 0 ? ' • +' + fmt(myPts) + ' pts' : ''),
            text: (pf.map ? pf.map + ' • ' : '') + (gainParts.length ? 'Você recebeu ' + gainParts.join(' e ') + '. ' : 'Partida validada. ') + 'Toque para ver o print.',
            time: U.timeAgo(m.approvedAt || m.at), route: '#/membro'
          });
        }
      });
    }

    /* 12) Bingo: abertura, andamento e resultado */
    if (S.bingo) {
      if (S.bingo.status === 'open') {
        list.push({
          id: 'n-bingo-open-' + S.bingo.round, icon: 'bingo', tone: 'gold', priority: 91,
          title: 'Bingo aberto: escolha sua cartela',
          text: (S.bingo.edition ? S.bingo.edition.name : 'Bingo') + ' • prêmio ' + (S.bingo.edition && S.bingo.edition.prizeQty != null ? fmt(S.bingo.edition.prizeQty) + ' FG' : 'da edição') + '.',
          time: 'Agora', route: '#/bingo'
        });
      } else if (S.bingo.status === 'running') {
        list.push({
          id: 'n-bingo-run-' + S.bingo.round, icon: 'wheel', tone: 'neon', priority: 84,
          title: 'Bingo em andamento',
          text: (S.bingo.drawn || []).length + ' bolas sorteadas. Acompanhe e marque sua cartela.',
          time: 'Ao vivo', route: '#/bingo'
        });
      }
      if (S.bingo.winner) {
        list.push({
          id: 'n-bingo-win-' + S.bingo.round + '-' + S.bingo.winner, icon: 'trophy', tone: 'gold', priority: 96,
          title: S.bingo.winner === u.nick ? 'Você ganhou o Bingo!' : 'Resultado do Bingo',
          text: 'Ganhador: ' + S.bingo.winner + '.', time: 'Resultado', route: '#/bingo'
        });
      }
    }

    /* 13) FG/giros recebidos ou enviados por um auxiliar */
    (S.auxGrants || []).slice(0, 8).forEach(function (g) {
      var mine = g.to === u.nick;
      var sent = g.from === u.nick;
      if (!mine && !sent) return;
      list.push({
        id: 'n-aux-' + g.at, icon: 'gift', tone: 'gold', priority: 92, at: g.at,
        kind: 'event',
        title: mine ? 'Você recebeu uma distribuição' : 'Você enviou uma distribuição',
        text: (g.fg ? fmt(g.fg) + ' FG ' : '') + (g.spins ? fmt(g.spins) + ' giro(s) ' : '') + (mine ? 'de ' + g.from : 'para ' + g.to) + '.',
        time: U.timeAgo(g.at), route: mine ? '#/membro' : '#/auxiliar'
      });
    });

    /* 14) Prêmios recebidos */
    (S.myPrizes || []).slice(0, 8).forEach(function (p) {
      list.push({
        id: 'n-prize-' + p.id, icon: p.type === 'spins' ? 'wheel' : 'gift', tone: 'gold', priority: 89, at: p.at,
        title: 'Prêmio recebido: ' + p.label, text: p.source + '.', time: U.timeAgo(p.at), route: '#/membro'
      });
    });

    /* 14a) Pedidos da Loja: entregas pendentes (ADM) e prêmios entregues/aguardando (membro) */
    var ordersAll = Array.isArray(S.storeOrders) ? S.storeOrders : [];
    var pendingOrdersAll = ordersAll.filter(function (o) { return o && o.status !== 'delivered'; });
    if (isMaster() && pendingOrdersAll.length) {
      list.push({
        id: 'n-adm-orders-' + pendingOrdersAll.length, icon: 'send', tone: 'gold', priority: 99,
        title: pendingOrdersAll.length + ' pedido' + (pendingOrdersAll.length > 1 ? 's' : '') + ' aguardando entrega',
        text: 'Compras de REETFPS/PB Cash na Loja precisam de KEY ou PIX. Abra a aba Entregas do Painel ADM.',
        time: 'Ação necessária', route: '#/adm', admTab: 'orders'
      });
    }
    ordersAll.forEach(function (o) {
      if (!o || o.buyer !== u.nick) return;
      var isCash = o.category === 'pbcash';
      if (o.status === 'delivered') {
        list.push({
          id: 'n-order-' + o.id + '-delivered', icon: 'gift', tone: 'gold', priority: 96, at: o.deliveredAt || o.at,
          kind: 'event', title: 'Prêmio da Loja entregue!',
          text: o.name + ' • ' + (isCash ? 'PIX' : 'KEY REETFPS') + ' disponível em Meus prêmios.',
          time: U.timeAgo(o.deliveredAt || o.at), route: '#/membro'
        });
      } else {
        list.push({
          id: 'n-order-' + o.id + '-pending', icon: 'bag', tone: 'neon', priority: 82, at: o.at,
          title: 'Pedido na Loja aguardando entrega',
          text: o.name + ' • o ADM vai enviar ' + (isCash ? 'o PIX' : 'a KEY REETFPS') + '.',
          time: U.timeAgo(o.at), route: '#/membro'
        });
      }
    });

    /* 14b) Movimentações recentes (roleta, Loja, bônus, conquistas...) */
    var LEDGER_META = {
      bonus: { icon: 'gift', route: '#/inicio', title: 'Bônus diário' },
      roleta: { icon: 'wheel', route: '#/roleta', title: 'Roleta de FG' },
      loja: { icon: 'bag', route: '#/loja', title: 'Loja FANATIC' },
      conquista: { icon: 'medal', route: '#/premiacoes', title: 'Conquista' },
      sorteio: { icon: 'ticket', route: '#/sorteios', title: 'Sorteio' },
      sistema: { icon: 'sparkles', route: '#/membro', title: 'Sistema' },
      admin: { icon: 'settings', route: '#/adm', title: 'Ajuste do ADM' }
    };
    (S.ledger || []).slice(0, 10).forEach(function (t, i) {
      var meta = LEDGER_META[t.type] || LEDGER_META.sistema;
      var amount = Number(t.amount) || 0;
      var headline = amount > 0 ? 'Você ganhou +' + fmt(amount) + ' FG'
        : amount < 0 ? 'Você usou -' + fmt(Math.abs(amount)) + ' FG'
        : (t.type === 'sorteio' ? 'Bilhete registrado' : (t.type === 'bonus' ? 'Bônus recebido' : (t.type === 'loja' ? 'Entrega da Loja' : 'Atualização da conta')));
      list.push({
        id: 'n-ledger-' + t.at + '-' + amount + '-' + String(t.label || '').length,
        icon: meta.icon,
        tone: amount < 0 ? 'neon' : 'gold',
        priority: 76 - i,
        at: t.at,
        kind: 'event',
        title: headline,
        text: meta.title + ' • ' + t.label,
        time: U.timeAgo(t.at),
        route: meta.route
      });
    });

    /* 15) Sorteios que eu ganhei */
    Object.keys(S.drawResults || {}).forEach(function (id) {
      var res = S.drawResults[id];
      var draw = D.draws.filter(function (d) { return d.id === id; })[0];
      if (!res || res.winner !== u.nick) return;
      list.push({
        id: 'n-draw-win-' + id + '-' + res.at, icon: 'trophy', tone: 'gold', priority: 97, at: res.at,
        title: 'Você ganhou um sorteio!', text: (draw ? draw.title : 'Sorteio') + ' • ' + (res.prize || ''),
        time: U.timeAgo(res.at), route: '#/sorteios'
      });
    });

    /* 16) Premiação da temporada creditada */
    if (S.seasonPayout && S.seasonPayout.season === D.season.number && (S.seasonPayout.total || S.seasonPayout.pending)) {
      list.push({
        id: 'n-season-payout-' + S.seasonPayout.deadline, icon: 'trophy', tone: 'gold', priority: 94, at: S.seasonPayout.at || now,
        title: 'Premiação da temporada creditada',
        text: fmt(S.seasonPayout.total) + ' FG recebidos pela colocação.' + (S.seasonPayout.pending ? ' ' + S.seasonPayout.pending + ' prêmio(s) REET/PB Cash para entrega.' : ''),
        time: 'Automático', route: '#/temporada'
      });
    }

    var EVENT_IDS = /^(n-aux-|n-prize-|n-order-|n-draw-win-|n-season-payout-|n-match-fg-|n-print-|n-bingo-win-|n-bingo-open-)/;
    list.forEach(function (n) {
      if (!n.at) n.at = now;
      if (EVENT_IDS.test(n.id) || (/^n-bonus-/.test(n.id) && U.isSameDay(S.lastBonusDate, now))) n.kind = 'event';
    });
    list.sort(function (a, b) { return b.priority - a.priority; });
    return list;
  }

  function emptyAdminData() {
    return {
      members: {}, products: {}, draws: {}, seasonTiers: {}, premiumPrizes: {},
      season: {}, scoring: {}, roulette: null, storeGoal: {}, achievements: {},
      matchPoints: null, matchFg: null, missionRewards: {}, missionConfig: null, sections: {}, playerNicks: {}, renames: {}, rankMove: null, logs: []
    };
  }
  function normalizeAdminData(a) {
    var out = emptyAdminData();
    if (!a || typeof a !== 'object') return out;
    ['members', 'products', 'draws', 'seasonTiers', 'premiumPrizes', 'season', 'scoring', 'storeGoal', 'achievements', 'sections', 'playerNicks', 'renames', 'missionRewards', 'missionConfig', 'rankMove'].forEach(function (k) {
      if (a[k] && typeof a[k] === 'object') out[k] = a[k];
    });
    if (a.matchPoints && typeof a.matchPoints === 'object') out.matchPoints = a.matchPoints;
    if (a.matchFg && typeof a.matchFg === 'object') out.matchFg = a.matchFg;
    if (a.roulette && typeof a.roulette === 'object') out.roulette = a.roulette;
    if (Array.isArray(a.logs)) out.logs = a.logs.slice(0, 30);
    return out;
  }

  function adminLog(text, level, tone) {
    if (!S) return;
    var d = new Date();
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    var at = Date.now();
    var entry = {
      id: 'log-' + at.toString(36) + '-' + Math.floor(Math.random() * 900 + 100),
      at: at, time: hh + ':' + mm, level: level || 'INFO', tone: tone || 'neon',
      text: String(text || '')
    };
    S.siteLogs = Array.isArray(S.siteLogs) ? S.siteLogs : [];
    S.siteLogs.unshift(entry);
    if (S.siteLogs.length > 120) S.siteLogs.length = 120;
    if (!S.adminData) return;
    S.adminData.logs = Array.isArray(S.adminData.logs) ? S.adminData.logs : [];
    S.adminData.logs.unshift(entry);
    if (S.adminData.logs.length > 30) S.adminData.logs.length = 30;
  }

  // Espelha saldo, giros bônus e foto da conta logada (S/D.user) nas estruturas exibidas em D.
  function syncLiveSelf() {
    if (!D.user) return;
    D.user.fg = round2(S.fg);
    D.user.bonusSpins = toInt(S.bonusSpins, 0, 0);
    D.user.photo = validPhoto(D.user.photo);
    var row = D.members.filter(function (m) { return m.nick === SELF_NICK; })[0];
    if (row) {
      row.fg = D.user.fg;
      row.bonusSpins = D.user.bonusSpins;
      row.photo = D.user.photo;
    }
    if (typeof D.rebuild === 'function') D.rebuild();
  }

  function nickKeyOf(v) {
    return D.nickKey ? D.nickKey(v) : String(v == null ? '' : v).trim().toLowerCase();
  }

  function resolveRenameWithMap(map, nick) {
    var k = nickKeyOf(nick);
    if (!k || !map || !Object.prototype.hasOwnProperty.call(map, k)) return nick;
    var out = nick, seen = {};
    while (k && map && Object.prototype.hasOwnProperty.call(map, k) && !seen[k]) {
      seen[k] = true;
      var to = String(map[k] == null ? '' : map[k]).trim();
      if (!to) break;
      out = to;
      var nk = nickKeyOf(to);
      if (!nk || nk === k) break;
      k = nk;
    }
    return out;
  }

  function pbKeyFromLegacyPatente(code) {
    var mm = /^pb-(\d+)$/i.exec(String(code || '').trim());
    if (!mm) return '';
    var rankName = (D.pbRanks || {})[Number(mm[1])];
    if (!rankName) return '';
    function nn(v) { try { return String(v == null ? '' : v).normalize('NFKC').trim().toLowerCase(); } catch (e) { return String(v == null ? '' : v).trim().toLowerCase(); } }
    var target = nn(rankName);
    var hit = (D.pbPatents || []).filter(function (p) { return p && nn(p.name) === target; })[0];
    return hit ? hit.key : '';
  }
  function pbPatenteCodeForKey(key) {
    var pat = U.pbPatentInfo(key);
    if (!pat) return '';
    function nn(v) { try { return String(v == null ? '' : v).normalize('NFKC').trim().toLowerCase(); } catch (e) { return String(v == null ? '' : v).trim().toLowerCase(); } }
    var target = nn(pat.name);
    var ranks = D.pbRanks || {};
    var found = '';
    Object.keys(ranks).forEach(function (num) {
      if (!found && nn(ranks[num]) === target) found = 'pb-' + num;
    });
    return found;
  }
  function pbPatentFromLegacyPatente(code) {
    var k = pbKeyFromLegacyPatente(code);
    return k ? U.pbPatentInfo(k) : null;
  }

  function applyAdminData() {
    if (!S) return;
    S.adminData = normalizeAdminData(S.adminData);
    var A = S.adminData;

    /* Renomes feitos pelo ADM (nick/ID): chave antiga normalizada -> novo nick. */
    var renameMap = {};
    var rawRenames = (A.renames && typeof A.renames === 'object' && !Array.isArray(A.renames)) ? A.renames : {};
    Object.keys(rawRenames).forEach(function (k) {
      var from = nickKeyOf(k);
      var to = String(rawRenames[k] == null ? '' : rawRenames[k]).trim();
      if (from && to) renameMap[from] = to;
    });
    function renamed(nick) { return resolveRenameWithMap(renameMap, nick); }

    // Se o proprio nick logado foi renomeado (inclusive em outro dispositivo), acompanha.
    if (S.session && S.session.nick) {
      var selfNow = renamed(S.session.nick);
      if (selfNow && selfNow !== S.session.nick) {
        var oldSelfKey = nickKeyOf(S.session.nick), newSelfKey = nickKeyOf(selfNow);
        S.session.nick = selfNow;
        SELF_NICK = selfNow;
        if (S.savedLoginId && nickKeyOf(S.savedLoginId) === oldSelfKey) S.savedLoginId = selfNow;
        if (S.profiles && oldSelfKey !== newSelfKey && S.profiles[oldSelfKey]) {
          S.profiles[newSelfKey] = S.profiles[newSelfKey] || S.profiles[oldSelfKey];
          delete S.profiles[oldSelfKey];
        }
        if (S.profile && S.profile.nick && nickKeyOf(S.profile.nick) === oldSelfKey) S.profile.nick = selfNow;
      }
    }

    /* Catalogo estatico derivado com os renomes ativos (sem alterar o seed). */
    D.playerDirectory = BASE_PLAYER_DIRECTORY.map(function (row) {
      var parts = String(row).split(';');
      parts[0] = renamed(parts[0]);
      return parts.join(';');
    });
    var aliasRows = [];
    var seenAlias = {};
    function addAliasRow(left, right) {
      left = String(left == null ? '' : left).trim();
      right = String(right == null ? '' : right).trim();
      if (!left || !right || left === right) return;
      var row = left + ';' + right;
      if (seenAlias[row]) return;
      seenAlias[row] = true;
      aliasRows.push(row);
    }
    BASE_PLAYER_ALIASES.forEach(function (row) {
      var s = String(row), i = s.indexOf(';');
      if (i === -1) return;
      addAliasRow(s.slice(0, i), renamed(s.slice(i + 1)));
    });
    // O nick antigo continua como alias (busca de prints e referencias).
    BASE_PLAYER_DIRECTORY.forEach(function (row) {
      var n = String(row || '').split(';')[0];
      var r = renamed(n);
      if (n && r && r !== n) addAliasRow(n, r);
    });
    BASE.members.forEach(function (b) {
      var r = renamed(b.nick);
      if (b.nick && r && r !== b.nick) addAliasRow(b.nick, r);
    });
    D.playerAliases = aliasRows;

    // Chaves-base efetivas (com os novos nicks) para reconhecer membros do cla.
    ACTIVE_BASE_KEYS = {};
    Object.keys(BASE_MEMBER_NICKS).forEach(function (k) { ACTIVE_BASE_KEYS[k] = true; });
    BASE.members.forEach(function (b) { ACTIVE_BASE_KEYS[nickKeyOf(renamed(b.nick))] = true; });
    DIRECTORY_ONLY = buildDirectoryOnly(D.playerDirectory, ACTIVE_BASE_KEYS);

    var handledBaseKeys = {};
    function findMemberOverride(nick) {
      if (Object.prototype.hasOwnProperty.call(A.members, nick)) return A.members[nick];
      var nk = nickKeyOf(nick), hit = null;
      Object.keys(A.members).forEach(function (k) {
        if (!hit && nickKeyOf(k) === nk) hit = A.members[k];
      });
      return hit;
    }

    D.members = BASE.members.map(function (b) {
      var effNick = renamed(b.nick);
      var oldOv = findMemberOverride(b.nick);
      var newOv = effNick !== b.nick ? findMemberOverride(effNick) : null;
      handledBaseKeys[nickKeyOf(b.nick)] = true;
      handledBaseKeys[nickKeyOf(effNick)] = true;
      var ovm = (oldOv && newOv) ? Object.assign({}, oldOv, newOv) : (newOv || oldOv);
      if ((newOv && newOv._deleted) || (!newOv && oldOv && oldOv._deleted)) return null;
      var m = Object.assign({}, b, ovm || {}, { nick: effNick });
      // Hierarquia do clã não rebaixa por override antigo: o login gravava 'Membro'
      // em todos (Master/Auxiliar incluídos), o que escondia os painéis ADM/Auxiliar.
      if (nickKeyOf(effNick) === 'neghajufntc' || b.role === 'Master') m.role = 'Master';
      else if (b.role === 'Auxiliar' && m.role !== 'Master') m.role = 'Auxiliar';
      m.fg = Math.max(0, round2(m.fg));
      m.points = toInt(m.points, b.points, 0);
      m.wins = toInt(m.wins, b.wins, 0);
      m.losses = toInt(m.losses, b.losses, 0);
      m.kills = toInt(m.kills, b.kills, 0);
      m.deaths = toInt(m.deaths, b.deaths, 0);
      m.assists = toInt(m.assists, b.assists, 0);
      m.spinsTotal = toInt(m.spinsTotal, b.spinsTotal, 0);
      m.bonusSpins = toInt(m.bonusSpins, b.bonusSpins, 0);
      m.patente = m.patente ? String(m.patente) : null;
      if (!m.pbRank && m.patente) {
        var legacyPb = pbKeyFromLegacyPatente(m.patente);
        if (legacyPb) m.pbRank = legacyPb;
      }
      m.photo = validPhoto(m.photo);
      if (!m.photo && S.remotePhotos) {
        m.photo = validPhoto(S.remotePhotos[effNick] || S.remotePhotos[b.nick]);
      }
      return m;
    }).filter(Boolean);

    /* Membros do clã sem conta que já pontuaram em partidas (ex.: KhanabS)
       ou foram reconhecidos pelo brasão em um print (ex.: Alice4K): entram
       no ranking com pontos/estatísticas, sem FG nem giros. */
    var addedMemberKeys = {};
    Object.keys(A.members).forEach(function (k) {
      var ovm = A.members[k];
      if (!ovm || typeof ovm !== 'object' || ovm._deleted) return;
      var nk = nickKeyOf(k);
      var disp = renamed(k);
      var dnk = nickKeyOf(disp);
      if (ACTIVE_BASE_KEYS[nk] || ACTIVE_BASE_KEYS[dnk]) return;
      if (handledBaseKeys[nk] || handledBaseKeys[dnk]) return;
      if (addedMemberKeys[nk] || addedMemberKeys[dnk]) return;
      // Conta no site (sessão atual ou lista de contas de /api/players) => "Aprovada".
      var alreadyHasAccount = !!(S.session && S.session.nick && (nickKeyOf(S.session.nick) === nk || nickKeyOf(S.session.nick) === dnk));
      var hasSiteAccount = !!(S.accountNicks && (S.accountNicks[nk] || S.accountNicks[dnk]));
      var statusInit = (alreadyHasAccount || hasSiteAccount) ? 'Aprovada' : 'Sem conta';
      var crestMember = !!ovm._crestMember;
      var pbClanMember = !!ovm.pbClanMember;
      var pbClanLeft = !!ovm.pbClanLeft;
      var canon = directoryOnlyNick(disp) || directoryOnlyNick(k) ||
        ((alreadyHasAccount || hasSiteAccount) ? disp : ((crestMember || pbClanMember || pbClanLeft) ? String(ovm.nick || disp || k).trim() : null));
      if (!canon) return;
      addedMemberKeys[nk] = true;
      addedMemberKeys[dnk] = true;
      var dm = Object.assign({
        nick: canon, role: 'Membro', status: statusInit, createdAt: '', approvedAt: '', lastLogin: null,
        fg: 0, points: 0, wins: 0, losses: 0, matches: 0, kills: 0, deaths: 0, assists: 0,
        patente: null, spinsTotal: 0, bonusSpins: 0, results: 0
      }, ovm, { nick: canon });
      // Um status antigo gravado como "Sem conta" não vale se o nick tem conta.
      if (dm.status === 'Sem conta' && (alreadyHasAccount || hasSiteAccount)) dm.status = 'Aprovada';
      if (nickKeyOf(canon) === 'neghajufntc') dm.role = 'Master';
      if (crestMember) dm._crestMember = true;
      if (pbClanMember) dm.pbClanMember = true;
      if (pbClanLeft) dm.pbClanLeft = true;
      dm.fg = 0; dm.bonusSpins = 0; dm.spinsTotal = 0; dm.results = 0;
      dm.points = toInt(dm.points, 0, 0);
      dm.wins = toInt(dm.wins, 0, 0);
      dm.losses = toInt(dm.losses, 0, 0);
      dm.kills = toInt(dm.kills, 0, 0);
      dm.deaths = toInt(dm.deaths, 0, 0);
      dm.assists = toInt(dm.assists, 0, 0);
      dm.patente = dm.patente ? String(dm.patente) : null;
      if (!dm.pbRank && dm.patente) {
        var legacyPbDm = pbKeyFromLegacyPatente(dm.patente);
        if (legacyPbDm) dm.pbRank = legacyPbDm;
      }
      dm.photo = validPhoto(dm.photo);
      D.members.push(dm);
    });

    /* ---------- Produtos da Loja: base + ajustes + itens adicionados pelo ADM ----------
       Overrides de ids antigos (catálogo demo anterior) que não existem mais são
       ignorados; itens removidos (base) ficam ocultos via _deleted e podem ser
       restaurados; itens criados no ADM (custom) são anexados ao final. */
    function normalizeProduct(p) {
      p.price = Math.max(0, toInt(p.price, 0, 0));
      p.oldPrice = toInt(p.oldPrice, 0, 0);
      p.currency = 'fg';
      p.consumable = p.consumable !== false;
      p.active = p.active !== false;
      p.promoActive = p.promoActive === true;
      p.promoMode = p.promoMode === 'units' ? 'units' : 'time';
      p.promoEndsAt = Math.max(0, toInt(p.promoEndsAt, 0, 0));
      p.promoUnits = Math.max(0, toInt(p.promoUnits, 0, 0));
      p.promoCampaign = String(p.promoCampaign || '');
      if (p.petId && !(D.pets && Object.prototype.hasOwnProperty.call(D.pets, p.petId))) p.petId = '';
      if (p.badgeStyle === 'default') p.badgeStyle = '';
      return p;
    }
    var customProducts = [];
    var knownIds = {};
    BASE.products.forEach(function (b) { knownIds[b.id] = true; });
    Object.keys(A.products).forEach(function (id) {
      var ov = A.products[id];
      if (!ov || typeof ov !== 'object' || ov._deleted) return;
      if (ov.custom) customProducts.push(normalizeProduct(Object.assign({ id: id }, ov)));
    });
    D.products = BASE.products.map(function (b) {
      var ov = A.products[b.id];
      if (ov && ov._deleted) return null;
      var p = normalizeProduct(Object.assign({}, b, ov || {}));
      p.custom = false;
      p.key = p.id;
      return p;
    }).filter(Boolean);
    customProducts.forEach(function (p) { p.custom = true; p.key = p.id; D.products.push(p); });

    /* ---------- Sorteios: base + criados no ADM + removidos/restauráveis ---------- */
    var customDraws = [];
    Object.keys(A.draws).forEach(function (id) {
      var ov = A.draws[id];
      if (!ov || typeof ov !== 'object' || ov._deleted) return;
      if (ov.custom) customDraws.push(Object.assign({ id: id }, ov));
    });
    D.draws = BASE.draws.map(function (b) {
      var ov = A.draws[b.id];
      if (ov && ov._deleted) return null;
      var d = Object.assign({}, b, ov || {});
      d.ticketFg = Math.max(0, toInt(d.ticketFg, b.ticketFg, 0));
      d.freeTickets = toInt(d.freeTickets, b.freeTickets || 1, 0);
      d.participants = toInt(d.participants, b.participants, 0);
      d.endsInMin = Math.max(1, toInt(d.endsInMin, b.endsInMin, 1));
      d.custom = false;
      if (d.badgeStyle === 'default') d.badgeStyle = '';
      return d;
    }).filter(Boolean);
    customDraws.forEach(function (d) {
      d.custom = true;
      d.ticketFg = Math.max(0, toInt(d.ticketFg, 0, 0));
      d.freeTickets = toInt(d.freeTickets, 1, 0);
      d.participants = toInt(d.participants, 0, 0);
      d.endsInMin = Math.max(1, toInt(d.endsInMin, 60, 1));
      if (d.badgeStyle === 'default') d.badgeStyle = '';
      D.draws.push(d);
    });

    /* ---------- Premiações por colocação: base (chave = índice) + faixas do ADM ---------- */
    var tierOv = A.seasonTiers || {};
    var customTiers = [];
    Object.keys(tierOv).forEach(function (k) {
      var ov = tierOv[k];
      if (!ov || typeof ov !== 'object' || ov._deleted) return;
      if (/^c/.test(k)) customTiers.push(ov);
    });
    D.seasonTiers = BASE.seasonTiers.map(function (b, i) {
      var ov = tierOv[String(i)];
      if (ov && ov._deleted) return null;
      var t = Object.assign({}, b, ov || {});
      t.value = Math.max(0, toInt(t.value, b.value, 0));
      t.rewardType = ['fg', 'reet', 'cash'].indexOf(t.rewardType) !== -1 ? t.rewardType : 'fg';
      t.active = t.active !== false;
      t.custom = false;
      t.key = String(i);
      return t;
    }).filter(Boolean);
    customTiers.forEach(function (ov) {
      var t = Object.assign({}, ov);
      t.value = Math.max(0, toInt(t.value, 0, 0));
      t.rewardType = ['fg', 'reet', 'cash'].indexOf(t.rewardType) !== -1 ? t.rewardType : 'fg';
      t.active = t.active !== false;
      t.custom = true;
      t.key = String(ov.key || '');
      D.seasonTiers.push(t);
    });

    /* ---------- Prêmios em destaque: base (chave = índice) + prêmios do ADM ---------- */
    var premOv = A.premiumPrizes || {};
    var customPremium = [];
    Object.keys(premOv).forEach(function (k) {
      var ov = premOv[k];
      if (!ov || typeof ov !== 'object' || ov._deleted) return;
      if (/^c/.test(k)) customPremium.push(ov);
    });
    D.premiumPrizes = BASE.premiumPrizes.map(function (b, i) {
      var ov = premOv[String(i)];
      if (ov && ov._deleted) return null;
      var p = Object.assign({}, b, ov || {});
      p.active = p.active !== false;
      p.custom = false;
      p.key = String(i);
      p.place = ['top1', 'top2', 'top3', 'top4-10'].indexOf(p.place) !== -1 ? p.place : 'top1';
      if (p.badgeStyle === 'default') p.badgeStyle = '';
      return p;
    }).filter(Boolean);
    customPremium.forEach(function (ov) {
      var p = Object.assign({ icon: 'crown' }, ov);
      p.active = p.active !== false;
      p.custom = true;
      p.key = String(ov.key || '');
      p.place = ['top1', 'top2', 'top3', 'top4-10'].indexOf(p.place) !== -1 ? p.place : 'top1';
      if (p.badgeStyle === 'default') p.badgeStyle = '';
      D.premiumPrizes.push(p);
    });

    /* ---------- Conquistas: base (chave = id) + conquistas do ADM ---------- */
    var achOv = A.achievements || {};
    var baseAchIds = {};
    BASE.achievements.forEach(function (b) { baseAchIds[b.id] = true; });
    var customAch = [];
    Object.keys(achOv).forEach(function (k) {
      var ov = achOv[k];
      if (!ov || typeof ov !== 'object' || ov._deleted) return;
      if (!baseAchIds[k]) customAch.push(ov);
    });
    D.achievements = BASE.achievements.map(function (b) {
      var ov = achOv[b.id];
      if (ov && ov._deleted) return null;
      var a = Object.assign({}, b, ov || {});
      a.reward = Math.max(0, toInt(a.reward, b.reward, 0));
      a.goal = Math.max(1, toInt(a.goal, b.goal, 1));
      a.progress = Math.max(0, toInt(a.progress, b.progress, 0));
      a.active = a.active !== false;
      a.custom = false;
      a.key = a.id;
      return a;
    }).filter(Boolean);
    customAch.forEach(function (ov) {
      var a = Object.assign({ icon: 'medal' }, ov);
      a.reward = Math.max(0, toInt(a.reward, 0, 0));
      a.goal = Math.max(1, toInt(a.goal, 1, 1));
      a.progress = Math.max(0, toInt(a.progress, 0, 0));
      a.active = a.active !== false;
      a.custom = true;
      a.key = a.id;
      D.achievements.push(a);
    });

    /* ---------- Regras de partidas (pontos por colocação + FG) ---------- */
    var mpOv = A.matchPoints || null;
    D.matchPoints = JSON.parse(JSON.stringify(BASE.matchPoints));
    if (mpOv) {
      D.matchPoints.lossPoint = Math.max(0, toInt(mpOv.lossPoint, BASE.matchPoints.lossPoint, 0));
      if (mpOv.win && typeof mpOv.win === 'object') {
        Object.keys(mpOv.win).forEach(function (size) {
          var n = parseInt(size, 10);
          if (!(n >= 1 && n <= 8)) return;
          var arr = Array.isArray(mpOv.win[size])
            ? mpOv.win[size].slice(0, n).map(function (v) { return Math.max(0, toInt(v, 0, 0)); })
            : null;
          while (arr && arr.length < n) arr.push(0);
          if (arr) D.matchPoints.win[n] = arr;
        });
      }
    }
    var mfOv = A.matchFg || null;
    D.matchFg = Object.assign({}, BASE.matchFg, mfOv || {});
    D.matchFg.first = Math.max(0, Number(D.matchFg.first) || 0);
    D.matchFg.others = Math.max(0, Number(D.matchFg.others) || 0);
    D.matchFg.loss = Math.max(0, Number(D.matchFg.loss) || 0);
    D.matchFg.windowMin = Math.max(1, toInt(D.matchFg.windowMin, 60, 1));

    /* ---------- Missões: nome, meta e recompensa (FG) ---------- */
    D.missionConfig = JSON.parse(JSON.stringify(DEFAULT_MISSION_CONFIG));
    function applyMissionOverlay(scope, id, ov) {
      if (!ov || typeof ov !== 'object') return;
      var hit = D.missionConfig[scope].filter(function (x) { return x.id === id; })[0];
      if (!hit) return;
      if (ov.label != null && String(ov.label).trim()) hit.label = String(ov.label).trim().slice(0, 80);
      if (ov.hint != null && String(ov.hint).trim()) hit.hint = String(ov.hint).trim().slice(0, 140);
      if (ov.target != null && isFinite(Number(ov.target))) hit.target = Math.max(1, Math.min(9999, Math.round(Number(ov.target))));
      if (ov.reward != null && isFinite(Number(ov.reward))) hit.reward = Math.max(0, Math.min(9999, Math.round(Number(ov.reward) * 100) / 100));
    }
    if (A.missionRewards && typeof A.missionRewards === 'object') {
      var legacyMap = { bonus: ['daily', 'bonus'], print: ['daily', 'print'], approved: ['daily', 'approved'], wins: ['weekly', 'wins'], maps: ['weekly', 'maps'], prints: ['weekly', 'prints'] };
      Object.keys(legacyMap).forEach(function (k) {
        if (A.missionRewards[k] != null) applyMissionOverlay(legacyMap[k][0], legacyMap[k][1], { reward: A.missionRewards[k] });
      });
    }
    if (A.missionConfig && typeof A.missionConfig === 'object') {
      ['daily', 'weekly'].forEach(function (scope) {
        if (!Array.isArray(A.missionConfig[scope])) return;
        A.missionConfig[scope].forEach(function (m) { if (m && m.id) applyMissionOverlay(scope, m.id, m); });
      });
    }

    /* ---------- Seções do site (abas que o Master pode desativar) ----------
       Padrão: Brasileirão desativado; o ADM pode reativar quando quiser. */
    D.sections = { brasileirao: !!(A.sections && A.sections.brasileirao === true) };

    D.season = Object.assign({}, BASE.season, A.season || {});
    D.season.prizePool = Math.max(0, toInt(D.season.prizePool, BASE.season.prizePool, 0));
    D.season.participants = Math.max(0, toInt(D.season.participants, BASE.season.participants, 0));
    D.season.matches = Math.max(0, toInt(D.season.matches, BASE.season.matches, 0));

    D.scoring = BASE.scoring.map(function (b, i) {
      var s = Object.assign({}, b, A.scoring[i] || A.scoring[String(i)] || {});
      s.value = String(s.value == null ? b.value : s.value).trim() || b.value;
      if (/^\d/.test(s.value)) s.value = '+' + s.value;
      return s;
    });

    var rBase = BASE.roulette;
    var rOv = A.roulette || {};
    D.roulette = {
      cost: Math.max(1, toInt(rOv.cost, rBase.cost, 1)),
      segments: rBase.segments.map(function (b, i) {
        var o = (rOv.segments && rOv.segments[i]) || {};
        return {
          value: Math.max(0, toInt(o.value, b.value, 0)),
          weight: Math.max(0, toInt(o.weight, b.weight, 0)),
          color: b.color
        };
      })
    };

    D.storeGoal = Object.assign({}, BASE.storeGoal, A.storeGoal || {});
    D.storeGoal.target = Math.max(1, toInt(D.storeGoal.target, BASE.storeGoal.target, 1));

  /* Compara posições sem depender da ordem das chaves (jsonb do servidor reordena). */
  function stableRankMap(map) {
    if (!map || typeof map !== 'object') return '';
    return Object.keys(map).sort().map(function (k) { return k + ':' + map[k]; }).join('|');
  }

  function syncRankMovement() {
    try {
      var cur = {};
      (D.ranking || []).forEach(function (r) { cur[r.nick] = r.rank; });
      // Fonte compartilhada (sincroniza entre dispositivos). Fallback: localStorage.
      var shared = (S.adminData && S.adminData.rankMove) || {};
      var seen = shared.seen || null;
      var prev = shared.prev || null;
      if (!seen) {
        try { seen = JSON.parse(localStorage.getItem('fanaticArenaV2.rankSeen') || 'null'); } catch (e) {}
      }
      if (!prev) {
        try { prev = JSON.parse(localStorage.getItem('fanaticArenaV2.rankPrev') || 'null'); } catch (e) {}
      }
      var seenSame = seen && stableRankMap(seen) === stableRankMap(cur);
      var changed = false;
      if (!seen) {
        seen = cur; prev = cur; changed = true;
      } else if (!seenSame) {
        prev = seen; seen = cur; changed = true;
      } else {
        prev = prev || seen;
      }
      if (changed) {
        try {
          localStorage.setItem('fanaticArenaV2.rankSeen', JSON.stringify(seen));
          localStorage.setItem('fanaticArenaV2.rankPrev', JSON.stringify(prev));
        } catch (e) {}
        // Persiste no estado compartilhado para todos os dispositivos/verões.
        S.adminData = S.adminData || {};
        S.adminData.rankMove = { seen: seen, prev: prev, at: Date.now() };
        try { save(); } catch (e) {}
      } else {
        // mantém cache local atualizado
        try {
          localStorage.setItem('fanaticArenaV2.rankSeen', JSON.stringify(seen));
          localStorage.setItem('fanaticArenaV2.rankPrev', JSON.stringify(prev));
        } catch (e) {}
      }
      D.rankMove = {};
      (D.ranking || []).forEach(function (r) {
        var p = prev ? prev[r.nick] : null;
        if (p == null) { D.rankMove[r.nick] = 'same'; return; }
        if (p > r.rank) D.rankMove[r.nick] = 'up';
        else if (p < r.rank) D.rankMove[r.nick] = 'down';
        else D.rankMove[r.nick] = 'same';
      });
    } catch (e) { D.rankMove = {}; }
  }

      if (typeof D.rebuild !== 'function') throw new Error('FANATIC_DATA.rebuild ausente em data.js');
    // Apelidos/renomeações do catálogo de jogadores feitas pelo ADM.
    D.playerOverrides = A.playerNicks || {};
    D.playerExtras = S.newPlayers || [];
    D.learning = S.learning && typeof S.learning === 'object' ? S.learning : { nickAliases: {} };
    S.mascots = cleanMascotsLocal(S.mascots);
    syncOwnMascot(false);
    D.mascots = S.mascots;
    D.rebuild();
    syncRankMovement();

    // Conta logada (D.user) reflete a própria linha de membro + overrides de perfil.
    // Usa canonicalNick para que deeppfntc acerte em DéeppFNTC, HiggsFANATIC acerte em HiggSFANATIC, etc.
    D.user = Object.assign({}, BASE.user);
    // Patente oficial sincronizada do Point Blank: adota no perfil do próprio membro.
    try {
      var selfAdminKey = Object.keys(A.members || {}).filter(function (k) {
        var mm = A.members[k];
        return mm && nickKeyOf(mm.nick || k) === nickKeyOf(SELF_NICK);
      })[0];
      var selfAdminOv = selfAdminKey ? A.members[selfAdminKey] : null;
      if (selfAdminOv && selfAdminOv.pbSyncedAt && selfAdminOv.pbRank && String(selfAdminOv.pbRank).toLowerCase() !== String(S.pbRank || '').toLowerCase()) {
        S.pbRank = String(selfAdminOv.pbRank).toLowerCase();
      }
    } catch (ePbSelf) { /* segue */ }
    var selfRow = D.members.filter(function (m) { return D.canonicalNick(m.nick) === SELF_NICK; })[0];
    if (selfRow) {
      ['nick', 'patente', 'pbRank', 'points', 'wins', 'losses', 'matches', 'kills', 'deaths', 'assists', 'spinsTotal', 'results', 'bonusSpins', 'fg'].forEach(function (k) {
        if (selfRow[k] !== undefined) D.user[k] = selfRow[k];
      });
      D.user.plan = selfRow.role;
      D.user.role = selfRow.role === 'Master' ? 'master' : (selfRow.role === 'Auxiliar' ? 'auxiliar' : 'membro');
      D.user.initials = selfRow.initials;
      if (SELF_NICK === D.canonicalNick(selfRow.nick)) D.user.photo = validPhoto(selfRow.photo);
    } else {
      // Conta de acesso sem linha de membro (jogador do catálogo): começa zerada.
      D.user = Object.assign(D.user, {
        nick: SELF_NICK,
        role: 'membro',
        plan: 'Membro',
        initials: String(SELF_NICK).slice(0, 2).toUpperCase(),
        points: 0, wins: 0, losses: 0, matches: 0, kills: 0, deaths: 0, assists: 0,
        spinsTotal: 0, results: 0, bonusSpins: 0
      });
    }
    if (S.profile) D.user = Object.assign(D.user, S.profile);
    // S.profile antigo não pode rebaixar o cargo resolvido pela linha de membro.
    if (selfRow && selfRow.role === 'Master') { D.user.role = 'master'; D.user.plan = 'Master'; }
    else if (selfRow && selfRow.role === 'Auxiliar' && D.user.role !== 'master') { D.user.role = 'auxiliar'; D.user.plan = 'Auxiliar'; }
    if (nickKeyOf(SELF_NICK) === 'neghajufntc') { D.user.role = 'master'; D.user.plan = 'Master'; }
    D.user.photo = validPhoto(D.user.photo);
    var selfRankRow = D.ranking.filter(function (r) { return r.nick === SELF_NICK; })[0];
    D.user.rank = selfRankRow ? selfRankRow.rank : null;
    syncLiveSelf();
    D.notifications = buildNotifications();
  }

  var ROUTES = ['inicio', 'temporada', 'brasileirao', 'roleta', 'premiacoes', 'loja', 'sorteios', 'bingo', 'membro', 'auxiliar', 'adm'];
  var TITLES = {
    inicio: 'Início', temporada: 'Temporada', brasileirao: 'Brasileirão',
    roleta: 'Roleta de FG', premiacoes: 'Premiações', loja: 'Loja', sorteios: 'Sorteios',
    bingo: 'Bingo',
    membro: 'Área do Membro', auxiliar: 'Área do Auxiliar', adm: 'Painel ADM'
  };

  /* ==========================================================================
     ESTADO
     ========================================================================== */
  function resetDeadlines(state, now) {
    var d = {};
    // Temporada oficial: datas fixas definidas pelo Master (data.js).
    d.seasonStart = Date.parse(D.season.startAt) || (now - 44 * DAY);
    d.seasonEnd = Date.parse(D.season.endAt) || (now + 12 * DAY + 6 * HOUR + 42 * 60000 + 18000);
    D.draws.forEach(function (dr) { d['draw-' + dr.id] = now + dr.endsInMin * 60000; });
    D.matchRooms.forEach(function (m) { d['match-' + m.id] = m.afterMin ? now + m.afterMin * 60000 : now; });
    state.deadlines = d;
  }

  function defaultState() {
    var now = Date.now();
    var state = {
      v: STATE_VERSION,
      fg: D.user.fg,
      lastBonusDate: null,
      lastSpinBonusDate: null,
      lastBonusAmount: 0,
      bonusStreak: 3,
      goldDoubleUntil: 0,
      pointsDoubleUntil: 0,
      wheelRotation: 0,
      bonusSpins: D.user.bonusSpins,
      spins: [],
      ledger: [],
      claimedAchievements: [],
      ownedItems: [],
      tickets: {},
      ticketNumbers: {},
      ticketSeq: 14561,
      joinedRooms: [],
      customRooms: [],
      roomFilter: 'all',
      storeCategory: 'all',
      storeSales: 1560,
      promoSold: {},
      pbSync: null,
      siteLogs: [],
      storeOrders: [],
      storeOrdersDeleted: [],
      clan: { name: D.clan.name, rankName: D.clan.rankName, xp: D.clan.xp, rank: D.clan.rank },
      auxTickets: {},
      auxReports: {},
      readNotifications: [],
      celebratedPrints: null,
      rankingSort: 'points',
      rankingPeriod: 'season',
      rankingFull: false,
      admPrintPage: 0,
      admPrintPendingPage: 0,
      admMembersPage: 0,
      session: null,
      accounts: {},
      profiles: {},
      remotePhotos: {},
      auxWallets: {},
      auxGrants: [],
      auxGiven: {},
      savedLoginId: '',
      bingoSound: true,
      myPrizes: [],
      claimedAdminPrizes: [],
      onboarding: { tourSeen: false, dismissed: false },
      missions: {},
      reactions: {},
      mascots: {},
      equippedPet: '',
      bingo: {
        status: 'idle',
        round: 1,
        edition: { name: 'Bingo FANATIC 1.0', prizeType: 'fg', prizeQty: 5, prizeLabel: '', paid: false, cardPrice: 0 },
        mode: 'auto',
        ballEvery: 5,
        drawn: [],
        cards: {},
        checksUsed: {},
        pendingCheck: null,
        winner: null,
        nextBallAt: 0,
        animating: false,
        animBall: null,
        animUntil: 0,
        history: [],
        allowed: null
      },
      matchPrints: [],
      learning: { nickAliases: {} },
      seasonPayout: null,
      admTab: 'overview',
      profile: null,
      pbGoal: null,
      pbRank: '',
      adminData: emptyAdminData(),
      deadlines: {}
    };
    resetDeadlines(state, now);
    return state;
  }

  /* Pedidos da Loja excluídos pelo ADM e itens manuais legados:
     REETFPS/PB Cash são entregas/prêmios (KEY/PIX), não itens de "Meus itens". */
  function isManualStoreProduct(id) {
    var p = (D.products || []).filter(function (x) { return x.id === id; })[0];
    return !!(p && (p.category === 'reetfps' || p.category === 'pbcash'));
  }
  function cleanOwnedItems(list) {
    return (Array.isArray(list) ? list : []).filter(function (id) { return !isManualStoreProduct(id); });
  }
  function cleanPetId(id) {
    if (D.petsEnabled === false) return '';
    var s = String(id == null ? '' : id).trim();
    return (s && D.pets && Object.prototype.hasOwnProperty.call(D.pets, s)) ? s : '';
  }
  function cleanMascotsLocal(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    var ownKey = '';
    try {
      // Durante o loadState() S ainda não existe: nesse momento não há marca
      // "desequipado" a preservar (o equippedPet da conta é a fonte da verdade).
      if (typeof S !== 'undefined' && S && S.session && S.session.nick) ownKey = accountKey(SELF_NICK);
    } catch (eKey) { ownKey = ''; }
    Object.keys(raw).forEach(function (k) {
      var nk = accountKey(k);
      var pet = cleanPetId(raw[k]);
      if (!nk) return;
      if (pet) { out[nk] = pet; return; }
      // Marca explícita de "desequipado" para o próprio nick: o servidor só
      // remove o mascote quando recebe essa chave vazia (evita snapshot velho
      // de outro dispositivo apagar o pet sem intenção).
      if (ownKey && nk === ownKey && String(raw[k] == null ? '' : raw[k]).trim() === '') out[nk] = '';
    });
    return out;
  }
  function cleanOrderIdList(list) {
    var out = [], seen = {};
    (Array.isArray(list) ? list : []).forEach(function (id) {
      var s = String(id == null ? '' : id).trim().slice(0, 60);
      if (!s || seen[s]) return;
      seen[s] = true;
      out.push(s);
    });
    return out.slice(0, 300);
  }
  function sanitizeOrdersFor(state) {
    state.storeOrdersDeleted = cleanOrderIdList(state.storeOrdersDeleted);
    var del = {};
    state.storeOrdersDeleted.forEach(function (id) { del[id] = true; });
    state.storeOrders = (Array.isArray(state.storeOrders) ? state.storeOrders : []).filter(function (o) {
      return o && !del[String(o.id || '')];
    });
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        // Estado antigo (antes da importação das contas reais): recomeça com os dados atuais.
        if (parsed.v !== STATE_VERSION) {
          var fresh = defaultState();
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh)); } catch (errSave) { /* modo privado / cota */ }
          return fresh;
        }
        var merged = Object.assign(defaultState(), parsed);
        if ('gold' in merged) delete merged.gold;
        merged.adminData = normalizeAdminData(parsed.adminData);
        merged.deadlines = Object.assign({}, merged.deadlines, parsed.deadlines || {});

        /* Nova temporada: se a temporada configurada mudou, zera os pontos da
           temporada de todas as contas e reinicia o período oficial. */
        var seasonTag = D.season.number + '|' + (D.season.startAt || '') + '|' + (D.season.endAt || '');
        if (merged.seasonTag !== seasonTag) {
          merged.seasonTag = seasonTag;
          merged.deadlines.seasonStart = Date.parse(D.season.startAt) || merged.deadlines.seasonStart;
          merged.deadlines.seasonEnd = Date.parse(D.season.endAt) || merged.deadlines.seasonEnd;
          merged.seasonPayout = null;
          merged.expiredSeasonEnd = null;
          merged.adminData.season = {};
          D.members.forEach(function (m) {
            var ov = merged.adminData.members[m.nick] || {};
            ov.points = 0;
            merged.adminData.members[m.nick] = ov;
          });
        }

        /* Estatísticas da temporada: partidas, vitórias, derrotas e mortes
           zeram junto com a temporada. Kills e assistências são acumulativos. */
        var statsTag = seasonTag + '|stats1';
        if (merged.seasonStatsTag !== statsTag) {
          merged.seasonStatsTag = statsTag;
          D.members.forEach(function (m) {
            var ov = merged.adminData.members[m.nick] || {};
            ov.wins = 0;
            ov.losses = 0;
            ov.deaths = 0;
            merged.adminData.members[m.nick] = ov;
          });
        }

        if (!merged.deadlines.seasonEnd || merged.deadlines.seasonEnd < Date.now() + 60 * 60000) {
          // Temporada vencida: guarda a data original para pagar a premiação
          // automática antes de reiniciar o contador da demo.
          if (merged.deadlines.seasonEnd && merged.deadlines.seasonEnd <= Date.now()) {
            merged.expiredSeasonEnd = merged.deadlines.seasonEnd;
          }
          resetDeadlines(merged, Date.now());
          merged.customRooms = [];
        }
        merged.matchPrints = Array.isArray(merged.matchPrints) ? merged.matchPrints.slice(0, 40) : [];
        // Prints em análise continuam como "processing": a fila local (IndexedDB)
        // é retomada após a página carregar. Sem imagem local, resumePrintQueue()
        // marca o envio como interrompido para conferência do ADM.
        merged.learning = merged.learning && typeof merged.learning === 'object' ? merged.learning : { nickAliases: {} };
        if (!merged.learning.nickAliases || typeof merged.learning.nickAliases !== 'object') merged.learning.nickAliases = {};
        merged.seasonPayout = merged.seasonPayout && typeof merged.seasonPayout === 'object' ? merged.seasonPayout : null;
        merged.bingo = Object.assign(defaultState().bingo, merged.bingo || {});
        merged.bingo.drawn = Array.isArray(merged.bingo.drawn) ? merged.bingo.drawn : [];
        merged.bingo.history = Array.isArray(merged.bingo.history) ? merged.bingo.history : [];
        merged.bingo.cards = merged.bingo.cards && typeof merged.bingo.cards === 'object' ? merged.bingo.cards : {};
        merged.bingo.checksUsed = merged.bingo.checksUsed && typeof merged.bingo.checksUsed === 'object' ? merged.bingo.checksUsed : {};
        // Com a API ligada, o estado do site compartilhado é a fonte da
        // verdade; só localmente (sem API) reinicia rodando/aberto.
        if (!apiEnabled() && (merged.bingo.status === 'running' || merged.bingo.status === 'open')) {
          merged.bingo.status = 'paused';
          merged.bingo.animating = false;
          merged.bingo.animBall = null;
          merged.bingo.nextBallAt = 0;
        }
        if (!merged.bingo.edition) {
          // Estado antigo do Bingo (antes da edição configurável): migra mantendo o prêmio.
          var oldPrize = Number(merged.bingo.prize) || 5;
          merged.bingo = Object.assign(defaultState().bingo, {
            allowed: merged.bingo.allowed || null,
            edition: Object.assign({}, defaultState().bingo.edition, { prizeQty: oldPrize })
          });
        }
        merged.myPrizes = Array.isArray(merged.myPrizes) ? merged.myPrizes : [];
        merged.claimedAdminPrizes = Array.isArray(merged.claimedAdminPrizes) ? merged.claimedAdminPrizes.map(String).slice(-200) : [];
        merged.mascots = cleanMascotsLocal(merged.mascots);
        merged.equippedPet = cleanPetId(merged.equippedPet);
        merged.siteLogs = Array.isArray(merged.siteLogs) ? merged.siteLogs : [];
        sanitizeOrdersFor(merged);
        merged.ownedItems = cleanOwnedItems(merged.ownedItems);
        merged.clan = Object.assign(defaultState().clan, merged.clan || {});
        merged.ticketNumbers = merged.ticketNumbers && typeof merged.ticketNumbers === 'object' ? merged.ticketNumbers : {};
        merged.ticketSeq = Number(merged.ticketSeq) || 14561;
        // Formato único F-##### (sem duplicar) e completa bilhetes antigos.
        (function () {
          var seq = Math.max(14561, Number(merged.ticketSeq) || 14561);
          var seen = {};
          Object.keys(merged.ticketNumbers).forEach(function (id) {
            merged.ticketNumbers[id] = (Array.isArray(merged.ticketNumbers[id]) ? merged.ticketNumbers[id] : []).map(function (n) {
              var s = String(n);
              if (/^F-\d+$/.test(s) && !seen[s]) { seen[s] = true; seq = Math.max(seq, parseInt(s.slice(2), 10)); return s; }
              return null;
            });
          });
          Object.keys(merged.ticketNumbers).forEach(function (id) {
            merged.ticketNumbers[id] = merged.ticketNumbers[id].map(function (n) {
              if (n) return n;
              do { seq++; } while (seen['F-' + seq]);
              seen['F-' + seq] = true;
              return 'F-' + seq;
            });
          });
          Object.keys(merged.tickets || {}).forEach(function (id) {
            var n = Number(merged.tickets[id]) || 0;
            var arr = merged.ticketNumbers[id] || (merged.ticketNumbers[id] = []);
            while (arr.length < n) {
              do { seq++; } while (seen['F-' + seq]);
              seen['F-' + seq] = true;
              arr.push('F-' + seq);
            }
          });
          merged.ticketSeq = seq;
        })();
        merged.accounts = merged.accounts && typeof merged.accounts === 'object' ? merged.accounts : {};
        merged.profiles = merged.profiles && typeof merged.profiles === 'object' ? merged.profiles : {};
        merged.auxWallets = merged.auxWallets && typeof merged.auxWallets === 'object' ? merged.auxWallets : {};
        merged.auxGrants = Array.isArray(merged.auxGrants) ? merged.auxGrants : [];
        merged.auxGiven = merged.auxGiven && typeof merged.auxGiven === 'object' ? merged.auxGiven : {};
        merged.newPlayers = Array.isArray(merged.newPlayers) ? merged.newPlayers : [];
        // Sorteios com prazo vencido voltam ao prazo original ao recarregar, para a demo continuar utilizável.
        // Sorteios já realizados (com ganhador) permanecem encerrados.
        D.draws.forEach(function (dr) {
          if (merged.drawResults && merged.drawResults[dr.id]) return;
          if (!merged.deadlines['draw-' + dr.id] || merged.deadlines['draw-' + dr.id] <= Date.now()) {
            var drOv = merged.adminData.draws[dr.id];
            var mins = drOv && drOv.endsInMin != null ? Number(drOv.endsInMin) : dr.endsInMin;
            if (!isFinite(mins) || mins < 1) mins = dr.endsInMin;
            merged.deadlines['draw-' + dr.id] = Date.now() + mins * 60000;
          }
        });
        merged.customRooms = (merged.customRooms || []).filter(function (r) {
          return (merged.deadlines['custom-' + r.id] || 0) > Date.now() - 3 * HOUR;
        });
        merged.spinning = false;
        return merged;
      }
    } catch (err) {
      if (window.console) console.warn('Não foi possível carregar o estado salvo:', err);
    }
    return defaultState();
  }

  var S = loadState();
  S.spinning = false;
  // A sessão salva define de quem são os dados ativos.
  if (S.session && S.session.nick) SELF_NICK = D.canonicalNick(S.session.nick);

  function save() {
    // Espelha o saldo da conta logada no registro compartilhado do membro,
    // para o ranking público mostrar o valor real mesmo sem sessão.
    try {
      if (typeof S !== 'object' || S === null) return;
      if (isLoggedIn() && S.adminData && S.adminData.members) {
        // Busca o membro pelo nick canônico (deeppfntc → DéeppFNTC, HiggsFANATIC → HiggSFANATIC, etc.)
        try {
          var selfK = nickKeyOf(SELF_NICK);
          var selfKey = Object.keys(S.adminData.members).find(function (k) { return nickKeyOf(k) === selfK; }) ||
            Object.keys(S.adminData.members).find(function (k) { return D && D.canonicalNick && D.canonicalNick(k) === SELF_NICK; }) || SELF_NICK;
          var selfOv = S.adminData.members[selfKey] || {};
          if (Number(selfOv.fg) !== Number(S.fg)) {
            selfOv.fg = round2(S.fg);
            S.adminData.members[selfKey] = selfOv;
          }
        } catch (e) { /* ignora fallback */ }
      }
    } catch (eMirror) { /* segue */ }
    try {
      // Proteção Safari/iOS: tenta stringificar apenas se S for um objeto simples válido
      if (typeof S === 'object' && S !== null) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(S));
        save.warned = false;
      }
    } catch (err) {
      // Cota cheia / modo privado: avisa uma única vez em vez de falhar em silêncio.
      if (!save.warned) {
        save.warned = true;
        try { toast('Não foi possível salvar', 'O armazenamento do navegador está cheio. Remova prints antigos ou itens para liberar espaço.', 'gold'); } catch (e2) { /* sem DOM */ }
      }
    }
    apiSaveSoon();
    maybeSaveShared();
  }

  function addLedger(type, label, amount, currency) {
    S.ledger.unshift({ type: type, label: label, amount: amount, currency: currency || 'fg', at: Date.now() });
    if (S.ledger.length > 40) S.ledger.length = 40;
  }

  function getUser() {
    return Object.assign({}, D.user, S.profile || {});
  }

  /* ==========================================================================
     ROTEAMENTO
     ========================================================================== */
  var route = 'inicio';

  /* Rotas restritas ao Master (membro normal é redirecionado para o Início). */
  var MASTER_ROUTES = ['auxiliar', 'adm'];

  function isMaster() {
    if (getUser().role === 'master') return true;
    // Master do clã por nick (mesma regra do backend MASTER_NICK).
    try { return !!(isLoggedIn() && nickKeyOf(SELF_NICK) === 'neghajufntc'); } catch (e) { return false; }
  }

  function canAccessAux() {
    var r = getUser().role;
    if (r === 'master' || r === 'auxiliar') return true;
    if (isMaster()) return true;
    // Cargo pela linha de membro (protege contra override/profile antigo rebaixado).
    try {
      var k = nickKeyOf(SELF_NICK);
      var row = (D.members || []).filter(function (mm) { return mm && nickKeyOf(mm.nick) === k; })[0];
      return !!(row && (row.role === 'Master' || row.role === 'Auxiliar'));
    } catch (e) { return false; }
  }

  function currentRoute() {
    var m = (location.hash || '').match(/^#\/([a-z]+)/);
    if (!m || ROUTES.indexOf(m[1]) === -1) return 'inicio';
    if (m[1] === 'adm' && !isMaster()) return 'inicio';
    if (m[1] === 'auxiliar' && !canAccessAux()) return 'inicio';
    if ((m[1] === 'adm' || m[1] === 'auxiliar' || m[1] === 'membro') && !isLoggedIn()) return 'inicio';
    if (m[1] === 'brasileirao' && D.sections && D.sections.brasileirao === false) return 'inicio';
    return m[1];
  }

  /* A aba Partidas foi removida: links antigos (#/partidas) voltam para o Início. */
  function normalizeLegacyHash() {
    var legacy = /^#\/partidas(\/|$|[?#])/.test(location.hash || '');
    var m = (location.hash || '').match(/^#\/([a-z]+)/);
    var blocked = m && ((m[1] === 'adm' && !isMaster()) || (m[1] === 'auxiliar' && !canAccessAux()));
    var needsLogin = m && (m[1] === 'adm' || m[1] === 'auxiliar' || m[1] === 'membro') && !isLoggedIn();
    if (legacy || blocked || needsLogin) {
      try { history.replaceState(null, '', '#/inicio'); } catch (err) { location.hash = '#/inicio'; }
    }
  }

  /* ==========================================================================
     LAYOUT COMPARTILHADO — CABEÇALHO
     ========================================================================== */
  function unreadNotifications() {
    var read = Array.isArray(S.readNotifications) ? S.readNotifications : [];
    return (D.notifications || []).filter(function (n) { return n && read.indexOf(n.id) === -1; });
  }

  function renderNav() {
    var achievementCount = 0;
    if (isLoggedIn()) {
      achievementCount = D.achievements.filter(function (a) {
        if (!a || a.active === false) return false;
        var info = U.achievementInfo(a, S);
        return info.unlocked && !info.claimed;
      }).length;
    }
    document.getElementById('primaryNav').innerHTML = D.tabs.filter(function (t) {
      return !(t.id === 'brasileirao' && D.sections && D.sections.brasileirao === false);
    }).map(function (t) {
      var active = t.id === route;
      var badge = (t.id === 'premiacoes' && achievementCount > 0)
        ? '<span class="nav-tab__badge" aria-label="' + achievementCount + ' conquista' + (achievementCount > 1 ? 's' : '') + ' disponível' + (achievementCount > 1 ? 'eis' : '') + ' para resgate">' + achievementCount + '</span>'
        : '';
      return '<a class="nav-tab' + (active ? ' is-active' : '') + '" href="#/' + t.id + '"' + (active ? ' aria-current="page"' : '') + '>' + icon(t.icon) + '<span>' + esc(t.label) + '</span>' + badge + '</a>';
    }).join('');
  }

  function renderHeaderBits() {
    var u = getUser();
    var unread = unreadNotifications().length;
    var logged = isLoggedIn();

    var notifButton = document.getElementById('notifBtn');
    notifButton.innerHTML = icon('bell') + (unread ? '<span class="icon-btn__count" aria-hidden="true">' + unread + '</span>' : '');
    notifButton.setAttribute('aria-label', unread ? 'Notificações (' + unread + ' não lidas)' : 'Notificações');
    // Número + piscada no sino SOMENTE quando há notificação não lida.
    notifButton.classList.toggle('has-unread', !!(logged && unread > 0));
    notifButton.hidden = !logged;

    document.getElementById('userBtn').innerHTML = logged
      ? U.avatar(u.initials, 'gold', { size: 36, status: true, photo: u.photo || null }) +
        '<span class="user-chip__meta"><span class="user-chip__nick">' + esc(u.nick) + '</span><span class="user-chip__status"><span class="dot dot--online"></span>Online</span></span>' +
        '<span class="user-chip__chev">' + icon('chevron-down') + '</span>'
      : '<span class="user-chip__avatar">' + icon('user') + '</span>' +
        '<span class="user-chip__meta"><span class="user-chip__nick">Entrar</span><span class="user-chip__status"><span class="dot"></span>Offline</span></span>' +
        '<span class="user-chip__chev">' + icon('chevron-down') + '</span>';
  }

  function renderNotifPanel() {
    if (!isLoggedIn()) {
      document.getElementById('notifPanel').innerHTML = '';
      return;
    }
    var unread = unreadNotifications().length;
    var readList = Array.isArray(S.readNotifications) ? S.readNotifications : [];
    // Só mostra notificações ainda não lidas: ao marcar como lida, some do painel.
    var items = (D.notifications || []).filter(function (n) {
      return n && readList.indexOf(n.id) === -1;
    }).map(function (n) {
      return '<button class="notif-item' + (n.tone === 'gold' ? ' notif-item--gold' : '') + '" type="button" data-action="open-notification" data-id="' + n.id + '" data-route="' + n.route + '" data-print="' + esc(n.printId || '') + '" data-adm-tab="' + esc(n.admTab || '') + '">' +
        '<span class="notif-item__icon">' + icon(n.icon) + '</span>' +
        '<span class="notif-item__body"><span class="notif-item__title">' + esc(n.title) + '</span><span class="notif-item__text">' + esc(n.text) + '</span>' + notifTimeHtml(n) + '</span>' +
        '<span class="notif-item__unread" aria-hidden="true"></span>' +
      '</button>';
    }).join('');

    document.getElementById('notifPanel').innerHTML =
      '<div class="dropdown__head">' +
        '<span class="dropdown__title">' + icon('bell') + 'Notificações ' + (unread ? U.badge(unread + ' nova' + (unread > 1 ? 's' : ''), 'gold') : U.badge('Em dia', 'muted')) + '</span>' +
        (unread ? '<button class="card__link" type="button" data-action="read-all-notifs">' + icon('check') + 'Marcar lidas</button>' : '') +
      '</div>' +
      '<div class="dropdown__body" style="display:flex;flex-direction:column;gap:2px">' +
        (items || '<div class="empty">' + icon('bell') + '<strong>Nenhuma notificação nova</strong><span>Elas ficam aqui até você marcar como lida.</span></div>') +
      '</div>' +
      '<div class="dropdown__foot"><button class="btn btn--secondary btn--sm btn--block" type="button" data-action="close-panels">' + icon('check') + 'Fechar painel</button></div>';
  }

  function renderUserPanel() {
    var u = getUser();
    var logged = isLoggedIn();
    var unlocked = D.achievements.filter(function (a) { return U.achievementInfo(a, S).unlocked; }).length;
    document.getElementById('userPanel').innerHTML =
      '<div class="dropdown__user">' + (logged ? U.avatar(u.initials, 'gold', { size: 42, ring: 'gold', photo: u.photo || null }) : '<span class="user-chip__avatar" style="width:42px;height:42px">' + icon('user') + '</span>') +
        '<div style="min-width:0"><div class="dropdown__user-name">' + (logged ? esc(u.nick) : 'Fora da sessão') + '</div><div class="dropdown__user-mail truncate">' + (logged ? esc((u.role === 'master' ? 'Master' : (u.role === 'auxiliar' ? 'Auxiliar' : 'Membro')) + ' • ' + (u.team || 'FANATIC')) : 'Entre para jogar, girar e resgatar') + '</div>' +
          (logged && S.session.nick !== u.nick ? '<div class="dropdown__user-mail truncate" style="color:var(--c-gold-light)">Sessão: ' + esc(S.session.nick) + '</div>' : '') +
        '</div></div>' +
      '<div class="dropdown__sep"></div>' +
      (logged ? '<a class="dropdown__item" href="#/inicio" role="menuitem">' + icon('home') + 'Início<small>Página inicial</small></a>' : '') +
      (logged ? '<a class="dropdown__item" href="#/membro" role="menuitem">' + icon('user') + 'Área do Membro<small>Perfil</small></a>' : '') +
      (logged && canAccessAux() ? '<a class="dropdown__item" href="#/auxiliar" role="menuitem">' + icon('life-buoy') + 'Área do Auxiliar<small>' + (D.auxTickets.filter(function (t) { return (S.auxTickets[t.id] || t.status) !== 'done'; }).length) + '</small></a>' : '') +
      (logged && isMaster() ? '<a class="dropdown__item" href="#/adm" role="menuitem">' + icon('settings') + 'Painel ADM<small>ADM</small></a>' : '') +
      (logged ? '<a class="dropdown__item dropdown__item--gold" href="#/premiacoes" role="menuitem">' + icon('medal') + 'Premiações<small>' + unlocked + '/' + D.achievements.length + '</small></a>' : '') +
      '<a class="dropdown__item" href="#/loja" role="menuitem">' + icon('bag') + 'Loja<small>' + (logged ? 'FG ' + fmt(S.fg) : 'Itens e pacotes') + '</small></a>' +
      '<div class="dropdown__sep"></div>' +
      (isLoggedIn()
        ? '<button class="dropdown__item" type="button" role="menuitem" data-action="logout-session">' + icon('log-out') + 'Sair<small>Sessão ativa</small></button>'
        : '<button class="dropdown__item" type="button" role="menuitem" data-action="login-required" data-feature="entrar no site">' + icon('user') + 'Entrar<small>Fora da sessão</small></button>');
  }

  /* ==========================================================================
     LAYOUT COMPARTILHADO — SIDEBAR ESQUERDA
     ========================================================================== */
  function nextDailyResetTs() {
    var d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
  }

  function teamCardHtml() {
    var now = Date.now();
    var staffList = (D.members || []).filter(function (m) {
      return m && (m.role === 'Master' || m.role === 'Auxiliar') && m.status !== 'Bloqueada' && !m._deleted;
    }).sort(function (a, b) {
      var ra = a.role === 'Master' ? 0 : 1, rb = b.role === 'Master' ? 0 : 1;
      return (ra - rb) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
    });
    var memberList = (D.members || []).filter(function (m) {
      return m && m.role === 'Membro' && m.status !== 'Bloqueada' && m.status !== 'Suspensa' && !m._deleted;
    }).sort(function (a, b) { return String(a.nick).localeCompare(String(b.nick), 'pt-BR'); });
    var presence = S.teamPresence || {};
    function isOnline(nick) {
      if (isLoggedIn() && nick === SELF_NICK) return true;
      var last = Number(presence[nick]) || 0;
      return last > 0 && (now - last) < 50000;
    }
    var onlineMembers = memberList.filter(function (m) { return isOnline(m.nick); });
    var onlineCount = staffList.filter(function (m) { return isOnline(m.nick); }).length + onlineMembers.length;
    function teamRowHtml(m, isMember) {
      var on = isOnline(m.nick);
      var roleCls = isMember ? 'member' : (m.role === 'Master' ? 'master' : 'aux');
      var roleTxt = isMember ? 'Membro FANATIC' : m.role;
      return '<button class="team-member' + (isMember ? ' team-member--member' : '') + '" type="button" data-action="open-member" data-nick="' + esc(m.nick) + '" title="Ver perfil de ' + esc(m.nick) + '">' +
        U.avatar(m.initials || String(m.nick).slice(0, 2).toUpperCase(), m.tone || (m.role === 'Master' ? 'gold' : 'green'), { size: 30, photo: m.photo || null }) +
        '<span class="team-member__body">' +
          '<span class="team-member__name">' + U.memberPrefixIcons(m, { size: 16 }) + '<span class="team-member__nick">' + esc(m.nick) + '</span></span>' +
          '<span class="team-member__role team-member__role--' + roleCls + '">' + esc(roleTxt) + '</span>' +
        '</span>' +
        '<span class="team-member__status ' + (on ? 'is-online' : 'is-offline') + '"><span class="dot' + (on ? ' dot--online' : '') + '"></span>' + (on ? 'Online' : 'Offline') + '</span>' +
      '</button>';
    }
    var rowsHtml = staffList.map(function (m) { return teamRowHtml(m, false); }).join('');
    if (onlineMembers.length) {
      rowsHtml += '<div class="team-topic"><span>Membro FANATIC</span></div>' +
        onlineMembers.map(function (m) { return teamRowHtml(m, true); }).join('');
    }
    return '<section class="card side-card team-card" aria-label="Equipe FANATIC">' +
      '<div class="card__head" style="margin-bottom:8px">' +
        '<h2 class="card__title" style="font-size:13px">' + icon('shield-check') + '<span>Equipe FANATIC</span></h2>' +
        U.badge(onlineCount + ' online', onlineCount ? 'online' : 'muted') +
      '</div>' +
      '<div class="team-list">' + (rowsHtml || '<div class="txt-xs muted">Nenhum Master/Auxiliar cadastrado.</div>') + '</div>' +
    '</section>';
  }

  function partnersCardHtml() {
    var partners = D.partners.map(function (p) {
      var inner = p.logo
        ? '<img class="partner__logo" src="' + p.logo + '" alt="' + esc(p.name) + '" width="803" height="193" loading="lazy">'
        : icon(p.icon) + esc(p.name);
      return p.href
        ? '<a class="partner partner--link" href="' + p.href + '" target="_blank" rel="noopener noreferrer" title="' + esc(p.name) + ' — site oficial">' + inner + '</a>'
        : '<span class="partner" title="Parceiro oficial FANATIC">' + inner + '</span>';
    }).join('');
    return '<section class="card side-card" aria-label="Parceiros oficiais">' +
      '<div class="card__head" style="margin-bottom:10px"><h2 class="card__title" style="font-size:13px">' + icon('shield-check') + '<span>Parceiros Oficiais</span></h2></div>' +
      '<div class="partners-grid">' + partners + '</div>' +
    '</section>';
  }

  function groupsCardHtml() {
    return '<section class="card side-card groups-card" aria-label="Grupos oficiais do clã">' +
      '<div class="card__head groups-card__head">' +
        '<h2 class="card__title" style="font-size:13px">' + icon('users') + '<span>Grupos Oficiais</span></h2>' +
        U.badge(D.groups.length + ' canais', 'gold', 'message') +
      '</div>' +
      '<div class="groups-grid">' + D.groups.map(function (g) {
        var tone = g.tone || (/discord/i.test(g.name) ? 'discord' : (/whats/i.test(g.name) ? 'whatsapp' : ''));
        return '<a class="group-link' + (tone ? ' group-link--' + tone : '') + '" href="' + esc(g.href) + '" target="_blank" rel="noopener noreferrer" aria-label="Entrar no ' + esc(g.name) + ' — ' + esc(g.label) + '">' +
          '<span class="group-link__icon">' + icon(g.icon) + '</span>' +
          '<span class="group-link__body"><span class="group-link__name">' + esc(g.name) + '</span><span class="group-link__label">' + esc(g.label) + '</span></span>' +
          '<span class="group-link__cta"><span class="group-link__cta-txt">Entrar</span>' + icon('arrow-up-right') + '</span>' +
        '</a>';
      }).join('') + '</div>' +
    '</section>';
  }

  /* Assinatura apenas do que a Equipe FANATIC exibe (online/offline), para
     evitar redesenhar a barra lateral inteira a cada batimento de presença. */
  function teamPresenceSignature(presence) {
    var now = Date.now(), out = {};
    (D.members || []).forEach(function (m) {
      if (!m || m._deleted || m.status === 'Bloqueada' || m.status === 'Suspensa' || m.role === 'Banido') return;
      var last = Number((presence || {})[m.nick]) || 0;
      out[m.nick] = (isLoggedIn() && m.nick === SELF_NICK) || (last > 0 && (now - last) < 50000) ? 1 : 0;
    });
    return JSON.stringify(out);
  }

  function renderLeft() {
    var u = getUser();
    var logged = isLoggedIn();
    var claimedToday = U.isSameDay(S.lastBonusDate, Date.now());
    var claimedSpinToday = U.isSameDay(S.lastSpinBonusDate, Date.now());
    var nextReset = nextDailyResetTs();
    var resetCountdown = U.countdown(nextReset, { sm: true, label: 'Próximo resgate disponível' }).replace('data-deadline="', 'data-zero="0" data-deadline="');
    var bonus = H.bonusAmount(S);
    var bonusDay = Math.min(7, claimedToday ? S.bonusStreak : S.bonusStreak + 1);
    var pips = '';
    for (var i = 0; i < 7; i++) {
      var cls = i < S.bonusStreak ? ' is-done' : (i === S.bonusStreak && !claimedToday ? ' is-today' : '');
      pips += '<span class="bonus-card__day' + cls + '"></span>';
    }
    var openAux = D.auxTickets.filter(function (t) { return (S.auxTickets[t.id] || t.status) !== 'done'; }).length;

    var navBlock = '';
    if (logged && (isMaster() || canAccessAux())) {
      var nav = D.sideNav.filter(function (n) { return n.id !== 'adm' || isMaster(); }).map(function (n) {
        var active = route === n.id;
        var extra = n.id === 'adm' ? '<span class="side-link__tag">ADM</span>' : (n.id === 'auxiliar' ? '<span class="side-link__count">' + openAux + '</span>' : '');
        return '<a class="side-link' + (active ? ' is-active' : '') + '" href="#/' + n.id + '"' + (active ? ' aria-current="page"' : '') + '>' + icon(n.icon) + '<span>' + esc(n.label) + '</span>' + extra + '</a>';
      }).join('');
      navBlock =
        '<nav class="card side-nav" aria-label="Navegação lateral">' +
          '<span class="side-nav__label">Navegação</span>' + nav +
        '</nav>';
    }

    var partners = D.partners.map(function (p) {
      var inner = p.logo
        ? '<img class="partner__logo" src="' + p.logo + '" alt="' + esc(p.name) + '" width="803" height="193">'
        : icon(p.icon) + esc(p.name);
      return p.href
        ? '<a class="partner partner--link" href="' + p.href + '" target="_blank" rel="noopener noreferrer" title="' + esc(p.name) + ' — site oficial">' + inner + '</a>'
        : '<span class="partner" title="Parceiro oficial FANATIC">' + inner + '</span>';
    }).join('');

    var sidebarMissions = (H.sidebarMissionCard) ? H.sidebarMissionCard(S) : '';

    /* FG das partidas: o card só aparece quando há FG de print aprovado
       esperando resgate para o membro. Quando está tudo em dia, não aparece. */
    var fgClaimableList = (S.matchPrints || []).filter(function (m) {
      if (!m || m.status !== 'approved') return false;
      return matchFgState(m).state === 'claimable';
    });
    var fgClaimTotal = 0, fgClaimSoon = 0;
    fgClaimableList.forEach(function (m) {
      fgClaimTotal = round2(fgClaimTotal + (Number(matchFgState(m).amount) || 0));
      var untilFg = (m.approvedAt || m.at) + (m.fgWindowMin || (D.matchFg && D.matchFg.windowMin) || 60) * 60000;
      if (!fgClaimSoon || untilFg < fgClaimSoon) fgClaimSoon = untilFg;
    });
    var fgClaimCard = '';
    if (logged && fgClaimableList.length) {
      fgClaimCard = '<section class="card side-claim-card" aria-label="FG a resgatar">' +
        '<div class="side-claim-card__head">' +
          '<span class="side-claim-card__title">' + icon('coins') + 'FG a Resgatar</span>' +
          U.badge(fgClaimableList.length + (fgClaimableList.length === 1 ? ' partida' : ' partidas'), 'gold', 'clock') +
        '</div>' +
        '<div class="side-claim-card__value"><strong>+' + fmt(fgClaimTotal) + '</strong><span>FG</span></div>' +
        '<div class="side-claim-card__timer" data-fg-claim-timer="side" data-until="' + fgClaimSoon + '">' + fgTimerInner(fgClaimSoon) + '</div>' +
        '<p class="side-claim-card__hint">O FG liberado pelos prints aprovados expira se não for resgatado no prazo.</p>' +
        '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="claim-all-match-fg">' + icon('coins') + 'Resgatar tudo (+' + fmt(fgClaimTotal) + ' FG)</button>' +
      '</section>';
    }

    /* Meu Desempenho: posição, pontos, aproveitamento, sequência e distância do próximo. */
    var perfCard = '';
    if (logged) {
      var selfCanonP = D.canonicalNick(SELF_NICK);
      var meRowP = (D.members || []).filter(function (m) { return m && D.canonicalNick(m.nick) === selfCanonP; })[0] || null;
      var meUserP = getUser();
      var myPts = meRowP ? (Number(meRowP.points) || 0) : (Number(meUserP.points) || 0);
      var myWins = meRowP ? (Number(meRowP.wins) || 0) : (Number(meUserP.wins) || 0);
      var myLosses = meRowP ? (Number(meRowP.losses) || 0) : (Number(meUserP.losses) || 0);
      var myRankRow = (D.ranking || []).filter(function (r) { return r && D.canonicalNick(r.nick) === selfCanonP; })[0] || null;
      var myRank = myRankRow ? myRankRow.rank : null;
      var aboveRowP = (myRank && myRank > 1) ? (D.ranking || []).filter(function (r) { return r && r.rank === myRank - 1; })[0] : null;
      var gapPts = aboveRowP ? Math.max(0, Math.round((Number(aboveRowP.points) || 0) - myPts)) : 0;
      var wrP = (myWins + myLosses) > 0 ? Math.round((myWins / (myWins + myLosses)) * 100) : 0;
      var myRecentP = (S.matchPrints || []).filter(function (m) {
        if (!m || m.status !== 'approved') return false;
        return (m.awards || []).some(function (a) { return a && D.canonicalNick(a.nick) === selfCanonP; });
      }).sort(function (a, b) { return (b.approvedAt || b.at || 0) - (a.approvedAt || a.at || 0); });
      var streakN = 0, streakRes = '';
      for (var spi = 0; spi < myRecentP.length; spi++) {
        var rfP = (myRecentP[spi].analysis && myRecentP[spi].analysis.fields) || {};
        var resP = rfP.result === 'win' ? 'win' : (rfP.result === 'loss' ? 'loss' : '');
        if (!resP) continue;
        if (!streakRes) { streakRes = resP; streakN = 1; }
        else if (resP === streakRes) streakN++;
        else break;
      }
      var streakTxt = streakN ? ('Sequência: ' + streakN + ' ' + (streakRes === 'win' ? (streakN === 1 ? 'vitória' : 'vitórias') : (streakN === 1 ? 'derrota' : 'derrotas')) + (streakN === 1 ? ' seguida' : ' seguidas')) : '';
      var streakBadge = streakTxt ? U.badge(streakTxt, streakRes === 'win' ? 'online' : 'live', streakRes === 'win' ? 'trending-up' : 'trending-down') : '';
      perfCard = '<section class="card side-perf" aria-label="Meu desempenho">' +
        '<div class="card__head" style="margin-bottom:8px">' +
          '<h2 class="card__title">' + icon('gauge') + '<span>Meu Desempenho</span></h2>' +
          U.badge(myRank ? ('#' + myRank + ' no ranking') : 'Sem ranking', myRank ? 'gold' : 'muted', 'trophy') +
        '</div>' +
        '<div class="side-perf__grid">' +
          '<div class="side-perf__stat side-perf__stat--gold"><span>Pontos</span><strong>' + fmt(myPts) + '</strong></div>' +
          '<div class="side-perf__stat"><span>Aproveitamento</span><strong>' + wrP + '%</strong></div>' +
          '<div class="side-perf__stat"><span>Vitórias</span><strong>' + fmt(myWins) + '</strong></div>' +
          '<div class="side-perf__stat"><span>Derrotas</span><strong>' + fmt(myLosses) + '</strong></div>' +
        '</div>' +
        (gapPts > 0
          ? '<div class="side-perf__gap">' + icon('trending-up') + '<span>Faltam <strong>' + fmt(gapPts) + ' pts</strong> para passar o #' + (myRank - 1) + '.</span></div>'
          : (myRank === 1 ? '<div class="side-perf__gap">' + icon('crown') + '<span>Você é o <strong>#1</strong> do ranking da temporada!</span></div>' : '')) +
        (streakBadge ? '<div class="side-perf__streak">' + streakBadge + '</div>' : '') +
        '<a class="btn btn--secondary btn--sm btn--block" style="margin-top:9px" href="#/temporada">' + icon('trophy') + 'Ver ranking completo</a>' +
      '</section>';
    }

    var balanceTop = logged
      ? '<section class="card side-card balance-card" aria-label="Meu saldo">' +
          '<div class="balance-card__label">' + icon('wallet') + 'Meu Saldo</div>' +
          '<div class="balance-card__fg">' + fmt(S.fg) + U.fgMark() + '</div>' +
          '<div class="balance-card__actions">' +
            '<a class="btn btn--primary btn--sm" href="#/loja">' + icon('bag') + 'Ir para a Loja</a>' +
            '<a class="btn btn--secondary btn--sm btn--icon" href="#/membro" aria-label="Ver extrato de FG" title="Ver extrato de FG">' + icon('file-text') + '</a>' +
          '</div>' +
        '</section>'
      : '<section class="card side-card" style="text-align:center" aria-label="Entrar no site">' +
          '<span class="shortcut__icon shortcut__icon--gold" style="margin:0 auto 10px">' + icon('user') + '</span>' +
          '<p class="txt-sm muted" style="margin-bottom:10px">Entre no site para ver saldo, bônus, notificações e as áreas de membro, auxiliar e ADM.</p>' +
          '<button class="btn btn--primary btn--sm btn--block" type="button" data-action="login-required" data-feature="entrar no site">' + icon('user') + 'Entrar ou criar conta</button>' +
        '</section>';
    document.getElementById('leftSidebar').innerHTML =
      '<div class="drawer-head">' +
        '<a class="brand" href="#/inicio" aria-label="FANATIC Arena 2.0">' +
          '<img class="brand__logo" src="assets/img/logo-fanatic.png" alt="" width="34" height="34">' +
          '<span class="brand__text"><span class="brand__name">FANATIC <em>ARENA</em></span><span class="brand__tag">EQUIPE</span></span>' +
        '</a>' +
        '<button class="icon-btn" type="button" id="drawerClose" aria-label="Fechar menu">' + icon('x') + '</button>' +
      '</div>' +

      balanceTop +
      fgClaimCard +

      (logged
        ? '<div class="side-category">' +
            '<span class="side-category__label">' + icon('gift') + 'Bônus</span>' +
            (claimedToday
              ? '<section class="card bonus-card bonus-card--claimed" aria-label="Bônus diário">' +
                  '<div class="bonus-card__head">' +
                    '<span class="bonus-card__title">' + icon('gift') + 'Bônus Diário</span>' +
                    '<span class="bonus-card__ok" title="Resgatado" aria-label="Resgatado">' + icon('check') + '</span>' +
                  '</div>' +
                  '<div class="bonus-card__cooldown">' + resetCountdown + '</div>' +
                '</section>'
              : '<section class="card bonus-card" aria-label="Bônus diário">' +
                  '<div class="bonus-card__head">' +
                    '<span class="bonus-card__title">' + icon('gift') + 'Bônus Diário</span>' +
                    U.badge('Dia ' + bonusDay + '/7', 'gold') +
                  '</div>' +
                  '<div class="bonus-card__value"><strong>+' + fmt(bonus) + '</strong><span>FG</span></div>' +
                  '<div class="bonus-card__streak" aria-hidden="true">' + pips + '</div>' +
                  '<p class="bonus-card__hint">Resgate seu bônus diário e mantenha a sequência de ' + S.bonusStreak + ' dias.</p>' +
                  '<button class="btn btn--primary btn--sm btn--block" type="button" data-action="claim-bonus">' + icon('gift') + 'Resgatar bônus</button>' +
                '</section>') +
            (claimedSpinToday
              ? '<section class="card bonus-card bonus-card--claimed" aria-label="Bônus diário de giro">' +
                  '<div class="bonus-card__head">' +
                    '<span class="bonus-card__title">' + icon('wheel') + 'Bônus Diário de Giro</span>' +
                    '<span class="bonus-card__ok" title="Resgatado" aria-label="Resgatado">' + icon('check') + '</span>' +
                  '</div>' +
                  '<div class="bonus-card__cooldown">' + resetCountdown + '</div>' +
                '</section>'
              : '<section class="card bonus-card" aria-label="Bônus diário de giro">' +
                  '<div class="bonus-card__head">' +
                    '<span class="bonus-card__title">' + icon('wheel') + 'Bônus Diário de Giro</span>' +
                    U.badge('Disponível', 'gold') +
                  '</div>' +
                  '<div class="bonus-card__value"><strong>+1</strong><span>GIRO</span></div>' +
                  '<p class="bonus-card__hint">Resgate 1 giro bônus por dia para usar na Roleta de FG.</p>' +
                  '<button class="btn btn--primary btn--sm btn--block" type="button" data-action="claim-spin-bonus">' + icon('wheel') + 'Resgatar 1 giro</button>' +
                '</section>') +
            sidebarMissions +
          '</div>'
        : '') +
      (perfCard
        ? '<div class="side-category">' +
            '<span class="side-category__label">' + icon('gauge') + 'Meu Desempenho</span>' +
            perfCard +
          '</div>'
        : '') +
      '<div class="side-category">' +
        '<span class="side-category__label">' + icon('info') + 'Informações</span>' +
        teamCardHtml() +
      '</div>';

    var drawerClose = document.getElementById('drawerClose');
    if (drawerClose) drawerClose.addEventListener('click', closeDrawer);
    teamPresenceRenderedSig = teamPresenceSignature(S.teamPresence);
  }

  /* ==========================================================================
     LAYOUT COMPARTILHADO — SIDEBAR DIREITA
     ========================================================================== */
  /* Card lateral com o print em análise (miniatura + progresso + resultado).
     Aparece só enquanto existe print sendo analisado e some ao terminar. */
  function printLiveCardHtml() {
    if (!isLoggedIn()) return '';
    var mine = (S.matchPrints || []).filter(function (m) { return m && (m.owner || SELF_NICK) === SELF_NICK; });
    var processing = mine.filter(function (m) { return m.status === 'processing'; });
    if (!processing.length && !printQueue.length) return '';
    var cur = null;
    processing.forEach(function (m) { if (m.id === printCurrentId) cur = m; });
    if (!cur) {
      var ordered = processing.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
      cur = ordered[0] || null;
    }
    var recent = mine.filter(function (m) {
      var doneAt = m.reviewedAt || m.approvedAt || 0;
      return m.status !== 'processing' && doneAt && Date.now() - doneAt < 10 * 60000;
    }).sort(function (a, b) {
      return ((b.reviewedAt || b.approvedAt) || 0) - ((a.reviewedAt || a.approvedAt) || 0);
    }).slice(0, 3);

    var results = recent.map(function (m) {
      var f = (m.analysis && m.analysis.fields) || {};
      var label = m.status === 'approved' ? 'Aprovada' : (m.status === 'rejected' ? 'Recusada' : 'Conferência');
      var tone = m.status === 'approved' ? 'online' : (m.status === 'rejected' ? 'muted' : 'live');
      var ic = m.status === 'approved' ? 'check-circle' : (m.status === 'rejected' ? 'x-circle' : 'clock');
      var title = f.map ? esc(f.map) : 'Print ' + esc(String(m.id || '').slice(-4).toUpperCase());
      if (f.scoreFanatic != null && f.scoreEnemy != null) title += ' ' + f.scoreFanatic + 'x' + f.scoreEnemy;
      return '<div class="print-live__result">' +
        '<span class="print-live__result-title">' + U.badge(label, tone, ic) + '<span>' + title + '</span></span>' +
        (m.status === 'approved' && m.fgAmount > 0 ? '<span class="print-live__result-fg">+' + fmt(m.fgAmount) + ' FG</span>' : '') +
      '</div>';
    }).join('');

    return '<section class="card print-live-card" aria-label="Prints em análise">' +
      '<div class="print-live-card__head">' +
        '<span class="print-live-card__title">' + icon('scan') + 'Prints em análise</span>' +
        U.badge(Math.max(processing.length, printQueue.length) + ' na fila', 'gold', 'cpu') +
      '</div>' +
      (cur
        ? '<div class="print-live-card__thumb">' + (cur.thumb
            ? '<img src="' + esc(cur.thumb) + '" alt="Print em análise">'
            : '<span class="print-live-card__ph" aria-hidden="true">' + icon('image') + '</span>' +
              (cur.hasThumb ? '<img alt="Print em análise" data-print-thumb="' + esc(cur.id) + '">' : '')) + '</div>' +
          '<div class="print-live-card__name">' + esc(cur.fileName || ('Print ' + String(cur.id || '').slice(-4).toUpperCase())) + '</div>' +
          '<div class="scan-bar">' +
            '<span class="scan-bar__txt" data-print-card-txt="' + esc(cur.id) + '">' + Math.round(cur.progress || 0) + '%</span>' +
            '<span style="flex:1" data-print-card-bar="' + esc(cur.id) + '">' + U.progress(Math.max(3, cur.progress || 3), { sm: true }) + '</span>' +
          '</div>' +
          '<div class="print-live-card__stage" data-print-card-stage="' + esc(cur.id) + '">' + esc(cur.stage || 'Preparando imagem') + '</div>'
        : '') +
      (results ? '<div class="print-live-card__results"><span class="print-live-card__label">Resultado</span>' + results + '</div>' : '') +
    '</section>';
  }

  function renderRight() {
    var logged = isLoggedIn();
    var active = H.goldActive(S);
    var pointsOn = H.pointsActive(S);
    var u = getUser();
    var pbSyncState = (S.pbSync && typeof S.pbSync === 'object' && !Array.isArray(S.pbSync)) ? S.pbSync : null;
    var pbClan = (pbSyncState && pbSyncState.clan && typeof pbSyncState.clan === 'object') ? pbSyncState.clan : null;
    var clanState = S.clan || { xp: 0, rank: null };
    if (pbClan) {
      clanState = Object.assign({}, clanState, {
        name: pbClan.name || clanState.name || D.clan.name,
        rankName: pbClan.rankName || clanState.rankName || D.clan.rankName,
        xp: pbClan.xp > 0 ? pbClan.xp : clanState.xp
      });
    }
    var clanLv = U.clanLevel(clanState.xp);
    var clanPctShow = clanLv.pct;
    var clanNextTxt = clanLv.next != null ? 'até o nível ' + (clanLv.level + 1) : 'nível máximo';
    var clanLevelShow = clanLv.level;
    var clanMissingShow = clanLv.next != null ? fmt(clanLv.toNext) + ' XP' : 'Máximo';
    if (pbClan && Number(pbClan.grade) > 0) {
      clanLevelShow = Math.round(Number(pbClan.grade) || 0);
      clanPctShow = Math.max(0, Math.min(100, Number(pbClan.expPer) || 0));
      clanNextTxt = clanPctShow >= 99.5 ? 'nível máximo' : 'até o nível ' + (clanLevelShow + 1);
      var pbNextExp = Number(pbClan.nextExp) || 0;
      clanMissingShow = (clanPctShow >= 99.5 || (pbNextExp > 0 && Number(clanState.xp) >= pbNextExp))
        ? 'Máximo'
        : (pbNextExp > Number(clanState.xp) ? fmt(pbNextExp - Number(clanState.xp)) + ' XP' : '—');
    }
    /* Ranking oficial de clãs: % para ultrapassar o clã imediatamente acima. */
    var pbClanRank = (pbClan && Number(pbClan.rankPosition) > 0) ? Math.round(Number(pbClan.rankPosition)) : 0;
    var pbNextClan = (pbClan && pbClan.above && typeof pbClan.above === 'object' && Number(pbClan.above.xp) > 0) ? pbClan.above : null;
    var clanRankShow = pbClanRank > 0 ? 'TOP ' + pbClanRank : (clanState.rank ? 'TOP ' + clanState.rank : '—');
    var clanNextLineHtml = '';
    if (pbNextClan && (!pbClanRank || pbClanRank > 1)) {
      var ourClanXp = Math.max(0, Number(clanState.xp) || 0);
      var targetClanXp = Math.max(0, Number(pbNextClan.xp) || 0);
      var rawOvertake = targetClanXp > 0 ? Math.max(0, Math.min(100, (ourClanXp / targetClanXp) * 100)) : 100;
      var missOvertake = Math.max(0, 100 - rawOvertake);
      clanPctShow = ourClanXp < targetClanXp ? Math.min(99.9, rawOvertake) : 100;
      clanNextTxt = ourClanXp < targetClanXp ? 'para ultrapassar o TOP ' + pbNextClan.position : 'pronto para passar o TOP ' + pbNextClan.position;
      clanMissingShow = ourClanXp < targetClanXp ? fmt(targetClanXp - ourClanXp) + ' XP' : 'Máximo';
      var missPctTxt = (missOvertake > 0 && missOvertake < 0.05) ? '<0,1' : missOvertake.toFixed(1).replace('.', ',');
      clanNextLineHtml = '<div class="clan-card__next" title="Ranking oficial de clãs do Point Blank">' + icon('trending-up') +
        '<span>Próximo no ranking: <strong>TOP ' + esc(String(pbNextClan.position)) + ' ' + esc(String(pbNextClan.name || '')) + '</strong> • ' + fmt(targetClanXp) + ' XP' +
        (ourClanXp < targetClanXp ? ' • faltam <strong>' + fmt(targetClanXp - ourClanXp) + ' XP (' + missPctTxt + '%)</strong>' : ' • você já está na frente!') + '</span></div>';
    } else if (pbClanRank === 1) {
      clanPctShow = 100;
      clanNextTxt = 'líder do ranking oficial';
      clanMissingShow = 'Máximo';
      clanNextLineHtml = '<div class="clan-card__next">' + icon('crown') + '<span>O clã é o <strong>TOP 1</strong> no ranking oficial do Point Blank!</span></div>';
    }
    var clanPctLabel = (Math.abs(clanPctShow - Math.round(clanPctShow)) < 0.05 ? String(Math.round(clanPctShow)) : clanPctShow.toFixed(1).replace('.', ',')) + '%';
    var goldPrice = Number((D.products.filter(function (x) { return x.effect === 'fg-double' && x.active !== false; })[0] || {}).price) || 0;
    var pointsPrice = Number((D.products.filter(function (x) { return x.effect === 'points-double' && x.active !== false; })[0] || {}).price) || 0;

    // Notificações ficam só no sino do cabeçalho (painel completo) — sem card na lateral.
    // Eventos ativos = sorteios com prazo em aberto + itens da Loja em promoção.
    var activeDraws = D.draws.filter(function (d) {
      var dl = S.deadlines['draw-' + d.id];
      return dl && dl > Date.now();
    });
    var activePromoProducts = (D.products || []).filter(function (p) {
      return p && p.active !== false && (!p.petId || D.petsEnabled !== false);
    }).map(function (p) {
      return { p: p, pr: U.productPromo(p, S) };
    }).filter(function (x) { return x.pr.running; });
    var promoEvents = activePromoProducts.map(function (x) {
      var p = x.p, pr = x.pr;
      var priceTxt = pr.showOld
        ? 'de ' + fmt(pr.oldPrice) + ' por ' + fmt(pr.price) + ' FG'
        : fmt(pr.price) + ' FG';
      var whenTxt = pr.mode === 'time'
        ? 'Termina em ' + U.promoLeftText(pr.msLeft)
        : 'Restam ' + pr.left + ' de ' + pr.limit + ' un.';
      return '<a class="event-card event-card--promo" href="#/loja">' +
        '<span class="event-card__promo-art" aria-hidden="true">' + icon(p.icon) + '</span>' +
        '<span class="event-card__promo-off">' + (pr.discount ? '-' + pr.discount + '%' : 'PROMO') + '</span>' +
        '<div class="event-card__body">' +
          '<div class="event-card__meta">' + U.badge('Promoção', 'gold', 'flame') + (pr.mode === 'time' ? '' : U.badge(pr.left + ' restantes', 'muted', 'percent')) + '</div>' +
          '<div class="event-card__title">' + esc(p.name) + '</div>' +
          '<div class="event-card__text">' + esc(priceTxt) + ' • ' + (pr.mode === 'time' ? '<span data-promo-until="' + pr.endsAt + '">' + esc(whenTxt) + '</span>' : esc(whenTxt)) + '</div>' +
        '</div>' +
      '</a>';
    }).join('');
    var events = activeDraws.map(function (d) {
      var tickets = toInt(S.tickets[d.id], 0, 0);
      var ticketTxt = d.ticketFg === 0 ? 'Bilhete grátis' : 'Bilhete ' + fmt(d.ticketFg) + ' FG';
      return '<a class="event-card" href="#/sorteios">' +
        '<img class="event-card__img" src="' + esc(d.art || 'assets/img/art-01.jpg') + '" alt="" width="600" height="338" loading="lazy">' +
        '<div class="event-card__body">' +
          '<div class="event-card__meta">' + U.badge(d.badge || 'Ativo', d.badgeStyle || 'gold', null, d) + '</div>' +
          '<div class="event-card__title">' + esc(d.title) + '</div>' +
          '<div class="event-card__text">' + esc(d.prizeLabel) + ' • ' + ticketTxt + (tickets ? ' • ' + tickets + ' seu(s)' : '') + '</div>' +
        '</div>' +
      '</a>';
    }).join('');

    var totalEvents = activePromoProducts.length + activeDraws.length;
    var ev =
      '<section class="card" aria-label="Eventos ativos">' +
        '<div class="card__head">' +
          '<h2 class="card__title">' + icon('flame') + '<span>Eventos ativos</span></h2>' +
          U.badge(totalEvents + (totalEvents === 1 ? ' ativo' : ' ativos'), 'gold') +
        '</div>' +
        (totalEvents
          ? '<div class="stack--sm" style="display:flex;flex-direction:column;gap:10px">' + promoEvents + events + '</div>'
          : '<div class="empty">' + icon('ticket') + '<strong>Nenhum evento ativo agora</strong><span>Sorteios abertos e promoções da Loja aparecem aqui.</span></div>') +
      '</section>';

    var doubleCard = active
      ? '<section class="card double-card double-card--active" aria-label="Gold em Dobro ativo">' +
          '<div class="double-card__compact">' +
            '<span class="double-card__icon">' + icon('sparkles') + '</span>' +
            '<div style="min-width:0;flex:1"><div class="double-card__title">Gold em Dobro</div><div class="double-card__mini">Ativo • <span data-gold-timer>' + fmtRemaining(S.goldDoubleUntil - Date.now()) + '</span></div></div>' +
            '<span class="double-card__ok">' + icon('check') + '</span>' +
          '</div>' +
        '</section>'
      : '<section class="card double-card" aria-label="Gold em Dobro">' +
          '<div class="row" style="margin-bottom:10px;gap:10px">' +
            '<span class="double-card__icon">' + icon('sparkles') + '</span>' +
            '<div><div class="double-card__title">Gold em Dobro</div><div class="eyebrow" style="letter-spacing:.12em;font-size:10.5px">Multiplicador 2x</div></div>' +
          '</div>' +
          '<p class="double-card__text">Ative o multiplicador e receba <strong class="gold">2x FG</strong> nas vitórias, no bônus diário e nos prêmios da roleta por 24 horas.</p>' +
          '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="activate-gold">' + icon('sparkles') + (goldPrice > 0 ? 'Ativar • ' + fmt(goldPrice) + ' FG' : 'Ativar agora') + '</button>' +
        '</section>';

    var pointsCard = pointsOn
      ? '<section class="card double-card double-card--active" aria-label="Pontos em Dobro ativo">' +
          '<div class="double-card__compact">' +
            '<span class="double-card__icon">' + icon('trending-up') + '</span>' +
            '<div style="min-width:0;flex:1"><div class="double-card__title">Pontos em Dobro</div><div class="double-card__mini">Ativo • <span data-points-timer>' + fmtRemaining(S.pointsDoubleUntil - Date.now()) + '</span></div></div>' +
            '<span class="double-card__ok">' + icon('check') + '</span>' +
          '</div>' +
        '</section>'
      : '<section class="card double-card" aria-label="Pontos em Dobro">' +
          '<div class="row" style="margin-bottom:10px;gap:10px">' +
            '<span class="double-card__icon">' + icon('trending-up') + '</span>' +
            '<div><div class="double-card__title">Pontos em Dobro</div><div class="eyebrow" style="letter-spacing:.12em;font-size:10.5px">Multiplicador 2x</div></div>' +
          '</div>' +
          '<p class="double-card__text">Ative o multiplicador e receba <strong class="gold">2x pontos</strong> nas partidas da temporada por 24 horas.</p>' +
          '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="activate-points">' + icon('trending-up') + (pointsPrice > 0 ? 'Ativar • ' + fmt(pointsPrice) + ' FG' : 'Ativar agora') + '</button>' +
        '</section>';

    var clanName = String(clanState.name || D.clan.name || 'eQuipeeFANATIC');
    var clanRankName = String(clanState.rankName || D.clan.rankName || 'BlackOps Battalion');
    var goalCard =
      '<section class="card clan-card" aria-label="Meta do clã">' +
        '<div class="clan-card__top">' +
          '<span class="clan-card__crest"><img src="assets/img/logo-fanatic.png" alt="Emblema do clã" width="46" height="46" loading="lazy" decoding="async"></span>' +
          '<div class="clan-card__id">' +
            '<span class="clan-card__eyebrow">' + icon('crown') + 'Meta do Clã</span>' +
            '<strong class="clan-card__name">' + esc(clanName) + '</strong>' +
            '<span class="clan-card__rank"><span class="clan-card__rankico"><img src="assets/img/clan-blackops.png" alt="" width="18" height="18" loading="lazy" decoding="async"></span><span class="clan-card__rankname">' + esc(clanRankName) + '</span></span>' +
          '</div>' +
        '</div>' +
        '<div class="clan-card__xprow">' +
          '<div class="clan-card__pct"><strong>' + clanPctLabel + '</strong><span>' + esc(clanNextTxt) + '</span></div>' +
          '<span class="clan-card__total">' + fmt(clanState.xp) + ' <small>POP XP</small></span>' +
        '</div>' +
        U.progress(clanPctShow, { gold: true, label: pbNextClan ? 'Progresso para ultrapassar o próximo clã do ranking' : 'XP do clã' }) +
        '<div class="clan-card__stats">' +
          '<div><span>Nível</span><strong>' + clanLevelShow + '</strong></div>' +
          '<div><span>Faltam</span><strong>' + esc(clanMissingShow) + '</strong></div>' +
          '<div><span>Ranking</span><strong>' + esc(clanRankShow) + '</strong></div>' +
        '</div>' +
        clanNextLineHtml +
        (pbClan ? '<div class="clan-card__sync" title="Atualização automática diária às 04:30 (horário de Brasília)">' + icon('check-circle') + '<span>Dados oficiais do Point Blank' + (pbClan.members ? ' • ' + pbClan.members + (pbClan.maxMembers ? '/' + pbClan.maxMembers : '') + ' membros' : '') + (pbSyncState.at ? ' • Atualizado ' + U.timeAgo(pbSyncState.at) : '') + ' • diária 04:30</span></div>' : '') +
      '</section>';

    var scoringCard = (route === 'temporada' && H.temporadaScoringCard) ? H.temporadaScoringCard(S) : '';

    /* IA FANATIC: card compacto só com o status (verde Ativa / vermelho Desativada).
       Para o Master o próprio card é clicável e abre a IA no painel ADM. */
    var aiActive = S.aiFanaticEnabled !== false;
    var aiStatusBadge = U.badge(aiActive ? 'Ativa' : 'Desativada', aiActive ? 'online' : 'banned', aiActive ? 'check-circle' : 'x-circle');
    var aiInner = '<span class="side-ai__title">' + icon('cpu') + 'IA FANATIC</span>' + aiStatusBadge;
    var aiFanaticCard = (logged && isMaster())
      ? '<button class="card side-ai side-ai--compact side-ai--click' + (aiActive ? '' : ' side-ai--off') + '" type="button" data-action="open-ai-adm" aria-label="IA FANATIC — ' + (aiActive ? 'Ativa' : 'Desativada') + ' (abrir no painel ADM)" title="Abrir IA FANATIC no painel ADM">' + aiInner + '</button>'
      : '<section class="card side-ai side-ai--compact' + (aiActive ? '' : ' side-ai--off') + '" aria-label="IA FANATIC — ' + (aiActive ? 'Ativa' : 'Desativada') + '">' + aiInner + '</section>';

    /* Top 3 da Semana: pódio dos jogadores que mais pontuaram nos últimos 7 dias. */
    var hlSide = (H && H.weeklyHighlights) ? H.weeklyHighlights(S) : null;
    var top3Side = (hlSide && Array.isArray(hlSide.playersRanked)) ? hlSide.playersRanked.slice(0, 3) : [];
    var top3Rows = top3Side.map(function (p, i) {
      var mm = (D.members || []).filter(function (x) { return x && D.canonicalNick(x.nick) === D.canonicalNick(p.nick); })[0] || null;
      var tone = (mm && mm.tone) ? mm.tone : 'green';
      var photo = mm && mm.photo ? mm.photo : '';
      return '<button class="side-top3__row" type="button" data-action="open-member" data-nick="' + esc(p.nick) + '">' +
        '<span class="side-top3__pos side-top3__pos--' + (i + 1) + '">' + (i + 1) + 'º</span>' +
        U.avatar(String(p.nick).slice(0, 2).toUpperCase(), tone, { size: 44, photo: photo, ring: i === 0 ? 'gold' : null, cls: 'side-top3__avatar' }) +
        '<span class="side-top3__body">' +
          '<span class="side-top3__nameline">' + (mm ? U.memberPrefixIcons(mm, { size: 16 }) : '') + '<span class="side-top3__nick">' + esc(p.nick) + '</span></span>' +
          '<span class="side-top3__sub">' + fmt(p.points) + ' pts • ' + p.wins + ' vitória' + (p.wins === 1 ? '' : 's') + '</span>' +
        '</span>' + icon('chevron-right') +
      '</button>';
    }).join('');
    var top3Card = '<section class="card side-top3" aria-label="Top 3 da semana">' +
      '<div class="card__head" style="margin-bottom:8px">' +
        '<h2 class="card__title">' + icon('trophy') + '<span>Top 3 da Semana</span></h2>' +
        U.badge('Últimos 7 dias', 'muted') +
      '</div>' +
      (top3Rows
        ? '<div class="side-top3__list">' + top3Rows + '</div>'
        : '<div class="empty">' + icon('trophy') + '<strong>Sem partidas esta semana</strong><span>Quando as partidas forem aprovadas, o pódio aparece aqui.</span></div>') +
    '</section>';

    var rightInfo = '<div class="side-category">' +
      '<span class="side-category__label">' + icon('info') + 'Informações</span>' +
      goalCard + pbSideGoalCard() + scoringCard + aiFanaticCard + top3Card + ev + partnersCardHtml() + groupsCardHtml() +
    '</div>';
    var rightBonus = logged
      ? '<div class="side-category">' +
          '<span class="side-category__label">' + icon('sparkles') + 'Bônus</span>' +
          doubleCard + pointsCard +
        '</div>'
      : '';
    document.getElementById('rightSidebar').innerHTML = printLiveCardHtml() + rightInfo + rightBonus;
  }

  function fmtRemaining(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    return pad(h) + 'h ' + pad(m) + 'm ' + pad(sec) + 's';
  }

  /* ==========================================================================
     REFRESH
     ========================================================================== */
  function renderView(animate) {
    var view = document.getElementById('view');
    // Preserva o campo de XP em foco (valor digitado e cursor) quando a tela é
    // re-renderizada pela sincronização automática enquanto o membro digita.
    var keepXp = null;
    var ae = document.activeElement;
    if (ae && view.contains(ae) && ae.id && ae.matches && ae.matches('[data-xp-format]')) {
      keepXp = { id: ae.id, value: ae.value, start: null, end: null };
      try { keepXp.start = ae.selectionStart; keepXp.end = ae.selectionEnd; } catch (eKeep) { /* ok */ }
    }
    var fn = V[route] || V.inicio;
    view.classList.toggle('is-soft', !animate);
    view.innerHTML = fn(S);
    view.dataset.route = route;
    if (keepXp) {
      var nf = document.getElementById(keepXp.id);
      if (nf && nf.matches && nf.matches('[data-xp-format]')) {
        if (nf.value !== keepXp.value) nf.value = keepXp.value;
        try { nf.focus({ preventScroll: true }); } catch (eFocus) { try { nf.focus(); } catch (eFocus2) { /* ok */ } }
        try { if (keepXp.start != null && typeof nf.setSelectionRange === 'function') nf.setSelectionRange(keepXp.start, keepXp.end != null ? keepXp.end : keepXp.start); } catch (eSel) { /* ok */ }
      }
    }
  }

  function goalShortLabel() {
    var l = String(D.storeGoal.label || '').replace(/^\s*meta da loja\s*[•\-–:]?\s*/i, '').trim();
    if (!l) l = 'meta atual';
    return 'da ' + (l.charAt(0).toLowerCase() + l.slice(1));
  }

  /* Arquivo de treino da IA FANATIC (estatísticas do motor próprio): carregado
     só no painel ADM → Partidas, com cache de 60s no estado local. */
  var aiDatasetLoading = false;
  var aiDatasetFetchedAt = 0;
  function loadAiDataset(force, notify) {
    if (!isMaster() || !isLoggedIn() || aiDatasetLoading) return;
    if (!force && (Date.now() - aiDatasetFetchedAt) < 60000) return;
    aiDatasetLoading = true;
    fetch('/api/site?aiDataset=1' + (force ? '&sync=1' : '') + '&_=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        aiDatasetFetchedAt = Date.now();
        aiDatasetLoading = false;
        if (!j || !j.ok) {
          if (notify) toast('IA FANATIC', (j && j.error) || 'Não foi possível carregar o arquivo de treino.', 'gold');
          return;
        }
        S.aiDataset = {
          at: Date.now(),
          engine: j.engine || 'fanatic-ai-1',
          total: Number(j.total) || 0,
          withImage: Number(j.withImage) || 0,
          labeled: Number(j.labeled) || 0,
          labels: j.labels || {},
          decisions: j.decisions || {},
          agreement: j.agreement || null,
          accuracy: (j.accuracy === null || j.accuracy === undefined) ? null : Number(j.accuracy),
          goal: Number(j.goal) || 300,
          goalPct: Number(j.goalPct) || 0,
          readyForTraining: !!j.readyForTraining,
          recent: Array.isArray(j.recent) ? j.recent : [],
          recentRuns: Array.isArray(j.recentRuns) ? j.recentRuns : []
        };
        try { save(); } catch (eSaveAi) {}
        if (route === 'adm' && S.admTab === 'matches') refresh();
        if (notify) {
          toast('IA FANATIC sincronizada', (S.aiDataset.withImage || 0) + ' print(s) com imagem no arquivo de treino • ' +
            (S.aiDataset.decisions.approve || 0) + ' aprovações e ' + (S.aiDataset.decisions.reject || 0) + ' recusas da IA.', 'neon');
        }
      })
      .catch(function () {
        aiDatasetLoading = false;
        if (notify) toast('IA FANATIC', 'Não foi possível sincronizar agora. Tente novamente.', 'gold');
      });
  }

  /* Modal do ADM para mandar VÁRIOS prints para a IA FANATIC aprender. */
  function openAiLearnModal() {
    if (!isMaster() || !isLoggedIn()) { toast('Acesso restrito', 'Somente o Master pode treinar a IA FANATIC.', 'gold'); return; }
    var list = (S.matchPrints || []).filter(function (m) { return m && m.id && m.status !== 'processing'; })
      .sort(function (a, b) { return (b.approvedAt || b.reviewedAt || b.at || 0) - (a.approvedAt || a.reviewedAt || a.at || 0); });
    var shown = list.slice(0, 60);
    var rows = shown.map(function (m) {
      var f = (m.analysis && m.analysis.fields) || {};
      var ai = m.aiVerdict || null;
      var aiTxt = ai
        ? (ai.decision === 'approve' ? 'IA aprovou' : (ai.decision === 'reject' ? 'IA recusou' : (ai.decision === 'review' ? 'IA pediu revisão' : (ai.verdict || 'IA'))))
        : 'Decisão do motor não registrada (print antigo)';
      var label = m.status === 'approved' ? (m.correctedAt ? 'Corrigida pelo ADM' : 'Aprovada') : (m.status === 'rejected' ? 'Recusada' : 'Pendente');
      var checked = (m.status === 'approved' || m.status === 'rejected') ? ' checked' : '';
      return '<label class="list-row" style="cursor:pointer;align-items:center;gap:9px;padding:7px 4px;border-bottom:1px solid rgba(37,37,37,.6);display:flex">' +
        '<input type="checkbox" name="printIds" value="' + esc(m.id) + '"' + checked + ' data-ai-learn-cb>' +
        '<span class="list-row__body" style="min-width:0;flex:1">' +
          '<span class="list-row__title" style="display:block;font-size:12.5px;font-weight:700;color:var(--c-white)">' + esc(f.map || 'Partida') + ' • ' + esc(String(m.id).toUpperCase()) + '</span>' +
          '<span class="list-row__sub" style="display:block;font-size:10.5px;color:var(--c-gray)">' + esc(label) + ' • ' + esc(aiTxt) + ' • ' + esc(m.owner || '—') + ' • ' + esc(U.timeAgo(m.approvedAt || m.reviewedAt || m.at)) + '</span>' +
        '</span>' +
      '</label>';
    }).join('');
    if (!rows) rows = '<div class="empty">' + icon('cpu') + '<strong>Nenhuma partida para treinar ainda</strong><span>Envie prints primeiro para depois mandar para a IA aprender.</span></div>';
    openModal({
      title: 'Aprimorar IA FANATIC com vários prints',
      eyebrow: 'Painel ADM • Aprendizado do motor próprio',
      icon: 'cpu',
      size: 'lg',
      body:
        '<form id="aiLearnForm" data-admin-form="ailearn" novalidate>' +
          '<div class="notice">' + icon('info') + '<span>Marque as partidas que a IA deve estudar. Em cada uma ela grava a <strong>imagem</strong>, a <strong>leitura</strong>, a <strong>decisão da IA</strong> e o <strong>rótulo final do ADM/Auxiliar</strong>, aprende correções de nick e registra a rodada de aprendizado no arquivo de treino. Quanto mais prints rotulados, mais precisa ela fica — meta: <strong>300 exemplos</strong> para treinar o modelo exclusivo FANATIC.</span></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;align-items:center">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-action="ai-learn-toggle" data-mode="all">' + icon('check') + 'Marcar todos</button>' +
            '<button type="button" class="btn btn--ghost btn--sm" data-action="ai-learn-toggle" data-mode="none">' + icon('x') + 'Desmarcar todos</button>' +
            '<span class="txt-xs muted">' + list.length + ' partida(s) disponíveis • mostrando as ' + shown.length + ' mais recentes</span>' +
          '</div>' +
          '<div data-ai-learn-list style="max-height:50vh;overflow:auto;border:1px solid rgba(37,37,37,.8);border-radius:10px;padding:4px 10px">' + rows + '</div>' +
          adminFormFoot('Enviar selecionados para a IA aprender', 'cpu') +
        '</form>'
    });
  }

  function submitAiLearn(form) {
    if (!isMaster() || !isLoggedIn()) { toast('Acesso restrito', 'Somente o Master pode treinar a IA FANATIC.', 'gold'); return; }
    var boxes = form.querySelectorAll('input[name="printIds"]:checked');
    var ids = Array.prototype.slice.call(boxes).map(function (c) { return c.value; });
    if (!ids.length) { toast('Selecione partidas', 'Marque pelo menos um print para a IA aprender.', 'gold'); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Ensinando a IA...'; }
    fetch('/api/site', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ai-learn-batch', ids: ids })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.ok) throw new Error((j && j.error) || 'Falha ao treinar a IA');
        return j;
      });
    }).then(function (j) {
      if (j.learnedAliases && typeof j.learnedAliases === 'object') {
        S.learning = S.learning || { nickAliases: {} };
        S.learning.nickAliases = S.learning.nickAliases || {};
        Object.keys(j.learnedAliases).forEach(function (k) { S.learning.nickAliases[k] = j.learnedAliases[k]; });
      }
      if (j.updatedAt) sharedVersion = j.updatedAt;
      S.aiDataset = {
        at: Date.now(), engine: j.engine || 'fanatic-ai-1',
        total: Number(j.total) || 0, withImage: Number(j.withImage) || 0, labeled: Number(j.labeled) || 0,
        labels: j.labels || {}, decisions: j.decisions || {}, agreement: j.agreement || null,
        accuracy: (j.accuracy === null || j.accuracy === undefined) ? null : Number(j.accuracy),
        goal: Number(j.goal) || 300, goalPct: Number(j.goalPct) || 0, readyForTraining: !!j.readyForTraining,
        recent: Array.isArray(j.recent) ? j.recent : [], recentRuns: Array.isArray(j.recentRuns) ? j.recentRuns : []
      };
      var sm = (j.run && j.run.summary) || {};
      adminLog('IA FANATIC: rodada de aprendizado com ' + (sm.used || ids.length) + ' print(s) pelo ADM' + (sm.learnedAliases ? ' • ' + sm.learnedAliases + ' correção(ões) de nick aprendida(s)' : '') + '.', 'GOLD', 'gold');
      save();
      closeModal();
      applyAdminData();
      refresh();
      toast('IA FANATIC aprimorada!', (sm.used || ids.length) + ' print(s) estudado(s)' + (sm.learnedAliases ? ' • ' + sm.learnedAliases + ' apelido(s) de nick aprendido(s)' : '') + ' • arquivo agora com ' + (Number(j.withImage) || 0) + ' imagem(ns).', 'gold');
    }).catch(function (err) {
      toast('Não foi possível treinar a IA', (err && err.message) || 'Tente novamente.', 'gold');
      if (btn) btn.disabled = false;
    });
  }

  function refresh(animate) {
    if (!isLoggedIn()) closePanels();
    healStalePrints();
    refreshAuxWallets();
    var autoFg = autoClaimAchievements();
    syncLiveSelf();
    // Notificações sempre reflitam o estado ao vivo do site (saldo, prints,
    // sorteios, multiplicadores, conquistas, meta da loja, temporada...).
    D.notifications = buildNotifications();
    refreshReactionWidgets();
    renderNav();
    renderLeft();
    renderRight();
    renderHeaderBits();
    renderNotifPanel();
    renderUserPanel();
    renderView(!!animate);
    hydratePrintThumbImgs();
    if (autoFg > 0) toast('Conquistas entregues automaticamente!', '+' + fmt(autoFg) + ' FG creditados no seu saldo.', 'gold');
    checkCelebrations();
    try { if (route === 'adm' && S.admTab === 'matches' && isMaster() && isLoggedIn()) loadAiDataset(); } catch (eAiLoad) { /* opcional */ }
  }

  /* ==========================================================================
     PAINÉIS (SINO / USUÁRIO)
     ========================================================================== */
  function closePanels() {
    var pairs = [['notifPanel', 'notifBtn'], ['userPanel', 'userBtn']];
    pairs.forEach(function (p) {
      var panel = document.getElementById(p[0]);
      var btn = document.getElementById(p[1]);
      if (panel) panel.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  }

  function togglePanel(name) {
    var ids = name === 'notif' ? ['notifPanel', 'notifBtn'] : ['userPanel', 'userBtn'];
    var panel = document.getElementById(ids[0]);
    var btn = document.getElementById(ids[1]);
    var willOpen = panel.hidden;
    closePanels();
    if (willOpen) {
      if (name === 'notif') renderNotifPanel(); else renderUserPanel();
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  /* ==========================================================================
     DRAWER (TABLET / MOBILE)
     ========================================================================== */
  function openDrawer() {
    var sidebar = document.getElementById('leftSidebar');
    var overlay = document.getElementById('drawerOverlay');
    sidebar.classList.add('is-open');
    overlay.hidden = false;
    requestAnimationFrame(function () { overlay.classList.add('is-open'); });
    document.documentElement.classList.add('is-locked');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'true');
    closePanels();
  }

  function closeDrawer() {
    var sidebar = document.getElementById('leftSidebar');
    var overlay = document.getElementById('drawerOverlay');
    if (!sidebar.classList.contains('is-open')) return;
    sidebar.classList.remove('is-open');
    overlay.classList.remove('is-open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
    setTimeout(function () {
      if (!sidebar.classList.contains('is-open')) overlay.hidden = true;
    }, 260);
    if (!document.getElementById('modalRoot').innerHTML) document.documentElement.classList.remove('is-locked');
  }

  /* ==========================================================================
     MODAIS
     ========================================================================== */
  var lastFocused = null;
  var pendingConfirm = null;

  function openModal(opts) {
    pendingConfirm = null;
    lastFocused = document.activeElement;
    var tone = opts.tone === 'gold' ? ' modal--gold' : '';
    var size = opts.size ? ' modal--' + opts.size : '';
    var extra = opts.modalClass ? ' ' + opts.modalClass : '';
    document.getElementById('modalRoot').innerHTML =
      '<div class="modal-backdrop">' +
        '<div class="modal' + tone + size + extra + '" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">' +
          '<div class="modal__head">' +
            '<div class="modal__heading">' +
              (opts.icon ? '<span class="modal__icon">' + icon(opts.icon) + '</span>' : '') +
              '<div>' + (opts.eyebrow ? '<div class="modal__eyebrow">' + opts.eyebrow + '</div>' : '') + '<h2 class="modal__title" id="modalTitle">' + opts.title + '</h2></div>' +
            '</div>' +
            '<button class="icon-btn modal__close" type="button" data-action="close-modal" aria-label="Fechar">' + icon('x') + '</button>' +
          '</div>' +
          '<div class="modal__body">' + (opts.body || '') + '</div>' +
          (opts.foot ? '<div class="modal__foot">' + opts.foot + '</div>' : '') +
        '</div>' +
      '</div>';
    document.documentElement.classList.add('is-locked');
    var modal = document.querySelector('#modalRoot .modal');
    var focusTarget = modal.querySelector('input:not([type="hidden"]), select, textarea') ||
      modal.querySelector('.modal__foot .btn--primary, .modal__foot .btn--gold, .modal__foot .btn--reet') ||
      modal.querySelector('.modal__close');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function closeModal() {
    var root = document.getElementById('modalRoot');
    if (!root.innerHTML) return;
    root.innerHTML = '';
    if (!document.getElementById('leftSidebar').classList.contains('is-open')) {
      document.documentElement.classList.remove('is-locked');
    }
    if (lastFocused && document.contains(lastFocused)) lastFocused.focus({ preventScroll: true });
    lastFocused = null;
    pendingConfirm = null;
  }

  /* ==========================================================================
     CARDS PROMOCIONAIS DE ABERTURA
     Um card por sessão do navegador. Fechar/recarregar/navegar não reabre;
     somente ao fechar o navegador e abrir de novo aparece o próximo da lista.
     ========================================================================== */
  var PROMO_SESSION_KEY = 'fanaticArenaV2.promoShown';
  var PROMO_LAST_PREFIX = 'fanaticArenaV2.promoLast.';

  function promoList() {
    var list = (D.sitePromos || []).filter(function (p) { return p && p.id; });
    if (list.length) return list;
    return [{ id: 'meta-pb' }, { id: 'reet-fps' }, { id: 'perfil-pb' }];
  }

  function promoLinks() {
    var wa = '', dc = '';
    (D.groups || []).forEach(function (g) {
      if (!g) return;
      if (/whats/i.test(g.name || '')) wa = g.href || wa;
      if (/discord/i.test(g.name || '')) dc = g.href || dc;
    });
    var reet = '';
    (D.partners || []).forEach(function (p) { if (p && /reet/i.test(p.name || '')) reet = p.href || reet; });
    var cfg = D.sitePromoLinks || {};
    return {
      reet: cfg.reet || reet || 'https://reetfps.com/@fanatic',
      whatsapp: cfg.whatsapp || wa || '#',
      discord: cfg.discord || dc || '#'
    };
  }

  function promoMetaBody() {
    return '<div class="promo promo--meta">' +
      '<div class="promo-meta__hero">' +
        '<span class="promo-meta__badge">' + icon('sparkles') + 'Acompanhe seu XP</span>' +
        '<div class="promo-meta__rankrow">' +
          '<img class="promo-meta__img" src="assets/img/patentes/general-de-divisao.png?v=2" alt="General de Divisão" width="52" height="52" loading="lazy" decoding="async">' +
          '<div class="promo-meta__rankinfo">' +
            '<span class="promo-meta__label">Sua patente PB</span>' +
            '<strong class="promo-meta__rank">General de Divisão</strong>' +
            '<span class="promo-meta__next">Meta: General de Exército</span>' +
          '</div>' +
          '<span class="promo-meta__arrow">' + icon('arrow-right') + '</span>' +
          '<img class="promo-meta__img promo-meta__img--goal" src="assets/img/patentes/general-de-exercito.png?v=2" alt="General de Exército" width="44" height="44" loading="lazy" decoding="async">' +
        '</div>' +
        '<div class="promo-meta__bar"><span style="width:28%"></span></div>' +
        '<div class="promo-meta__xp"><span>EXP TOTAL</span><strong>11.894.274 <small>/ 16.680.520</small></strong></div>' +
        '<div class="promo-meta__chips">' +
          '<span><b>+300 mil</b> XP/dia</span>' +
          '<span><b>16 dias</b> de previsão</span>' +
          '<span><b>média</b> automática</span>' +
        '</div>' +
      '</div>' +
      '<p class="promo__lead">Acompanhe seu <strong>XP diário</strong> e descubra quanto falta para a próxima patente. Registre o que você fez hoje e o site calcula sua <strong>média</strong>, a <strong>meta diária</strong> e a <strong>previsão de dias</strong> sozinho.</p>' +
      '<ul class="promo__list">' +
        '<li>Escolha sua patente em <strong>Minha Patente PB</strong></li>' +
        '<li>Registre o XP do dia e veja a previsão mudar na hora</li>' +
        '<li>Simule: 100 mil, 300 mil, 500 mil ou 1 milhão de XP por dia</li>' +
      '</ul>' +
    '</div>';
  }

  function promoReetBody() {
    var links = promoLinks();
    return '<div class="promo promo--reet">' +
      '<div class="promo-reet__banner">' +
        '<div class="promo-reet__top">' +
          '<img class="promo-reet__logo" src="assets/img/logo-reet.png" alt="REET FPS" width="180" height="43" loading="lazy" decoding="async">' +
          '<span class="promo-reet__off">50% OFF</span>' +
        '</div>' +
        '<div class="promo-reet__headline">Acesso <strong>REETFPS</strong> por 30 dias</div>' +
        '<div class="promo-reet__pricerow"><span class="promo-reet__old">R$ 69,98</span><strong class="promo-reet__price">R$ 34,99</strong><span class="promo-reet__period">/ 30 dias</span></div>' +
        '<div class="promo-reet__save">' + icon('percent') + ' 50% de desconto exclusivo para a comunidade FANATIC</div>' +
        '<div class="promo-reet__links">' +
          '<a class="promo-social promo-social--whatsapp" href="' + esc(links.whatsapp) + '" target="_blank" rel="noopener" data-action="close-modal">' + icon('whatsapp') + 'WhatsApp</a>' +
          '<a class="promo-social promo-social--discord" href="' + esc(links.discord) + '" target="_blank" rel="noopener" data-action="close-modal">' + icon('discord') + 'Discord</a>' +
          '<a class="promo-social promo-social--reet" href="' + esc(links.reet) + '" target="_blank" rel="noopener" data-action="close-modal">' + icon('arrow-up-right') + 'REET FPS</a>' +
        '</div>' +
      '</div>' +
      '<p class="promo__lead">Parceiro oficial da FANATIC: garanta <strong>30 dias de acesso ao REETFPS</strong> por <strong>R$ 34,99</strong> (50% de desconto) e entre nos nossos grupos oficiais de <strong>WhatsApp</strong> e <strong>Discord</strong>.</p>' +
    '</div>';
  }

  function promoProfileBody() {
    return '<div class="promo promo--profile">' +
      '<div class="promo-profile__hero">' +
        '<span class="promo-profile__tag">' + icon('user') + 'Apareça no ranking da temporada</span>' +
        '<div class="promo-profile__mock">' +
          '<span class="promo-profile__avatar">' + icon('user') + '</span>' +
          '<div class="promo-profile__who">' +
            '<strong class="promo-profile__nick">Seu nick no ranking</strong>' +
            '<span class="promo-profile__rank"><img src="assets/img/patentes/general-de-divisao.png?v=2" alt="" width="22" height="22" loading="lazy" decoding="async">General de Divisão</span>' +
          '</div>' +
          '<span class="promo-profile__pos">TOP 10</span>' +
        '</div>' +
        '<div class="promo-profile__steps">' +
          '<div><b>1</b><span>Escolha sua <strong>patente do PB</strong> em Minha Patente PB</span></div>' +
          '<div><b>2</b><span>Coloque a <strong>foto de perfil</strong> que preferir na sua conta</span></div>' +
          '<div><b>3</b><span>Apareça com <strong>patente e foto</strong> no ranking da temporada</span></div>' +
        '</div>' +
      '</div>' +
      '<p class="promo__lead">Agora os membros podem <strong>escolher sua patente do PB</strong> no painel do membro e também <strong>colocar a foto de perfil</strong> que preferirem para aparecer no <strong>ranking da temporada</strong>.</p>' +
      '<ul class="promo__list">' +
        '<li>A patente escolhida aparece ao lado do seu nick no ranking e no perfil</li>' +
        '<li>Foto de perfil personalizada deixando o ranking com a sua identidade</li>' +
        '<li>Tudo configurado em poucos cliques na <strong>Área do Membro</strong></li>' +
      '</ul>' +
    '</div>';
  }

  function openSitePromo(promo) {
    var id = promo && promo.id;
    var links = promoLinks();
    var opts = null;
    if (id === 'reet-fps') {
      opts = {
        title: 'REET FPS com 50% OFF', eyebrow: 'Parceria FANATIC', icon: 'sparkles',
        modalClass: 'modal--promo-reet', body: promoReetBody(),
        foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Fechar</button>' +
          '<a class="btn btn--reet" href="' + esc(links.reet) + '" target="_blank" rel="noopener" data-action="close-modal">' + icon('arrow-up-right') + 'Aproveitar 50% OFF</a>'
      };
    } else if (id === 'perfil-pb' || id === 'ia-fanatic') {
      opts = {
        title: 'Escolha sua patente PB e sua foto', eyebrow: 'Novidade no painel do membro', icon: 'user',
        modalClass: 'modal--promo-perfil', body: promoProfileBody(),
        foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Agora não</button>' +
          '<a class="btn btn--gold" href="#/membro" data-action="close-modal">' + icon('user') + 'Personalizar meu perfil</a>'
      };
    } else {
      opts = {
        title: 'Nova Meta de Patente PB', eyebrow: 'Novidade no site', icon: 'target', tone: 'gold',
        modalClass: 'modal--promo-meta', body: promoMetaBody(),
        foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Agora não</button>' +
          '<a class="btn btn--gold" href="#/membro" data-action="close-modal">' + icon('target') + 'Ver minha meta de XP</a>'
      };
    }
    openModal(opts);
  }

  function promoSessionShown() {
    try { return sessionStorage.getItem(PROMO_SESSION_KEY) === '1'; } catch (e) { return false; }
  }
  function promoLastKey() {
    return PROMO_LAST_PREFIX + (isLoggedIn() ? accountKey(SELF_NICK) : 'visitante');
  }
  function maybeOpenSitePromo() {
    if (promoSessionShown()) return true;
    var root = document.getElementById('modalRoot');
    if (root && root.innerHTML.trim()) return false;
    var view = document.getElementById('view');
    if (!view || !view.innerHTML.trim() || /Carregando\.\.\./.test(view.textContent || '')) return false;
    var list = promoList();
    if (!list.length) return true;
    var lastId = '';
    try { lastId = localStorage.getItem(promoLastKey()) || ''; } catch (e) {}
    var lastIdx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === lastId) lastIdx = i;
    var nextIdx = list.length > 1 ? (lastIdx + 1) % list.length : 0;
    var picked = list[nextIdx];
    try { sessionStorage.setItem(PROMO_SESSION_KEY, '1'); } catch (e2) {}
    try { localStorage.setItem(promoLastKey(), picked.id); } catch (e3) {}
    openSitePromo(picked);
    return true;
  }
  function scheduleSitePromo() {
    if (promoSessionShown()) return;
    var tries = 0;
    function attempt() {
      if (promoSessionShown()) return;
      if (maybeOpenSitePromo()) return;
      tries++;
      if (tries <= 30) setTimeout(attempt, 1200);
    }
    setTimeout(attempt, 1600);
  }

  function confirmModal(opts) {
    var action = opts.confirmAction || 'confirm-modal';
    var confirmAttrs = ' data-action="' + esc(action) + '"';
    if (opts.confirmData && typeof opts.confirmData === 'object') {
      Object.keys(opts.confirmData).forEach(function (k) {
        var attr = 'data-' + String(k).replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); });
        confirmAttrs += ' ' + attr + '="' + esc(opts.confirmData[k]) + '"';
      });
    }
    openModal({
      title: opts.title,
      eyebrow: opts.eyebrow || 'Confirmação',
      icon: opts.icon || 'info',
      tone: opts.tone || 'neon',
      body: opts.body,
      foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Cancelar</button>' +
            '<button class="btn ' + (opts.tone === 'gold' ? 'btn--gold' : 'btn--primary') + '" type="button"' + confirmAttrs + '>' + opts.confirmLabel + '</button>'
    });
    pendingConfirm = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
  }

  /* ==========================================================================
     TOASTS
     ========================================================================== */
  function toast(title, text, tone) {
    var region = document.getElementById('toastRegion');
    var el = document.createElement('div');
    el.className = 'toast' + (tone === 'gold' ? ' toast--gold' : (tone === 'muted' ? ' toast--muted' : ''));
    var ic = tone === 'gold' ? 'sparkles' : (tone === 'muted' ? 'info' : 'check-circle');
    el.innerHTML = '<span class="toast__icon">' + icon(ic) + '</span>' +
      '<div class="toast__body"><div class="toast__title">' + esc(title) + '</div>' + (text ? '<div class="toast__text">' + esc(text) + '</div>' : '') + '</div>';
    region.appendChild(el);
    while (region.children.length > 4) region.removeChild(region.firstChild);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, 3900);
  }

  /* ==========================================================================
     AÇÕES — BÔNUS / GOLD EM DOBRO
     ========================================================================== */
  function claimBonus() {
    if (!requireLogin('resgatar o bônus diário')) return;
    if (U.isSameDay(S.lastBonusDate, Date.now())) return;
    var doubled = H.goldActive(S);
    var amount = H.bonusAmount(S);
    S.fg += amount;
    S.bonusStreak = Math.min(7, S.bonusStreak + 1);
    S.lastBonusDate = Date.now();
    addLedger('bonus', 'Bônus diário' + (doubled ? ' (Gold em Dobro)' : ''), amount, 'fg');
    save();
    refresh();
    toast('Bônus diário resgatado!', '+' + fmt(amount) + ' FG creditados no seu saldo.' + (doubled ? ' Gold em Dobro aplicado (2x).' : ''), 'gold');
  }

  function claimSpinBonus() {
    if (!requireLogin('resgatar o bônus de giro')) return;
    if (U.isSameDay(S.lastSpinBonusDate, Date.now())) return;
    S.bonusSpins = Math.round(Number(S.bonusSpins) || 0) + 1;
    S.lastSpinBonusDate = Date.now();
    addLedger('bonus', 'Bônus diário de giro: +1 giro na Roleta', 0, 'fg');
    save();
    refresh();
    toast('Giro diário resgatado!', '+1 giro bônus na Roleta de FG.', 'gold');
  }

  function activateGold() {
    if (!requireLogin('ativar o Gold em Dobro')) return;
    if (H.goldActive(S)) {
      toast('Gold em Dobro já está ativo', 'Aproveite o multiplicador 2x enquanto o tempo não expira.', 'muted');
      return;
    }
    var prod = D.products.filter(function (x) { return x.effect === 'fg-double' && x.active !== false; })[0];
    var price = prod ? Math.max(0, Number(prod.price) || 0) : 0;
    if (price > S.fg) {
      toast('Saldo insuficiente em FG', 'O Gold em Dobro custa ' + fmt(price) + ' FG e seu saldo é ' + fmt(S.fg) + ' FG.', 'gold');
      return;
    }
    if (price <= 0) {
      S.goldDoubleUntil = Date.now() + 24 * HOUR;
      save(); refresh();
      toast('Gold em Dobro ativado!', 'Seus ganhos em FG serão dobrados pelas próximas 24 horas.', 'gold');
      return;
    }
    confirmModal({
      tone: 'gold', icon: 'sparkles', eyebrow: 'Multiplicador 2x', title: 'Ativar Gold em Dobro?',
      confirmLabel: 'Ativar • ' + fmt(price) + ' FG',
      body: '<div class="kv-list">' +
          '<div class="kv-row"><span>Preço</span><span class="gold">' + fmt(price) + ' FG</span></div>' +
          '<div class="kv-row"><span>Saldo atual</span><span>' + U.fgValue(S.fg) + '</span></div>' +
          '<div class="kv-row kv-row--total"><span>Saldo após ativar</span><span>' + U.fgValue(round2(S.fg - price)) + '</span></div>' +
        '</div>' +
        '<p class="txt-sm muted" style="margin-top:10px">O multiplicador 2x de FG fica ativo por 24 horas.</p>',
      onConfirm: function () {
        S.fg = round2(S.fg - price);
        addLedger('loja', 'Gold em Dobro ativado', -price, 'fg');
        S.goldDoubleUntil = Date.now() + 24 * HOUR;
        save();
        refresh();
        toast('Gold em Dobro ativado!', fmt(price) + ' FG descontados • ganhos dobrados por 24 horas.', 'gold');
      }
    });
  }

  function activatePoints() {
    if (!requireLogin('ativar os Pontos em Dobro')) return;
    if (H.pointsActive(S)) {
      toast('Pontos em Dobro já está ativo', 'Aproveite o multiplicador 2x de pontos enquanto o tempo não expira.', 'muted');
      return;
    }
    var prod = D.products.filter(function (x) { return x.effect === 'points-double' && x.active !== false; })[0];
    var price = prod ? Math.max(0, Number(prod.price) || 0) : 0;
    if (price > S.fg) {
      toast('Saldo insuficiente em FG', 'Os Pontos em Dobro custam ' + fmt(price) + ' FG e seu saldo é ' + fmt(S.fg) + ' FG.', 'gold');
      return;
    }
    if (price <= 0) {
      S.pointsDoubleUntil = Date.now() + 24 * HOUR;
      save(); refresh();
      toast('Pontos em Dobro ativado!', 'Seus pontos em partidas serão dobrados pelas próximas 24 horas.', 'gold');
      return;
    }
    confirmModal({
      tone: 'gold', icon: 'trending-up', eyebrow: 'Multiplicador 2x', title: 'Ativar Pontos em Dobro?',
      confirmLabel: 'Ativar • ' + fmt(price) + ' FG',
      body: '<div class="kv-list">' +
          '<div class="kv-row"><span>Preço</span><span class="gold">' + fmt(price) + ' FG</span></div>' +
          '<div class="kv-row"><span>Saldo atual</span><span>' + U.fgValue(S.fg) + '</span></div>' +
          '<div class="kv-row kv-row--total"><span>Saldo após ativar</span><span>' + U.fgValue(round2(S.fg - price)) + '</span></div>' +
        '</div>' +
        '<p class="txt-sm muted" style="margin-top:10px">O multiplicador 2x de pontos fica ativo por 24 horas.</p>',
      onConfirm: function () {
        S.fg = round2(S.fg - price);
        addLedger('loja', 'Pontos em Dobro ativado', -price, 'fg');
        S.pointsDoubleUntil = Date.now() + 24 * HOUR;
        save();
        refresh();
        toast('Pontos em Dobro ativado!', fmt(price) + ' FG descontados • pontos dobrados por 24 horas.', 'gold');
      }
    });
  }

  /* ==========================================================================
     AÇÕES — PARTIDAS
     ========================================================================== */
  function joinRoom(id) {
    var room = H.findRoom(S, id);
    if (!room) return;
    var st = U.roomStatus(room, room.deadline);
    if (st !== 'open') {
      toast(st === 'live' ? 'Partida já está ao vivo' : st === 'full' ? 'Sala cheia' : 'Partida encerrada', 'Não é possível entrar nesta sala agora.', 'muted');
      return;
    }
    if (S.joinedRooms.indexOf(id) !== -1) return;
    if (room.entryFg > 0) {
      if (S.fg < room.entryFg) {
        toast('Saldo insuficiente em FG', 'A entrada desta sala custa ' + fmt(room.entryFg) + ' FG. Resgate seu bônus diário ou visite a Loja.', 'gold');
        return;
      }
      S.fg -= room.entryFg;
      addLedger('sistema', 'Entrada na sala ' + room.room, -room.entryFg, 'fg');
    }
    S.joinedRooms.push(id);
    save();
    refresh();
    toast('Você entrou na sala!', room.mode + ' • ' + room.map + ' • Sala ' + room.room + '. Boa sorte!', 'neon');
  }

  function leaveRoom(id) {
    var room = H.findRoom(S, id);
    if (!room || S.joinedRooms.indexOf(id) === -1) return;
    S.joinedRooms = S.joinedRooms.filter(function (r) { return r !== id; });
    if (room.entryFg > 0) {
      S.fg += room.entryFg;
      addLedger('sistema', 'Reembolso da entrada — sala ' + room.room, room.entryFg, 'fg');
    }
    if (room.custom) {
      S.customRooms = S.customRooms.filter(function (r) { return r.id !== id; });
      delete S.deadlines['custom-' + id];
    }
    save();
    refresh();
    toast('Você saiu da sala', 'Sala ' + room.room + ' removida das suas inscrições.', 'muted');
  }

  function openCreateRoomModal() {
    var modeOpts = D.modos.map(function (m) { return '<option value="' + esc(m) + '">' + esc(m) + '</option>'; }).join('');
    var mapOpts = D.mapas.map(function (m) { return '<option value="' + esc(m) + '">' + esc(m) + '</option>'; }).join('');
    openModal({
      title: 'Criar sala',
      eyebrow: 'Partidas • Demonstração',
      icon: 'plus',
      body:
        '<form id="createRoomForm" novalidate>' +
          '<div class="form-grid">' +
            '<div class="field"><label class="field__label" for="crMode">Modo</label><select class="select" id="crMode" name="mode">' + modeOpts + '</select></div>' +
            '<div class="field"><label class="field__label" for="crMap">Mapa</label><select class="select" id="crMap" name="map">' + mapOpts + '</select></div>' +
            '<div class="field"><label class="field__label" for="crSlots">Vagas</label><select class="select" id="crSlots" name="slots"><option value="8">8 jogadores</option><option value="12" selected>12 jogadores</option><option value="16">16 jogadores</option></select></div>' +
            '<div class="field"><label class="field__label" for="crPrize">Prêmio (FG)</label><input class="input" id="crPrize" name="prize" type="number" min="50" max="5000" step="10" value="240" inputmode="numeric"></div>' +
            '<div class="field"><label class="field__label" for="crStarts">Começa em</label><select class="select" id="crStarts" name="starts"><option value="15">15 minutos</option><option value="30" selected>30 minutos</option><option value="60">1 hora</option><option value="120">2 horas</option></select></div>' +
            '<div class="field"><label class="field__label" for="crEntry">Entrada (FG)</label><input class="input" id="crEntry" name="entry" type="number" min="0" max="200" step="5" value="0" inputmode="numeric"></div>' +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>A sala será criada em modo <strong>demonstração</strong> e aparecerá no topo da lista de partidas desta sessão.</span></div>' +
          '<div class="modal__foot" style="padding:16px 0 0;margin-top:14px">' +
            '<button class="btn btn--secondary" type="button" data-action="close-modal">Cancelar</button>' +
            '<button class="btn btn--primary" type="submit">' + icon('plus') + 'Criar sala</button>' +
          '</div>' +
        '</form>'
    });
  }

  function submitCreateRoom(form) {
    var fd = new FormData(form);
    var slots = parseInt(fd.get('slots'), 10) || 12;
    var prize = Math.max(50, Math.min(5000, parseInt(fd.get('prize'), 10) || 240));
    var entry = Math.max(0, Math.min(200, parseInt(fd.get('entry'), 10) || 0));
    var starts = parseInt(fd.get('starts'), 10) || 30;
    if (entry > S.fg) {
      toast('Saldo insuficiente em FG', 'A entrada definida (' + fmt(entry) + ' FG) é maior que o seu saldo atual.', 'gold');
      return;
    }
    var now = Date.now();
    var startAt = now + starts * 60000;
    var startDate = new Date(startAt);
    var today = new Date(now);
    var sameDay = startDate.getDate() === today.getDate() && startDate.getMonth() === today.getMonth();
    var timeLabel = startDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
    var when = (sameDay ? 'Hoje' : 'Amanhã') + ', ' + timeLabel;
    var id = 'cr-' + now.toString(36) + Math.floor(Math.random() * 90 + 10);
    var room = {
      id: id, mode: String(fd.get('mode')), map: String(fd.get('map')), when: when, status: 'open',
      slots: slots, filled: 0, prizeFg: prize, entryFg: entry, host: 'Sua sala',
      room: 'FAN-' + (4100 + Math.floor(Math.random() * 800)), req: 'Livre', custom: true
    };
    S.deadlines['custom-' + id] = startAt;
    S.customRooms.unshift(room);
    S.joinedRooms.push(id);
    if (entry > 0) {
      S.fg -= entry;
      addLedger('sistema', 'Entrada na sala ' + room.room, -entry, 'fg');
    }
    S.roomFilter = 'all';
    save();
    closeModal();
    refresh();
    toast('Sala criada com sucesso!', room.mode + ' • ' + room.map + ' • Sala ' + room.room + ' começa em ' + starts + ' min.', 'neon');
  }

  /* ==========================================================================
     AÇÕES — ROLETA
     ========================================================================== */
  var spinTimeout = null;

  function pickSegment() {
    var segs = D.roulette.segments;
    var total = segs.reduce(function (a, s) { return a + s.weight; }, 0);
    var r = Math.random() * total;
    var acc = 0;
    for (var i = 0; i < segs.length; i++) {
      acc += segs[i].weight;
      if (r < acc) return i;
    }
    return 0;
  }

  function spinWheel() {
    if (S.spinning) return;
    if (!requireLogin('girar a roleta')) return;
    var wheel = document.getElementById('wheel');
    if (!wheel) return;

    if (!(Number(S.bonusSpins) > 0)) {
      toast('Sem giros disponíveis', 'Cada giro usa 1 giro bônus. Ganhe giros comprando na Loja, em eventos do ADM, em sorteios, no bônus diário ou em conquistas.', 'gold');
      return;
    }

    var segs = D.roulette.segments;
    var idx = pickSegment();
    var step = 360 / segs.length;
    var center = idx * step + step / 2;
    var current = Number(S.wheelRotation) || 0;
    var currentMod = ((current % 360) + 360) % 360;
    var targetMod = (360 - center + 360) % 360;
    var delta = targetMod - currentMod;
    if (delta < 0) delta += 360;
    var jitter = (Math.random() - 0.5) * step * 0.5;
    var newRotation = current + 360 * 6 + delta + jitter;

    // Consome 1 giro bônus (giro não custa FG).
    S.bonusSpins = Math.max(0, Math.round(Number(S.bonusSpins) || 0) - 1);
    S.spinning = true;
    S.wheelRotation = newRotation;
    save();

    // Prepara o DOM para a animação (sem re-render durante o giro)
    var btn = document.getElementById('spinBtn');
    if (btn) {
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.innerHTML = icon('rotate-ccw') + 'Girando...';
    }
    var note = document.querySelector('.wheel-actions__note');
    if (note) note.innerHTML = 'Boa sorte! Calculando seu prêmio...';

    wheel.classList.remove('is-resetting');
    void wheel.offsetWidth; // força reflow para iniciar a transição
    // Com "reduzir animações" no sistema, gira por menos tempo (mas gira).
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var spinMs = reduceMotion ? 1600 : 4800;
    wheel.style.transform = 'rotate(' + newRotation + 'deg)';
    // A regra global de "reduzir animações" zera transições CSS: usa a Web
    // Animations API para a roda girar de verdade em qualquer configuração.
    try {
      if (wheel.animate) {
        wheel.animate(
          [{ transform: 'rotate(' + current + 'deg)' }, { transform: 'rotate(' + newRotation + 'deg)' }],
          { duration: spinMs, easing: 'cubic-bezier(.12,.72,.08,1)' }
        );
      }
    } catch (err) { /* mantém o salto para o resultado */ }
    var card = wheel.closest('.wheel-card');
    if (card) card.classList.add('roulette-spinning');

    spinTimeout = setTimeout(function () { finishSpin(idx); }, spinMs);
  }

  function finishSpin(idx) {
    S.spinning = false;
    var seg = D.roulette.segments[idx];
    var doubled = H.goldActive(S);
    var prize = seg.value * (doubled ? 2 : 1);
    S.fg += prize;
    S.spins.unshift({ value: seg.value, prize: prize, at: Date.now(), doubled: doubled });
    if (S.spins.length > 30) S.spins.length = 30;
    addLedger('roleta', doubled ? 'Prêmio da roleta (Gold em Dobro 2x)' : 'Prêmio da roleta', prize, 'fg');
    save();
    refresh();
    openWheelResult(seg.value, prize, doubled);
  }

  function openWheelResult(base, prize, doubled) {
    openModal({
      tone: 'gold',
      icon: 'trophy',
      eyebrow: 'Roleta FANATIC',
      title: 'Parabéns, você ganhou!',
      body:
        '<div class="result-hero">' +
          '<span class="result-hero__icon">' + icon('coins') + '</span>' +
          '<span class="result-hero__label">' + (doubled ? 'Prêmio em dobro • Gold em Dobro' : 'Prêmio creditado na hora') + '</span>' +
          '<span class="result-hero__value">+' + fmt(prize) + ' FG</span>' +
          '<span class="result-hero__desc">' + (doubled ? 'Prêmio base de ' + fmt(base) + ' FG multiplicado por 2. ' : '') + 'O valor já está disponível no seu saldo.</span>' +
        '</div>' +
        '<div class="kv-list" style="margin-top:14px">' +
          '<div class="kv-row"><span>Saldo atualizado</span><span class="gold-value">' + fmt(S.fg) + ' FG</span></div>' +
        '</div>',
      foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Fechar</button>' +
            '<button class="btn btn--gold" type="button" data-action="spin-again">' + icon('rotate-ccw') + 'Girar novamente</button>'
    });
    var iconEl = document.querySelector('#modalRoot .result-hero__icon');
    if (iconEl) iconEl.classList.add('result-hero__icon--gold');
  }

  /* ==========================================================================
     AÇÕES — PREMIAÇÕES
     ========================================================================== */
  function claimAchievement(id) {
    if (!requireLogin('resgatar a conquista')) return;
    var a = D.achievements.filter(function (x) { return x.id === id; })[0];
    if (!a || a.active === false) return;
    var info = U.achievementInfo(a, S);
    if (!info.unlocked || info.claimed) return;
    S.claimedAchievements.push(a.id);
    S.fg += a.reward;
    addLedger('conquista', 'Conquista: ' + a.name, a.reward, 'fg');
    save();
    refresh();
    toast('Conquista resgatada!', a.name + ' • +' + fmt(a.reward) + ' FG creditados no seu saldo.', 'gold');
  }

  function claimAllAchievements() {
    if (!requireLogin('resgatar as conquistas')) return;
    var claimed = [];
    var total = 0;
    D.achievements.forEach(function (a) {
      if (a.active === false) return;
      var info = U.achievementInfo(a, S);
      if (info.unlocked && !info.claimed) {
        S.claimedAchievements.push(a.id);
        total += a.reward;
        claimed.push(a);
      }
    });
    if (!claimed.length) return;
    S.fg += total;
    addLedger('conquista', claimed.length + ' conquista' + (claimed.length > 1 ? 's' : '') + ' resgatada' + (claimed.length > 1 ? 's' : ''), total, 'fg');
    save();
    refresh();
    toast('Recompensas resgatadas!', claimed.length + ' conquista' + (claimed.length > 1 ? 's' : '') + ' • +' + fmt(total) + ' FG creditados.', 'gold');
  }

  /* Entrega automática das conquistas desbloqueadas (somente na conta logada). */
  function autoClaimAchievements() {
    if (!isLoggedIn()) return 0;
    // Só entrega quando o perfil exibido é o mesmo da sessão (evita creditar
    // conquista para a conta errada durante a troca de conta).
    if (D.user.nick !== S.session.nick) return 0;
    var total = 0, names = [];
    D.achievements.forEach(function (a) {
      if (a.active === false) return;
      var info = U.achievementInfo(a, S);
      if (info.unlocked && !info.claimed) {
        S.claimedAchievements.push(a.id);
        total += Number(a.reward) || 0;
        names.push(a.name);
      }
    });
    if (!names.length) return 0;
    if (total > 0) {
      S.fg = round2(S.fg + total);
      addLedger('conquista', 'Conquistas automáticas: ' + names.join(', '), total, 'fg');
    }
    save();
    return total;
  }

  /* ==========================================================================
     AÇÕES — PRINTS DE PARTIDA
     Leitura local por referências (simulada neste protótipo), validação,
     antifraude por assinatura, aprovação automática e revisão pelo ADM.
     ========================================================================== */
  var pendingPrints = [];
  var printQueue = [];
  var printQueueBusy = false;
  var printJobs = {};
  var printWatchdogs = {};
  var printQueueResumed = false;
  var printCurrentId = null;
  var searchDebounce = null;
  // Tempo máximo que um print pode ficar em análise antes de ser finalizado
  // à força (vira pendente para conferência). Garante que a fila nunca trave.
  var PRINT_JOB_WATCHDOG_MS = 75000;

  /* ---------- Fila de análise persistente (IndexedDB) ----------
     As imagens em alta resolução usadas pela IA não cabem no localStorage.
     Guardamos cada trabalho (id do print + imagem) no IndexedDB do próprio
     navegador e apagamos quando a análise termina. Ao recarregar a página a
     fila é retomada de onde parou. */
  var PRINT_QUEUE_DB = 'fanaticArenaPrintQueue';
  var PRINT_QUEUE_STORE = 'jobs';
  var printQueueDb = null;

  function pqOpen(cb) {
    if (printQueueDb) return cb(printQueueDb);
    if (!window.indexedDB) return cb(null);
    var req;
    try { req = window.indexedDB.open(PRINT_QUEUE_DB, 1); } catch (e) { return cb(null); }
    req.onupgradeneeded = function () {
      var db = req.result;
      if (!db.objectStoreNames.contains(PRINT_QUEUE_STORE)) db.createObjectStore(PRINT_QUEUE_STORE, { keyPath: 'id' });
    };
    req.onsuccess = function () { printQueueDb = req.result; cb(printQueueDb); };
    req.onerror = function () { cb(null); };
    req.onblocked = function () { cb(null); };
  }

  function pqPut(job) {
    if (!job || !job.id || !job.image) return;
    pqOpen(function (db) {
      if (!db) return;
      try { db.transaction(PRINT_QUEUE_STORE, 'readwrite').objectStore(PRINT_QUEUE_STORE).put({ id: job.id, image: job.image, at: job.at || Date.now() }); } catch (e) { }
    });
  }

  function pqDelete(id) {
    if (!id) return;
    pqOpen(function (db) {
      if (!db) return;
      try { db.transaction(PRINT_QUEUE_STORE, 'readwrite').objectStore(PRINT_QUEUE_STORE)['delete'](id); } catch (e) { }
    });
  }

  function pqAll(cb) {
    pqOpen(function (db) {
      if (!db) return cb([]);
      try {
        var req = db.transaction(PRINT_QUEUE_STORE, 'readonly').objectStore(PRINT_QUEUE_STORE).getAll();
        req.onsuccess = function () { cb(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { cb([]); };
      } catch (e) { cb([]); }
    });
  }

  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rngFrom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function findPrint(id) {
    return (S.matchPrints || []).filter(function (m) { return m.id === id; })[0] || null;
  }

  /* Reduz o print para uma miniatura legível (economiza o localStorage) e calcula a semente. */
  function processPrintFile(file, cb, onError) {
    function abort(msg) { try { toast(msg.t, msg.m, 'gold'); } catch (e) {} try { if (onError) onError(); } catch (e2) {} }
    if (!file || String(file.type || '').indexOf('image/') !== 0) {
      abort({ t: 'Arquivo inválido', m: 'Envie o print em PNG, JPG ou WEBP.' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      abort({ t: 'Print muito grande', m: 'Envie uma imagem de até 10 MB.' });
      return;
    }
    var reader = new FileReader();
    function fail() { abort({ t: 'Não foi possível ler o print', m: 'Tente outro arquivo de imagem.' }); }
    reader.onerror = fail;
    reader.onload = function () {
      var raw = String(reader.result);
      var img = new Image();
      img.onerror = fail;
      img.onload = function () {
        var maxW = 1120;
    var scale = Math.min(1, maxW / Math.max(1, img.width));
        var w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0B0B0B';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        // Versão maior só para a leitura por IA (não é salva no navegador).
        var apiImage = '';
        try {
          var maxApi = 1400;
          var sApi = Math.min(1, maxApi / Math.max(1, img.width));
          var aw = Math.max(1, Math.round(img.width * sApi)), ah = Math.max(1, Math.round(img.height * sApi));
          var c2 = document.createElement('canvas');
          c2.width = aw; c2.height = ah;
          var x2 = c2.getContext('2d');
          x2.fillStyle = '#0B0B0B';
          x2.fillRect(0, 0, aw, ah);
          x2.drawImage(img, 0, 0, aw, ah);
          apiImage = c2.toDataURL('image/jpeg', 0.84);
        } catch (errApi) { apiImage = ''; }
        cb({
          thumb: canvas.toDataURL('image/jpeg', 0.8),
          apiImage: apiImage,
          w: img.width, h: img.height,
          bytes: file.size,
          name: file.name || 'print.png',
          seed: hashSeed(raw.slice(0, 2400) + '|' + file.size + '|' + (file.name || ''))
        });
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  }

  var pendingPrintLoading = 0;

  function pickPrintFile(file) {
    if (!file) return;
    pendingPrintLoading++;
    renderPendingPrints();
    processPrintFile(file, function (info) {
      pendingPrintLoading = Math.max(0, pendingPrintLoading - 1);
      pendingPrints.push(info);
      renderPendingPrints();
    }, function () {
      pendingPrintLoading = Math.max(0, pendingPrintLoading - 1);
      renderPendingPrints();
    });
  }

  function renderPendingPrints() {
    var box = document.querySelector('[data-print-preview]');
    if (!box) return;
    var loading = pendingPrintLoading > 0
      ? '<p class="txt-xs muted" style="margin-top:8px">' + icon('scan') + ' Preparando ' + pendingPrintLoading + ' imagem' + (pendingPrintLoading > 1 ? 'ns' : '') + '... aguarde para enviar.</p>'
      : '';
    box.innerHTML = (pendingPrints.length
      ? '<div class="print-pending">' + pendingPrints.map(function (info, i) {
          return '<div class="print-preview print-preview--sm">' +
            '<img src="' + info.thumb + '" alt="Print ' + (i + 1) + ' selecionado">' +
            '<div class="print-preview__bar"><span>' + esc(info.name) + '</span>' +
              '<button class="icon-btn" type="button" data-action="remove-pending-print" data-index="' + i + '" aria-label="Remover print ' + (i + 1) + '">' + icon('x') + '</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>' +
        '<p class="txt-xs muted" style="margin-top:8px">' + pendingPrints.length + ' print' + (pendingPrints.length > 1 ? 's' : '') + ' selecionado' + (pendingPrints.length > 1 ? 's' : '') + '. Cada imagem é analisada separadamente.</p>'
      : '') + loading;
  }

  function openPrintUploadModal() {
    if (!requireLogin('enviar o print da partida')) return;
    pendingPrints = [];
    pendingPrintLoading = 0;
    openModal({
      title: 'Enviar print da partida',
      eyebrow: 'Temporada • IA FANATIC lê, aprova e recusa o placar',
      icon: 'scan',
      size: 'lg',
      body:
        '<form id="printUploadForm" novalidate>' +
          '<div class="notice" style="margin-bottom:10px">' + icon('cpu') + '<span><strong>IA FANATIC ativa:</strong> ela lê o placar e <strong>aprova ou recusa sozinha</strong> na hora. Se não conseguir confirmar algum dado essencial, manda para conferência do ADM. Nada é inventado.</span></div>' +
          '<label class="print-drop" data-print-drop for="printFile">' + icon('upload') +
            '<strong>Selecione ou arraste os prints do placar</strong>' +
            '<span>Pode enviar várias imagens de uma vez (PNG, JPG ou WEBP). O placar é lido de cima para baixo, na ordem original.</span>' +
            '<input id="printFile" data-print-file type="file" accept="image/*" multiple>' +
          '</label>' +
          '<div data-print-preview></div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>A IA FANATIC identifica os nicks FANATIC, brasão/TAG, mapa, placar, resultado e a ordem/colocação. Campos ilegíveis retornam <strong>null</strong> (nunca inventados) e a partida vai para conferência do ADM. O processamento roda em segundo plano.</span></div>' +
          adminFormFoot('Enviar para a IA FANATIC', 'scan') +
        '</form>'
    });
  }

  /* ---------- Leitura simulada por referências ---------- */
  var OCR_CONFUSIONS = [
    function (n) { return n.replace(/l/g, '1'); },
    function (n) { return n.replace(/0/g, 'O'); },
    function (n) { return n.replace(/rn/g, 'm'); },
    function (n) { return n.replace(/i/g, 'l'); },
    function (n) { return n.slice(0, -1) + n.slice(-1).toUpperCase(); },
    function (n) { return n.replace(/e/g, 'c'); }
  ];

  function levenshtein(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0;
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function normNick(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/rn/g, 'm')
      .replace(/0/g, 'o')
      .replace(/1/g, 'l')
      .replace(/[^a-z]/g, '');
  }

  function resolveNick(read, memberNicks, aliases) {
    if (!read) return { nick: null, how: 'null' };
    var clean = String(read).replace(/[^A-Za-z0-9À-ÿ_.\[\]-]/g, '');
    if (!clean) return { nick: null, how: 'null' };
    var norm = normNick(clean);
    var exact = memberNicks.filter(function (n) { return n.toLowerCase() === clean.toLowerCase(); })[0];
    if (exact) return { nick: exact, how: 'exato' };
    var normExact = norm.length >= 4 ? memberNicks.filter(function (n) { return normNick(n) === norm; })[0] : null;
    if (normExact) return { nick: normExact, how: 'normalizado' };
    var aliasTarget = aliases[read] || aliases[clean];
    if (aliasTarget) {
      var byAlias = memberNicks.filter(function (n) { return n === aliasTarget; })[0];
      if (byAlias) return { nick: byAlias, how: 'aprendido' };
    }
    // OCR costuma cortar o final do nick: aceita prefixo único com 5+ letras.
    if (norm.length >= 5) {
      var prefixHits = memberNicks.filter(function (n) {
        var nn = normNick(n);
        return nn.indexOf(norm) === 0 || norm.indexOf(nn) === 0;
      });
      if (prefixHits.length === 1) return { nick: prefixHits[0], how: 'prefixo' };
    }
    // Aproximação SÓ para nicks longos e com 1 letra de diferença (evita falso positivo).
    var best = null, bestDist = 99;
    memberNicks.forEach(function (n) {
      var d = levenshtein(norm, normNick(n));
      if (d < bestDist) { bestDist = d; best = n; }
    });
    var minLen = Math.min(norm.length, best ? normNick(best).length : 0);
    if (best && bestDist === 1 && minLen >= 6) return { nick: best, how: 'aproximado', dist: 1 };
    return { nick: null, how: 'desconhecido' };
  }

  /* Só aprende apelido quando a leitura parece ser o MESMO nick (erro de
     leitura/caixa/TAG). Nunca grava nome do time adversário como apelido e
     NUNCA transforma um membro real do clã em outro membro (ex.: um erro de
     leitura não pode apontar NeghajuFNTC para GeerenteFANATIC). */
  function isSafeLearnedAlias(read, matched) {
    var a = normNick(read), b = normNick(matched);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length < 3 || b.length < 3) return false;
    // Nicks reais de membros do clã: um membro nunca vira apelido de outro.
    var known = {};
    try {
      (D.members || []).forEach(function (m) { if (m && m.nick) known[normNick(m.nick)] = true; });
      (BASE.members || []).forEach(function (m) { if (m && m.nick) known[normNick(m.nick)] = true; });
      Object.keys((S.adminData && S.adminData.members) || {}).forEach(function (k) {
        var ov = S.adminData.members[k];
        if (ov && !ov._deleted) known[normNick(k)] = true;
      });
      // Aliases canônicos fixos também são nicks reais.
      known[normNick('DéeppFNTC')] = true;
      known[normNick('HiggSFANATIC')] = true;
    } catch (e) { /* segue com a checagem de semelhança */ }
    if (known[a] || !known[b]) return false;
    if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return true;
    var minL = Math.min(a.length, b.length), p = 0;
    while (p < minL && a.charAt(p) === b.charAt(p)) p++;
    if (p >= 4) return true;
    var sfx = 0;
    while (sfx < minL && a.charAt(a.length - 1 - sfx) === b.charAt(b.length - 1 - sfx)) sfx++;
    if (sfx >= 4) return true;
    var d = levenshtein(a, b);
    return d <= 2 && d <= Math.floor(Math.max(a.length, b.length) * 0.22);
  }

  function makePrintAnalysis(rec) {
    var rng = rngFrom(rec.seed);
    var memberNicks = D.members.map(function (m) { return m.nick; });
    var aliases = (S.learning && S.learning.nickAliases) || {};
    var rankNames = Object.keys(D.pbRanks || {}).map(Number).sort(function (a, b) { return b - a; });

    var teamSize = 3 + Math.floor(rng() * 4); // 3..6 jogadores FANATIC (aceita 1..8)
    var result = rng() < 0.6 ? 'win' : 'loss';
    var map = D.pbMaps[Math.floor(rng() * D.pbMaps.length)];
    var scoreFanatic = result === 'win' ? 7 + Math.floor(rng() * 4) : 3 + Math.floor(rng() * 4);
    var scoreEnemy = result === 'win' ? 3 + Math.floor(rng() * 4) : 7 + Math.floor(rng() * 4);
    var side = rng() < 0.5 ? 'left' : 'right';
    var enemySize = Math.min(8, Math.max(1, teamSize + (rng() < 0.35 ? (rng() < 0.5 ? -1 : 1) : 0)));

    var pool = memberNicks.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1)), tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    var chosen = pool.slice(0, teamSize);
    if (rng() < 0.6 && chosen.indexOf(SELF_NICK) === -1) chosen[0] = SELF_NICK;

    var issues = [];
    var players = chosen.map(function (nick, idx) {
      var readNick = nick;
      var roll = rng();
      if (roll < 0.25) readNick = OCR_CONFUSIONS[Math.floor(rng() * OCR_CONFUSIONS.length)](nick);
      else if (roll < 0.31) readNick = nick.toUpperCase().replace(/FANATIC$/, 'FANTIC');
      var res = resolveNick(readNick, memberNicks, aliases);
      if (!res.nick) issues.push('Nick não cadastrado: ' + readNick);
      else if (res.how && res.how !== 'exato' && res.how !== 'aprendido') issues.push('Nick incerto: ' + readNick + ' → ' + res.nick + ' (confira)');

      var kills = 6 + Math.floor(rng() * 20);
      var deaths = 2 + Math.floor(rng() * 12);
      var assists = Math.floor(rng() * 9);
      var headshots = rng() < 0.2 ? null : Math.min(kills, Math.floor(rng() * kills));
      var damage = rng() < 0.25 ? null : 700 + Math.floor(rng() * 1800);
      var objectives = rng() < 0.3 ? null : Math.floor(rng() * 3);
      var patente = rng() < 0.2 || !rankNames.length ? null : 'PB-' + rankNames[Math.floor(rng() * rankNames.length)];
      return {
        order: idx + 1,
        readNick: readNick,
        matchedNick: res.nick,
        isFanatic: !!res.nick,
        teamPos: idx + 1,
        kills: kills, deaths: deaths, assists: assists,
        headshots: headshots, damage: damage, objectives: objectives,
        patente: patente
      };
    });

    var fields = {
      map: map, result: result, scoreFanatic: scoreFanatic, scoreEnemy: scoreEnemy,
      teamSize: teamSize, enemySize: enemySize, side: side, clanCrest: 'fanatic',
      enemyCrest: 'adversário'
    };

    var legible = 0, total = 0;
    ['map', 'result', 'scoreFanatic', 'scoreEnemy'].forEach(function (k) { total++; if (fields[k] != null) legible++; });
    players.forEach(function (p) {
      [p.kills, p.deaths, p.assists, p.headshots, p.damage, p.objectives, p.patente].forEach(function (v) { total++; if (v != null) legible++; });
    });
    var confidence = Math.round((legible / Math.max(1, total)) * 100);
    if (issues.length) confidence = Math.min(confidence, 58);

    var matched = players.filter(function (p) { return p.matchedNick; });
    var signature = [map, scoreFanatic + 'x' + scoreEnemy, matched.map(function (p) { return p.matchedNick + ':' + p.kills + ':' + p.deaths; }).join(',')].join('|');

    return { fields: fields, players: players, issues: issues, confidence: confidence, signature: signature };
  }

  function printAwardsFor(rec) {
    var a = rec.analysis || {};
    var f = a.fields || {};
    if (f.result !== 'win' && f.result !== 'loss') return [];
    var table = rec.pointsTable || D.matchPoints || {};
    var fgR = rec.fgRules || D.matchFg || {};
    var win = f.result === 'win';
    var size = Math.max(1, Math.min(8, toInt(f.teamSize, 0, 1)));
    var tags = (D.matchTags && D.matchTags.length) ? D.matchTags : ['FANATIC', 'FNTC'];
    var hasTag = function (nick) {
      var up = String(nick || '').toUpperCase();
      return tags.some(function (t) { return up.indexOf(String(t).toUpperCase()) !== -1; });
    };
    var list = [];
    var pos = 0;
    (a.players || []).forEach(function (p) {
      if (!p.matchedNick) return;
      pos++;
      // Pontos da temporada: qualquer membro do clã (brasão) na partida.
      // FG e giros: só quem tem TAG FNTC/FANATIC e conta no site.
      var known = getMember(p.matchedNick);
      var directory = isDirectoryOnlyPlayer(p.matchedNick);
      var noAccount = directory || !known || known.status === 'Sem conta';
      var crestNew = !known && !directory &&
        (p.crestNew === true || p.hasClanCrest === true || (p.isFanatic === true && p.hasClanCrest !== false));
      p.tagMissing = !hasTag(p.matchedNick) || noAccount;
      var pts = win ? (((table.win || {})[size] || [])[pos - 1] || 0) : (table.lossPoint || 0);
      var doubled = p.matchedNick === (rec.owner || SELF_NICK) && !!(rec.boost && rec.boost.pts);
      if (doubled) pts = pts * 2;
      var fg = p.tagMissing ? 0 : (win ? (pos === 1 ? Number(fgR.first) || 0 : Number(fgR.others) || 0) : (Number(fgR.loss) || 0));
      list.push({
        nick: p.matchedNick, pos: pos, pts: pts, ptsBase: doubled ? pts / 2 : pts, doubled: doubled,
        fg: fg, tagged: !p.tagMissing, crestNew: crestNew,
        kills: p.kills || 0, deaths: p.deaths || 0, assists: p.assists || 0
      });
    });
    return list;
  }

  function applyPrintAwards(rec) {
    if (rec.awarded) return rec.awards || [];
    var awards = printAwardsFor(rec);
    rec.awards = awards;
    rec.awarded = true;
    var win = rec.analysis && rec.analysis.fields && rec.analysis.fields.result === 'win';
    awards.forEach(function (w) {
      var wNickCanon = D.canonicalNick(w.nick);
      var existing = getMember(wNickCanon);
      var directory = isDirectoryOnlyPlayer(w.nick);
      // Busca o override pelo nick canônico (deeppfntc → DéeppFNTC, etc.)
      var prevOv = Object.assign({}, adminMemberOv(wNickCanon) || {});
      var baseFallback = {
        nick: directory ? directoryOnlyNick(w.nick) : w.nick, role: 'Membro', status: 'Sem conta', fg: 0,
        points: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, bonusSpins: 0, spinsTotal: 0, results: 0, patente: null
      };
      var cur = existing || ((directory || w.crestNew || prevOv._crestMember)
        ? Object.assign(baseFallback, prevOv, { nick: baseFallback.nick })
        : null);
      if (!cur) return;
      var ov = Object.assign({}, prevOv);
      if (!existing && (w.crestNew || prevOv._crestMember)) {
        ov.nick = w.nick;
        ov._crestMember = true;
        if (!ov.role) ov.role = 'Membro';
        if (!ov.status) ov.status = 'Sem conta';
      }
      ov.points = Math.max(0, Math.round((Number(cur.points) || 0) + w.pts));
      if (win) {
        var newWins = Math.max(0, (Number(cur.wins) || 0) + 1);
        ov.wins = newWins;
        // A cada 25 vitórias: 1 giro na roleta (entregue ao dono no resgate).
        if (newWins % 25 === 0 && w.tagged !== false) w.spinBonus = true;
      } else {
        ov.losses = Math.max(0, (Number(cur.losses) || 0) + 1);
      }
      ov.kills = Math.max(0, (Number(cur.kills) || 0) + w.kills);
      ov.deaths = Math.max(0, (Number(cur.deaths) || 0) + w.deaths);
      ov.assists = Math.max(0, (Number(cur.assists) || 0) + w.assists);
      // FG e giros de cada jogador vão para a conta dele (crédito por jogador, ver autoCreditOwnPrints).
      if (wNickCanon === (D.canonicalNick(rec.owner) || SELF_NICK) && rec.boost && rec.boost.gold) w.fg = round2(w.fg * 2);
      // Usa o nick canônico como chave no override para que deeppfntc acerte em DéeppFNTC
      S.adminData.members[wNickCanon] = ov;
    });
    rec.fgAmount = round2(awards.reduce(function (a, w) { return a + (w.fg || 0); }, 0));
    rec.fgWindowMin = toInt(D.matchFg && D.matchFg.windowMin, 60, 1);
    rec.approvedAt = rec.approvedAt || Date.now();
    rec.fgClaimed = false;
    rec.fgCredited = false;
    return awards;
  }

  function printAwardsLogText(rec) {
    return (rec.awards || []).map(function (w) {
      return w.nick + ' +' + toInt(w.pts, 0, 0) + ' pts' + (w.fg > 0 ? ' / +' + fmt(w.fg) + ' FG' : '');
    }).join(', ');
  }

  /* ---------- Leitura local do print (OCR no próprio navegador) ---------- */
  function loadTesseract(cb) {
    if (window.Tesseract) return cb(null);
    var existing = document.getElementById('tesseractScript');
    function done() { cb(window.Tesseract ? null : new Error('OCR indisponível')); }
    if (existing) {
      existing.addEventListener('load', done);
      existing.addEventListener('error', done);
      return;
    }
    var s = document.createElement('script');
    s.id = 'tesseractScript';
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = done;
    s.onerror = done;
    document.head.appendChild(s);
  }

  function runLocalOcr(id, image, cb) {
    if (window.FANATIC_READER) {
      loadTesseract(function (err) {
        if (err) return cb(null);
        window.FANATIC_READER.read(image, {
          nicks: clanMemberNicks(),
          maps: D.pbMaps || []
        }).then(function (r) { cb(r.fields); }).catch(function () { cb(null); });
      });
      return;
    }
    if (!image) return cb(null);
    loadTesseract(function (err) {
      if (err) return cb(null);
      var cur = findPrint(id);
      if (cur) { cur.stage = 'Lendo o print no navegador...'; save(); }
      // Amplia e realça o contraste: o texto do placar é pequeno.
      var prepared = image;
      try {
        var probe = new Image();
        var ready = false;
        probe.onload = function () {
          var scale = probe.width < 2200 ? 2 : 1;
          var c = document.createElement('canvas');
          c.width = Math.round(probe.width * scale);
          c.height = Math.round(probe.height * scale);
          var ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          try { ctx.filter = 'grayscale(1) contrast(1.45) brightness(1.08)'; } catch (e) { }
          ctx.drawImage(probe, 0, 0, c.width, c.height);
          prepared = c.toDataURL('image/jpeg', 0.9);
          ready = true;
          start();
        };
        probe.onerror = start;
        probe.src = image;
        function start() {
          try {
            window.Tesseract.recognize(prepared, 'eng')
              .then(function (res) { cb(parseOcrResult(res && res.data)); })
              .catch(function () { cb(null); });
          } catch (e) { cb(null); }
        }
        return;
      } catch (e) {
        prepared = image;
      }
      try {
        window.Tesseract.recognize(prepared, 'eng')
          .then(function (res) { cb(parseOcrResult(res && res.data)); })
          .catch(function () { cb(null); });
      } catch (e) { cb(null); }
    });
  }

  /* Converte o texto lido do placar em campos internos (nunca inventa valores). */
  function parseOcrResult(data) {
    if (!data) return null;
    var words = [];
    (data.blocks || []).forEach(function (bl) {
      (bl.paragraphs || []).forEach(function (pg) {
        (pg.lines || []).forEach(function (ln) {
          (ln.words || []).forEach(function (wd) {
            if (wd && wd.text && wd.bbox) words.push({ text: String(wd.text).trim(), x: wd.bbox.x0, y: wd.bbox.y0 });
          });
        });
      });
    });
    if (!words.length && Array.isArray(data.words)) {
      words = data.words.filter(function (w) { return w && w.text && w.bbox; }).map(function (w) { return { text: String(w.text).trim(), x: w.bbox.x0, y: w.bbox.y0 }; });
    }
    if (!words.length && data.text) {
      String(data.text).split(/\r?\n/).forEach(function (line, i) {
        line.split(/\s+/).filter(Boolean).forEach(function (tk, j) { words.push({ text: tk, x: j * 40, y: i * 20 }); });
      });
    }
    if (!words.length) return null;

    var width = words.reduce(function (mx, w) { return Math.max(mx, w.x); }, 1) + 1;
    var memberNicks = D.members.map(function (m) { return m.nick; });
    var lineMap = {};
    words.forEach(function (w) { var k = Math.round(w.y / 14); (lineMap[k] = lineMap[k] || []).push(w); });

    var rows = [];
    Object.keys(lineMap).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (k) {
      var ws = lineMap[k].sort(function (a, b) { return a.x - b.x; });
      var best = null;
      ws.forEach(function (w) {
        if (best) return;
        if (!/[A-Za-zÀ-ÿ]{3,}/.test(w.text)) return;
        var clean = w.text.replace(/[^A-Za-z0-9À-ÿ_.\[\]-]/g, '');
        if (clean.length < 3) return;
        var res = resolveNick(clean, memberNicks, aliases);
        if (res.nick) best = { nick: res.nick, x: w.x, read: clean };
      });
      if (!best) return;
      var nums = [];
      ws.forEach(function (w) {
        var mm = String(w.text).match(/\d+/g);
        if (mm) mm.forEach(function (n) { nums.push(parseInt(n, 10)); });
      });
      rows.push({ nick: best.nick, x: best.x, nums: nums, dist: bestD });
    });
    if (!rows.length) return null;

    var leftCount = rows.filter(function (r) { return r.x < width / 2; }).length;
    var side = leftCount >= rows.length - leftCount ? 'left' : 'right';
    var fanaticRows = rows.filter(function (r) { return side === 'left' ? r.x < width / 2 : r.x >= width / 2; });

    var players = fanaticRows.map(function (r, i) {
      var n = r.nums;
      // Colunas do PB: K / A / D / Objetivo / Headshot / Dano
      return {
        nick: r.nick, order: i + 1,
        kills: n[0] != null ? n[0] : null,
        assists: n[1] != null ? n[1] : null,
        deaths: n[2] != null ? n[2] : null,
        objectives: n[3] != null ? n[3] : null,
        headshots: n[4] != null ? n[4] : null,
        damage: n[5] != null ? n[5] : null,
        patente: null
      };
    });

    var fullLower = words.map(function (w) { return w.text; }).join(' ').toLowerCase();
    var map = null;
    (D.pbMaps || []).forEach(function (name) {
      if (!map && fullLower.indexOf(String(name).toLowerCase()) !== -1) map = name;
    });
    var result = null;
    if (/vit[óo]ria/.test(fullLower)) {
      var winnerSide = /azul/.test(fullLower) ? 'right' : (/vermelh/.test(fullLower) ? 'left' : null);
      if (winnerSide) result = winnerSide === side ? 'win' : 'loss';
    }
    return {
      map: map, result: result, scoreFanatic: null, scoreEnemy: null,
      teamSize: players.length, enemySize: Math.max(0, rows.length - players.length),
      side: side, players: players
    };
  }

  function clearPrintJobTimers(id) {
    if (printJobs[id]) { clearInterval(printJobs[id]); delete printJobs[id]; }
    if (printWatchdogs[id]) { clearTimeout(printWatchdogs[id]); delete printWatchdogs[id]; }
  }

  function startPrintAnalysis(id, apiImage) {
    var rec = findPrint(id);
    if (!rec) { try { releasePrintQueue(id); } catch (e) {} return; }
    var stages = ['Preparando imagem', 'IA FANATIC localizando o placar', 'IA FANATIC lendo os membros FANATIC', 'IA FANATIC cruzando brasões, TAGs e aprendizado', 'IA FANATIC validando resultado e ordem', 'IA FANATIC conferindo duplicidade'];
    var serverDone = !apiImage;
    var serverResult = null;
    if (!serverDone) {
      var finishServer = function (r) {
        if (serverDone) return;
        serverResult = r || null;
        serverDone = true;
        maybeFinishPrint(id, serverResult);
      };
      var tryLocal = function (aiErr) {
        var curRec = findPrint(id);
        // Já finalizado pelo cão de guarda (ou removido): não gasta OCR à toa.
        if (!curRec || curRec.status !== 'processing') return;
        if (aiErr) {
          curRec.aiError = String((aiErr && aiErr.message) || aiErr || 'falha desconhecida').slice(0, 300);
          save();
        }
        runLocalOcr(id, apiImage, function (fields) {
          finishServer(fields ? { fields: fields, source: 'leitor' } : null);
        });
      };
      if (apiEnabled()) {
        window.FANATIC_API.analyzePrint(apiImage, clanMemberNicks(), id, (S.learning && S.learning.nickAliases) || {}).then(function (r) {
          if (r && r.duplicate) finishServer({ duplicate: true });
          else if (r && r.fields) finishServer({ fields: r.fields, source: r.source || 'ia', sig: r.sig, decision: r.decision || null, ai: r.ai || null });
          else tryLocal('Resposta vazia da IA');
        }).catch(tryLocal);
      } else {
        tryLocal();
      }
    }
    clearPrintJobTimers(id);
    // Cão de guarda: se a leitura não terminar a tempo (IA lenta, rede caída,
    // aba suspensa no celular...), finaliza o print como pendente para
    // conferência e libera a fila — nunca exige recarregar a página.
    printWatchdogs[id] = setTimeout(function () {
      delete printWatchdogs[id];
      var cur = findPrint(id);
      if (!cur || cur.status !== 'processing') { try { releasePrintQueue(id); } catch (e) {} return; }
      serverDone = true; // ignora resposta atrasada da IA depois do prazo
      if (printJobs[id]) { clearInterval(printJobs[id]); delete printJobs[id]; }
      cur.progress = 100;
      if (!serverResult) cur.statusNote = 'Leitura demorou demais • confira ou reenvie';
      else cur.statusNote = '';
      finishPrintAnalysis(id, serverResult);
    }, PRINT_JOB_WATCHDOG_MS);
    printJobs[id] = setInterval(function () {
      var m = findPrint(id);
      if (!m) { clearInterval(printJobs[id]); delete printJobs[id]; return; }
      if (m.status !== 'processing') { clearInterval(printJobs[id]); delete printJobs[id]; return; }
      var inc = 6 + Math.random() * 9;
      m.progress = Math.min(100, (m.progress || 0) + inc);
      m.stage = stages[Math.min(stages.length - 1, Math.floor((m.progress / 100) * stages.length))];
      if (!serverDone && m.progress >= 100) m.stage = 'Validando leitura com IA...';
      var txt = document.querySelector('[data-print-progress-txt="' + id + '"]');
      if (txt) txt.textContent = Math.round(m.progress) + '%';
      var bar = document.querySelector('[data-print-progress-bar="' + id + '"]');
      if (bar) bar.innerHTML = U.progress(Math.max(3, m.progress), { sm: true });
      var cardTxt = document.querySelector('[data-print-card-txt="' + id + '"]');
      if (cardTxt) cardTxt.textContent = Math.round(m.progress) + '%';
      var cardBar = document.querySelector('[data-print-card-bar="' + id + '"]');
      if (cardBar) cardBar.innerHTML = U.progress(Math.max(3, m.progress), { sm: true });
      var cardStage = document.querySelector('[data-print-card-stage="' + id + '"]');
      if (cardStage && m.stage) cardStage.textContent = m.stage;
      if (m.progress >= 100) {
        clearInterval(printJobs[id]);
        delete printJobs[id];
        if (serverDone) finishPrintAnalysis(id, serverResult);
      }
    }, 420);
  }

  function maybeFinishPrint(id, srv) {
    var m = findPrint(id);
    if (!m || m.status !== 'processing' || (m.progress || 0) < 100) return;
    finishPrintAnalysis(id, srv);
  }

  function numOrNull(v) {
    var n = Number(v);
    return v === null || v === undefined || v === '' || !isFinite(n) ? null : n;
  }

  /* Converte a leitura da IA (JSON do placar) no formato interno, aplicando
     as mesmas regras de nicks, TAGs e referências aprendidas. */
  function buildServerAnalysis(fields) {
    fields = fields || {};
    var memberNicks = clanMemberNicks();
    var aliases = (S.learning && S.learning.nickAliases) || {};
    var issues = [];
    function mapSide(v) {
      var s = String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      if (!s) return null;
      if (['left', 'esquerda', 'red', 'vermelho', 'fr'].indexOf(s) !== -1) return 'left';
      if (['right', 'direita', 'blue', 'azul', 'ct'].indexOf(s) !== -1) return 'right';
      return null;
    }
    var side = mapSide(fields.side) || mapSide(fields.fanaticSide);
    var winnerSide = mapSide(fields.winnerSide) || mapSide(fields.winner);
    var leftScore = numOrNull(fields.leftScore);
    var rightScore = numOrNull(fields.rightScore);
    var players = (Array.isArray(fields.players) ? fields.players : []).map(function (p, i) {
      p = p || {};
      var readNick = String(p.nick || '').trim();
      var crestFlag = p.hasClanCrest === true || p.hasClanCrest === 'true' || p.hasClanCrest === 1 || p.hasCrest === true;
      var crestDenied = p.hasClanCrest === false || p.hasClanCrest === 'false' || p.hasClanCrest === 0 || p.hasCrest === false;
      var res = resolveNick(readNick, memberNicks, aliases);
      var matchedNick = res.nick;
      var crestNew = false;
      if (!matchedNick && readNick && crestFlag && !crestDenied) {
        var cleanCrestNick = readNick.replace(/[^A-Za-z0-9À-ÿ_.\[\]-]/g, '').trim().slice(0, 40);
        if (cleanCrestNick) {
          matchedNick = cleanCrestNick;
          crestNew = true;
        }
      }
      // Jogador sem brasão/TAG reconhecido não é do clã: apenas ignora (não bloqueia
      // a aprovação da partida). Só marca incerteza quando o nick foi "chutado"
      // por aproximação — erros pequenos de leitura (maiúsculas/acentos/prefixo)
      // são aceitos.
      if (matchedNick && !crestNew && res.how === 'aproximado') {
        issues.push('Nick incerto: ' + readNick + ' → ' + matchedNick + ' (confira)');
      }
      return {
        order: i + 1, readNick: readNick, matchedNick: matchedNick, isFanatic: !!matchedNick,
        crestNew: crestNew, hasClanCrest: crestFlag, teamPos: i + 1,
        kills: numOrNull(p.kills), deaths: numOrNull(p.deaths), assists: numOrNull(p.assists),
        headshots: numOrNull(p.headshots), damage: numOrNull(p.damage), objectives: numOrNull(p.objectives),
        patente: p.patente ? String(p.patente) : null
      };
    });
    var matched = players.filter(function (p) { return p.matchedNick; });
    var declaredSize = numOrNull(fields.teamSize);
    if (declaredSize != null && declaredSize >= 1 && declaredSize <= 8 && declaredSize !== matched.length) {
      issues.push('Quantidade de jogadores FANATIC (' + matched.length + ') diverge do placar (' + declaredSize + ')');
    }
    var scoreFanatic = numOrNull(fields.scoreFanatic);
    var scoreEnemy = numOrNull(fields.scoreEnemy);
    var result = fields.result === 'win' || fields.result === 'loss' ? fields.result : null;
    if (side && leftScore != null && rightScore != null) {
      scoreFanatic = side === 'left' ? leftScore : rightScore;
      scoreEnemy = side === 'left' ? rightScore : leftScore;
    }
    if (side && winnerSide) {
      result = winnerSide === side ? 'win' : 'loss';
    } else if (scoreFanatic != null && scoreEnemy != null && scoreFanatic !== scoreEnemy) {
      result = scoreFanatic > scoreEnemy ? 'win' : 'loss';
    }
    var f = {
      map: fields.map ? String(fields.map) : null,
      result: result,
      scoreFanatic: scoreFanatic,
      scoreEnemy: scoreEnemy,
      teamSize: matched.length || numOrNull(fields.teamSize) || 0,
      enemySize: numOrNull(fields.enemySize) || 0,
      side: side,
      leftScore: leftScore,
      rightScore: rightScore,
      winnerSide: winnerSide,
      clanCrest: 'fanatic', enemyCrest: 'adversário'
    };
    // Regra de aprovação automática: basta saber o RESULTADO (vitória/derrota)
    // e os MEMBROS do clã na ordem (colocação). K/D/A e mapa não são obrigatórios.
    if (!f.result) issues.push('Resultado ilegível');
    if (!matched.length) issues.push('Nenhum jogador FANATIC identificado');
    (fields.extraIssues || []).forEach(function (t) { issues.push(t); });
    var confidence = 0;
    if (matched.length) confidence += 45;
    if (f.result === 'win' || f.result === 'loss') confidence += 35;
    if (f.map) confidence += 20;
    if (issues.length) confidence = Math.min(confidence, 58);
    var signature = [f.map, f.scoreFanatic + 'x' + f.scoreEnemy, matched.map(function (p) { return p.matchedNick + ':' + p.kills + ':' + p.deaths; }).join(',')].join('|');
    return { fields: f, players: players, issues: issues, confidence: confidence, signature: signature, source: 'ia' };
  }

  /* Finaliza um print e SEMPRE libera a fila (mesmo já decidido ou com erro). */
  function finishPrintAnalysis(id, srv) {
    clearPrintJobTimers(id);
    try {
      finishPrintAnalysisCore(id, srv);
    } catch (errFinish) {
      console.warn('[print] falha ao finalizar análise', errFinish);
      try {
        var stuck = findPrint(id);
        if (stuck && stuck.status === 'processing') {
          stuck.status = 'pending';
          stuck.progress = 100;
          stuck.statusNote = 'Falha ao concluir a análise • confira ou reenvie';
          save();
          refresh();
        }
      } catch (eRecover) {}
    } finally {
      try { releasePrintQueue(id); } catch (eRel) {}
    }
  }

  function finishPrintAnalysisCore(id, srv) {
    pqDelete(id);
    unmarkLocalPrint(id);
    var rec = findPrint(id);
    if (!rec) return;
    // Já decidido (ex.: duas chamadas ao mesmo tempo): não pontua duas vezes.
    if (rec.status !== 'processing') return;
    if (srv && srv.duplicate) {
      rec.progress = 100;
      rec.status = 'rejected';
      rec.reviewedAt = Date.now();
      rec.rejectNote = 'Partida duplicada: esta imagem já foi enviada por outro membro.';
      rec.statusNote = 'Recusada • duplicidade comprovada';
      adminLog('Print ' + String(rec.id).toUpperCase() + ' enviado por ' + (rec.owner || SELF_NICK) + ' recusado: ' + rec.rejectNote, 'WARN', 'gold');
      save();
      applyAdminData();
      refresh();
      toast('Print recusado', rec.rejectNote, 'muted');
      return;
    }
    var analysis = null;
    if (srv && srv.fields) {
      try { analysis = buildServerAnalysis(srv.fields); if (analysis && srv.source) analysis.source = srv.source; } catch (errIa) { analysis = null; }
    }
    if (srv && srv.sig) rec.serverSig = srv.sig;
    if (!analysis) {
      // Sem leitura confiável (IA indisponível e OCR local não leu): NUNCA inventa
      // dados. O print vai para conferência com o motivo explícito.
      analysis = {
        fields: { map: null, result: null, scoreFanatic: null, scoreEnemy: null, teamSize: 0, enemySize: 0, side: null, leftScore: null, rightScore: null, winnerSide: null, clanCrest: 'fanatic', enemyCrest: 'adversário' },
        players: [],
        issues: ['Leitura automática indisponível • confira o print ou reenvie'],
        confidence: 0,
        signature: 'sem-leitura-' + rec.id,
        source: 'indisponivel'
      };
    }
    // Só a leitura da IA pode aprovar sozinha. OCR local (ou sem leitura) vai
    // sempre para conferência do ADM/Auxiliar.
    if (analysis.source !== 'ia' && !(analysis.issues || []).length) {
      analysis.issues = [analysis.source === 'leitor'
        ? 'Leitura local (OCR): confira o print antes de aprovar'
        : 'Leitura automática indisponível • confira o print antes de aprovar'];
    }
    // Decisão do motor próprio IA FANATIC (vem do servidor junto com a leitura).
    var aiDecision = srv && srv.decision && typeof srv.decision === 'object' ? srv.decision : null;
    if (aiDecision) {
      var aiDecisionKind = aiDecision.decision === 'approve' || aiDecision.decision === 'reject' ? aiDecision.decision : 'review';
      rec.aiVerdict = {
        engine: aiDecision.engine || 'fanatic-ai-1',
        decision: aiDecisionKind,
        verdict: aiDecision.verdict || (aiDecisionKind === 'approve' ? 'aprovada' : (aiDecisionKind === 'reject' ? 'recusada' : 'revisar')),
        confidence: Number(aiDecision.confidence) || 0,
        reasons: Array.isArray(aiDecision.reasons) ? aiDecision.reasons.slice(0, 4) : [],
        at: Date.now()
      };
    } else {
      delete rec.aiVerdict;
    }
    // Plano B da IA FANATIC: se o provedor de visão externo falhar e a leitura
    // local (OCR no navegador) vier limpa, o motor aprova sozinho com as mesmas
    // regras (resultado + membros do clã + ordem, sem repetição e até 8).
    if (!rec.aiVerdict && analysis.source === 'leitor' && !(analysis.issues || []).length) {
      var localMatched = (analysis.players || []).filter(function (p) { return p && p.matchedNick; });
      var localSeen = {};
      var localDup = false;
      localMatched.forEach(function (p) {
        var k = normNick(p.matchedNick) || String(p.matchedNick).toLowerCase();
        if (localSeen[k]) localDup = true;
        localSeen[k] = true;
      });
      if (analysis.fields && (analysis.fields.result === 'win' || analysis.fields.result === 'loss') &&
          localMatched.length >= 1 && localMatched.length <= 8 && !localDup) {
        rec.aiVerdict = {
          engine: 'fanatic-ai-1',
          decision: 'approve',
          verdict: 'aprovada',
          confidence: Number(analysis.confidence) || 80,
          reasons: ['Leitura local validada pela IA FANATIC: ' + localMatched.length + ' jogador(es) FANATIC • ' + (analysis.fields.result === 'win' ? 'vitória' : 'derrota') + '.'],
          source: 'local',
          at: Date.now()
        };
      }
    }
    rec.analysis = analysis;
    rec.progress = 100;
    rec.seed = rec.seed;

    // Antifraude: mesma imagem (assinatura) ou mesmo conteúdo lido de uma
    // partida JÁ APROVADA = duplicada. Prints recusados/pendentes antigos
    // (inclusive reenvios com correção) não bloqueiam o envio novo.
    var dup = (S.matchPrints || []).filter(function (m) {
      if (m.id === rec.id || m.status !== 'approved') return false;
      if (rec.imageSig && m.imageSig && m.imageSig === rec.imageSig) return true;
      return m.analysis && m.analysis.signature && m.analysis.signature === analysis.signature;
    })[0];

    function autoApprovePrint(note) {
      applyPrintAwards(rec);
      if (!(rec.awards || []).length) {
        rec.status = 'pending';
        rec.statusNote = 'Nenhum jogador FANATIC reconhecido • aguarda o ADM';
        return false;
      }
      rec.status = 'approved';
      rec.statusNote = note;
      rec.autoPending = true;
      // O envio novo substitui cópias pendentes antigas do mesmo envio/dono.
      S.matchPrints = (S.matchPrints || []).filter(function (m) {
        if (m.id === rec.id || m.status !== 'pending') return true;
        if ((m.owner || '') !== (rec.owner || '')) return true;
        var sameImg = !!(rec.imageSig && m.imageSig && m.imageSig === rec.imageSig);
        var sameSig = !!(analysis.signature && m.analysis && m.analysis.signature === analysis.signature);
        return !(sameImg || sameSig);
      });
      S.learning = S.learning || { nickAliases: {} };
      (analysis.players || []).forEach(function (p) {
        if (p.readNick && p.matchedNick && p.readNick !== p.matchedNick && isSafeLearnedAlias(p.readNick, p.matchedNick)) S.learning.nickAliases[p.readNick] = p.matchedNick;
      });
      autoCreditOwnPrints();
      return true;
    }

    var aiKind = rec.aiVerdict && rec.aiVerdict.decision;
    var aiReasons = (rec.aiVerdict && rec.aiVerdict.reasons) || [];
    if (dup) {
      rec.status = 'rejected';
      rec.reviewedAt = Date.now();
      rec.rejectNote = 'Partida duplicada: já registrada no print ' + String(dup.id).toUpperCase() + '.';
      rec.statusNote = 'Recusada • duplicidade comprovada';
    } else if (aiKind === 'reject') {
      rec.status = 'rejected';
      rec.reviewedAt = Date.now();
      rec.rejectNote = 'IA FANATIC: ' + (aiReasons[0] || 'print inválido para pontuar.');
      rec.statusNote = 'Recusada pela IA FANATIC';
    } else if (aiKind === 'review') {
      rec.status = 'pending';
      rec.statusNote = 'IA FANATIC em dúvida: ' + (aiReasons[0] || 'confira o print');
    } else if (aiKind === 'approve') {
      // Aprovar o máximo possível: pendências leves de leitura (nick aproximado
      // já reconhecido ou divergência de quantidade) NÃO impedem a aprovação
      // quando o motor já confirmou resultado + membros + ordem. Só vai para
      // conferência se houver uma pendência realmente bloqueante.
      var blocking = (analysis.issues || []).filter(function (t) {
        return !/^Nick incerto:/i.test(t) && !/^Quantidade de jogadores FANATIC/i.test(t);
      });
      if (blocking.length) {
        rec.status = 'pending';
        rec.statusNote = blocking[0];
      } else {
        autoApprovePrint('Aprovada pela IA FANATIC');
      }
    } else if (analysis.issues.length || analysis.confidence < 60) {
      rec.status = 'pending';
      rec.statusNote = analysis.issues[0] || 'Leitura inconclusiva • conferência do ADM';
    } else {
      autoApprovePrint('Aprovada automaticamente');
    }
    var ownerLog = rec.owner || SELF_NICK;
    if (rec.status === 'approved') {
      var byAI = String(rec.statusNote || '').indexOf('IA FANATIC') !== -1;
      adminLog('Partida ' + String(rec.id).toUpperCase() + ' enviada por ' + ownerLog + ' aprovada' + (byAI ? ' pela IA FANATIC' : (rec.autoPending ? ' automaticamente' : ' pelo ADM')) + '. Pontos: ' + (printAwardsLogText(rec) || 'sem jogadores') + (rec.fgAmount > 0 ? ' • FG liberado: ' + fmt(rec.fgAmount) : '') + '.', 'GOLD', 'gold');
    } else if (rec.status === 'rejected') {
      adminLog('Partida ' + String(rec.id).toUpperCase() + ' enviada por ' + ownerLog + ' recusada: ' + (rec.rejectNote || 'não aceita') + '.', 'WARN', 'gold');
    } else {
      adminLog('Print ' + String(rec.id).toUpperCase() + ' enviado por ' + ownerLog + ' aguardando conferência do ADM (' + (rec.statusNote || 'leitura inconclusiva') + ').', 'INFO', 'neon');
    }
    save();
    applyAdminData();
    refresh();
    if (rec.status === 'approved') {
      var aiApprovedTitle = String(rec.statusNote || '').indexOf('IA FANATIC') !== -1 ? 'Partida aprovada pela IA FANATIC!' : 'Partida aprovada automaticamente!';
      toast(aiApprovedTitle, analysis.players.filter(function (p) { return p.matchedNick; }).length + ' jogador(es) pontuaram' + (rec.fgAmount > 0 ? ' • +' + fmt(rec.fgAmount) + ' FG liberados para resgate' : '') + '.', 'gold');
    } else if (rec.status === 'rejected') {
      toast(String(rec.statusNote || '').indexOf('IA FANATIC') !== -1 ? 'Print recusado pela IA FANATIC' : 'Print recusado', rec.rejectNote, 'muted');
    } else {
      toast('Print enviado para conferência', 'O ADM vai revisar os dados inconclusivos. A imagem foi preservada.', 'muted');
    }
  }

  function submitPrintUpload(form) {
    if (!requireLogin('enviar o print da partida')) return;
    if (pendingPrintLoading > 0) {
      toast('Aguarde as imagens', pendingPrintLoading + ' imagem(ns) ainda estão sendo preparadas. Aguarde um instante e envie novamente.', 'gold');
      return;
    }
    if (!pendingPrints.length) {
      toast('Nenhum print selecionado', 'Escolha uma ou mais imagens do placar antes de enviar.', 'gold');
      return;
    }
    var infos = pendingPrints.slice();
    pendingPrints = [];
    var created = [];
    infos.forEach(function (info) {
      var rec = {
        id: 'pm' + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100),
        at: Date.now(),
        owner: SELF_NICK,
        boost: { pts: H.pointsActive(S), gold: H.goldActive(S) },
        thumb: info.thumb,
        imgW: info.w, imgH: info.h, bytes: info.bytes, fileName: info.name,
        seed: info.seed,
        imageSig: 'img-' + info.seed + '-' + info.bytes,
        status: 'processing',
        progress: 0,
        stage: 'Preparando imagem',
        analysis: null,
        pointsTable: JSON.parse(JSON.stringify(D.matchPoints || {})),
        fgRules: Object.assign({}, D.matchFg || {}),
        fgAmount: 0,
        fgClaimed: false
      };
      S.matchPrints.unshift(rec);
      trimPrintList();
      markLocalPrint(rec.id);
      if (info.apiImage) pqPut({ id: rec.id, image: info.apiImage, at: rec.at });
      created.push({ id: rec.id, image: info.apiImage });
    });
    adminLog(SELF_NICK + ' enviou ' + infos.length + ' print' + (infos.length > 1 ? 's' : '') + ' de partida para ' + (infos.length > 1 ? 'análise' : 'a análise') + '.', 'INFO', 'neon');
    save();
    closeModal();
    refresh();
    toast(infos.length > 1 ? 'Prints recebidos!' : 'Print recebido!', infos.length + ' imagem(ns) na fila de leitura em segundo plano. Você pode continuar usando o site.', 'neon');
    created.forEach(function (c) { printQueue.push(c); });
    pumpPrintQueue();
  }

  /* Mantém a lista compartilhada leve: prints pendentes nunca saem; os já decididos mais antigos saem primeiro. */
  function trimPrintList() {
    var list = S.matchPrints || [];
    while (list.length > 60) {
      var idx = -1;
      for (var i = list.length - 1; i >= 0; i--) {
        if (list[i].status !== 'pending' && list[i].status !== 'processing') { idx = i; break; }
      }
      if (idx < 0) break;
      list.splice(idx, 1);
    }
  }

  /* ---------- Fila local de análise (persistida no navegador) ---------- */
  var LOCAL_PRINT_IDS_KEY = 'fanaticArenaV2.localPrintIds';

  function localPrintIds() {
    try {
      var list = JSON.parse(localStorage.getItem(LOCAL_PRINT_IDS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function setLocalPrintIds(list) {
    try { localStorage.setItem(LOCAL_PRINT_IDS_KEY, JSON.stringify((list || []).slice(0, 80))); } catch (e) { }
  }
  function markLocalPrint(id) {
    var list = localPrintIds();
    if (list.indexOf(id) === -1) { list.push(id); setLocalPrintIds(list); }
  }
  function unmarkLocalPrint(id) {
    var list = localPrintIds();
    var i = list.indexOf(id);
    if (i !== -1) { list.splice(i, 1); setLocalPrintIds(list); }
  }

  function enqueuePrintJob(job) {
    if (!job || !job.id || !job.image) return;
    if (printJobs[job.id]) return;
    if (printQueue.some(function (q) { return q.id === job.id; })) return;
    printQueue.push(job);
  }

  function pumpPrintQueue() {
    if (printQueueBusy) {
      // destrava fila presa (ex.: análise travada) para não exigir refresh
      var cur = printCurrentId ? findPrint(printCurrentId) : null;
      if (!cur || cur.status !== 'processing') { printQueueBusy = false; printCurrentId = null; }
      else return;
    }
    while (printQueue.length) {
      var job = printQueue.shift();
      var rec = findPrint(job && job.id);
      // Job antigo/já decidido (ou print apagado): descarta e segue para o próximo.
      if (!job || !job.id || !rec || rec.status !== 'processing') continue;
      printQueueBusy = true;
      printCurrentId = job.id;
      // O card lateral acompanha o print que está sendo analisado.
      try { renderRight(); } catch (eCard) { }
      try {
        startPrintAnalysis(job.id, job.image);
      } catch (e) {
        console.warn('[printQueue] start falhou', e);
        printQueueBusy = false;
        printCurrentId = null;
        try {
          var failed = findPrint(job.id);
          if (failed && failed.status === 'processing') {
            failed.status = 'pending';
            failed.progress = 100;
            failed.statusNote = 'Falha ao iniciar a análise • confira ou reenvie';
            save();
            refresh();
          }
        } catch (eFailed) {}
        continue;
      }
      return;
    }
  }

  function releasePrintQueue(jobId) {
    // Só libera se ainda for o job atual (evita destravar/duplicar outro job).
    if (jobId && printCurrentId && jobId !== printCurrentId) return;
    printQueueBusy = false;
    printCurrentId = null;
    pumpPrintQueue();
  }

  /* Retoma a fila depois de recarregar a página: os prints em análise são
     reenfileirados com a imagem guardada no IndexedDB. Só marca como
     interrompido quando a imagem não existe mais neste navegador. */
  function resumePrintQueue() {
    if (printQueueResumed || !isLoggedIn()) return;
    printQueueResumed = true;
    pqAll(function (jobs) {
      var byId = {};
      jobs.forEach(function (j) { if (j && j.id && j.image) byId[j.id] = j; });
      var localIds = localPrintIds();
      var keptIds = [];
      var changed = false;
      var pendingJobs = [];
      // Percorre do envio mais antigo para o mais novo (a lista fica em ordem
      // inversa); empates de horário seguem a ordem original de envio.
      (S.matchPrints || []).slice().reverse().forEach(function (m) {
        if (!m || !m.id) return;
        var isMine = (m.owner || SELF_NICK) === SELF_NICK;
        if (m.status !== 'processing') {
          if (byId[m.id]) { pqDelete(m.id); delete byId[m.id]; }
          if (localIds.indexOf(m.id) !== -1) unmarkLocalPrint(m.id);
          return;
        }
        if (!isMine) return;
        var job = byId[m.id];
        if (job) {
          pendingJobs.push({ id: m.id, image: job.image, at: job.at, order: Number(m.at) || 0 });
          keptIds.push(m.id);
          delete byId[m.id];
        } else if (localIds.indexOf(m.id) !== -1) {
          m.status = 'pending';
          m.progress = 100;
          m.statusNote = 'Análise interrompida ao recarregar • confira ou reenvie';
          unmarkLocalPrint(m.id);
          changed = true;
        }
      });
      Object.keys(byId).forEach(function (id) { pqDelete(id); });
      setLocalPrintIds(localIds.filter(function (id) { return keptIds.indexOf(id) !== -1; }));
      // Processa na ordem de envio (mais antigo primeiro), igual à fila original.
      // (a lista já foi percorrida em ordem cronológica; o sort mantém o empate estável)
      pendingJobs.sort(function (a, b) { return a.order - b.order; });
      pendingJobs.forEach(function (p) { enqueuePrintJob({ id: p.id, image: p.image, at: p.at }); });
      if (changed) save();
      pumpPrintQueue();
      try { renderRight(); } catch (eCard) { }
    });
  }

  /* Parte do FG de uma partida que pertence ao próprio jogador (0,25 por
     vitória, conforme os prêmios do print) — nunca o total dos outros. */
  function printSelfFgShare(m) {
    var selfCanon = D.canonicalNick(SELF_NICK || (S.session && S.session.nick) || '');
    var sum = 0;
    ((m && m.awards) || []).forEach(function (w) {
      if (w && D.canonicalNick(w.nick) === selfCanon) sum += Number(w.fg) || 0;
    });
    return round2(sum);
  }

  function matchFgState(m) {
    if (!m || m.status !== 'approved') return { state: 'none' };
    var mine = printSelfFgShare(m);
    var until = (m.approvedAt || m.at) + (m.fgWindowMin || (D.matchFg && D.matchFg.windowMin) || 60) * 60000;
    if (printCreditedFor(m, SELF_NICK)) return { state: 'claimed', amount: mine, auto: true };
    if (m.fgClaimed) return { state: 'claimed', amount: mine, auto: !!m.fgCredited };
    if (!(mine > 0)) return { state: 'none' };
    if (Date.now() > until) return { state: 'expired', amount: mine };
    return { state: 'claimable', amount: mine, until: until };
  }

  function claimMatchFg(id) {
    if (!requireLogin('resgatar o FG da partida')) return;
    var m = findPrint(id);
    var info = matchFgState(m);
    if (info.state !== 'claimable' || !(info.amount > 0)) return;
    S.fg = round2(S.fg + info.amount);
    if (m.spinsOwed > 0) { S.bonusSpins = (Number(S.bonusSpins) || 0) + m.spinsOwed; m.spinsOwed = 0; }
    m.fgClaimed = true;
    m.fgClaimedAt = Date.now();
    markPrintCredited(m, SELF_NICK);
    addLedger('sistema', 'FG de partida aprovada (print)', info.amount, 'fg');
    save();
    refresh();
    toast('FG resgatado!', '+' + fmt(info.amount) + ' FG creditados no seu saldo.', 'gold');
  }

  function claimAllMatchFg() {
    if (!requireLogin('resgatar o FG das partidas')) return;
    var total = 0, count = 0;
    (S.matchPrints || []).forEach(function (m) {
      var info = matchFgState(m);
      if (info.state !== 'claimable' || !(info.amount > 0)) return;
      total = round2(total + info.amount);
      count++;
      if (m.spinsOwed > 0) { S.bonusSpins = (Number(S.bonusSpins) || 0) + m.spinsOwed; m.spinsOwed = 0; }
      m.fgClaimed = true;
      m.fgClaimedAt = Date.now();
      markPrintCredited(m, SELF_NICK);
    });
    if (!count) return;
    S.fg = round2(S.fg + total);
    addLedger('sistema', count + ' resgate(s) de FG de partidas', total, 'fg');
    save();
    refresh();
    toast('FG resgatado!', '+' + fmt(total) + ' FG de ' + count + ' partida(s) creditados no seu saldo.', 'gold');
  }

  /* ---------- Revisão do ADM ---------- */
  /* Exclui um envio do histórico. Depois disso a mesma foto pode ser
     enviada de novo (a assinatura local e a do banco são liberadas). */
  function revertPrintAwards(m) {
    if (!m || !m.awards || !m.awards.length) return;
    var win = m.analysis && m.analysis.fields && m.analysis.fields.result === 'win';
    (m.awards || []).forEach(function (w) {
      var cur = getMember(w.nick);
      if (!cur) return;
      var ov = Object.assign({}, S.adminData.members[w.nick] || {});
      ov.points = Math.max(0, Math.round((Number(cur.points) || 0) - (Number(w.pts) || 0)));
      if (win) ov.wins = Math.max(0, (Number(cur.wins) || 0) - 1);
      else ov.losses = Math.max(0, (Number(cur.losses) || 0) - 1);
      ov.kills = Math.max(0, (Number(cur.kills) || 0) - (Number(w.kills) || 0));
      ov.deaths = Math.max(0, (Number(cur.deaths) || 0) - (Number(w.deaths) || 0));
      ov.assists = Math.max(0, (Number(cur.assists) || 0) - (Number(w.assists) || 0));
      S.adminData.members[w.nick] = ov;
    });
    var selfCanonRev = D.canonicalNick(SELF_NICK);
    var mineFg = 0;
    (m.awards || []).forEach(function (w) { if (w && D.canonicalNick(w.nick) === selfCanonRev) mineFg += (Number(w.fg) || 0); });
    if (printCreditedFor(m, SELF_NICK) && mineFg > 0) {
      S.fg = Math.max(0, round2(S.fg - mineFg));
      addLedger('sistema', 'Estorno do FG da partida excluída/desfeita', -mineFg, 'fg');
    }
    m.credited = {};
    m.awards = [];
    m.awarded = false;
    m.fgAmount = 0;
    m.fgClaimed = false;
    m.fgCredited = false;
  }

  /* Exclui o print de verdade: remove no servidor (ação dedicada) e localmente.
     Libera a assinatura da foto para permitir reenvio. */
  function performDeletePrint(id) {
    if (!isMaster() || !isLoggedIn()) { toast('Acesso restrito', 'Somente o Master pode excluir um envio.', 'gold'); return; }
    var m = findPrint(id);
    if (!m) { refresh(); return; }
    if (m.status === 'approved') revertPrintAwards(m);
    if (apiEnabled()) {
      fetch('/api/site', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete-print', id: String(id) })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (j && j.updatedAt) sharedVersion = j.updatedAt;
          refresh();
        });
      }).catch(function () {
        toast('Exclusão local', 'Não foi possível confirmar no servidor agora. A sincronização vai tentar novamente.', 'gold');
      });
    }
    if (m.serverSig && apiEnabled()) window.FANATIC_API.forgetPrint(m.serverSig).catch(function () { });
    clearPrintJobTimers(id);
    if (printCurrentId === id) { printQueueBusy = false; printCurrentId = null; }
    pqDelete(id);
    unmarkLocalPrint(id);
    S.matchPrints = (S.matchPrints || []).filter(function (x) { return x.id !== id; });
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Print excluído', 'A foto pode ser enviada novamente.', 'muted');
    try { pumpPrintQueue(); } catch (eQ) {}
  }

  /* ==========================================================================
     EXCLUIR CONTA (ADM • Master): apaga login/senha/sessões/estado do jogador
     no servidor e remove o membro do site (ranking). Histórico de partidas e
     prêmios já concedidos permanecem. Vale para contas normais e membros
     criados automaticamente pelo brasão/IA. */
  function deleteMemberAccount(nick) {
    if (!isMaster() || !isLoggedIn()) { toast('Acesso restrito', 'Somente o Master pode excluir contas.', 'gold'); return; }
    if (!nick) return;
    var nk = nickKeyOf(nick);
    if (nk === nickKeyOf(SELF_NICK) || nk === 'neghajufntc') {
      toast('Não permitido', 'A conta Master não pode ser excluída.', 'gold');
      return;
    }
    var hasLogin = !!(S.accountNicks && (S.accountNicks[nk] || S.accountNicks[nickKeyOf(D.canonicalNick(nick))]));
    confirmModal({
      title: 'Excluir conta ' + nick + '?',
      eyebrow: 'Painel ADM • Exclusão definitiva',
      icon: 'trash',
      tone: 'gold',
      confirmLabel: 'Excluir conta',
      confirmAction: 'delete-account-confirm',
      confirmData: { nick: nick },
      body: '<p>Isso exclui a conta <strong>' + esc(nick) + '</strong> de vez' +
        (hasLogin ? ': o login e a senha são apagados e a pessoa não entra mais com esse ID' : '') + '.</p>' +
        '<p class="txt-sm muted">O membro sai do ranking e do site. O histórico de partidas e prêmios já concedidos permanece.</p>' +
        '<p class="txt-sm muted">Se a pessoa se cadastrar de novo com este nick depois, a conta pode ser criada novamente.</p>',
      onConfirm: function () { performDeleteAccount(nick); }
    });
  }

  function performDeleteAccount(nick) {
    if (!isMaster() || !isLoggedIn()) return;
    var nk = nickKeyOf(nick);
    if (nk === nickKeyOf(SELF_NICK) || nk === 'neghajufntc') {
      toast('Não permitido', 'A conta Master não pode ser excluída.', 'gold');
      return;
    }
    function finishDeleteAccount(j) {
      var canonNick = (j && j.nick) || nick;
      var k = nickKeyOf(nick);
      var kc = nickKeyOf(canonNick);
      S.adminData = normalizeAdminData(S.adminData);
      var members = S.adminData.members;
      Object.keys(members).forEach(function (mk) {
        var row = members[mk];
        if (nickKeyOf(mk) === k || nickKeyOf(mk) === kc || (row && row.nick && (nickKeyOf(row.nick) === k || nickKeyOf(row.nick) === kc))) {
          delete members[mk];
        }
      });
      // Fica oculto (inclui membros da base) e snapshots antigos não recriam.
      members[canonNick] = { nick: canonNick, role: 'Membro', _deleted: true };
      if (Array.isArray(S.newPlayers)) S.newPlayers = S.newPlayers.filter(function (p) { return !(p && p.nick && (nickKeyOf(p.nick) === k || nickKeyOf(p.nick) === kc)); });
      if (Array.isArray(S.auxRecruited)) S.auxRecruited = S.auxRecruited.filter(function (p) { return !(p && p.nick && (nickKeyOf(p.nick) === k || nickKeyOf(p.nick) === kc)); });
      if (S.accountNicks) { delete S.accountNicks[k]; delete S.accountNicks[kc]; }
      if (j && j.updatedAt) sharedVersion = j.updatedAt;
      save();
      applyAdminData();
      refresh();
      toast('Conta excluída', canonNick + ' saiu do site e do ranking.' + (j && j.deletedLogin ? ' O login foi apagado.' : ''), 'muted');
    }
    if (!apiEnabled()) { finishDeleteAccount({}); return; }
    fetch('/api/site', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete-account', nick: nick })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.ok) throw new Error((j && j.error) || 'Não foi possível excluir a conta');
        return j;
      });
    }).then(finishDeleteAccount).catch(function (err) {
      // Só aplica localmente se o servidor confirmou (evita mostrar excluído com a conta ainda ativa).
      toast('Não foi possível excluir a conta', (err && err.message) || 'Tente novamente.', 'gold');
    });
  }

  function deletePrintRecord(id) {
    var m = findPrint(id);
    if (!m) return;
    if (!isMaster() || !isLoggedIn()) { toast('Acesso restrito', 'Somente o Master pode excluir um envio.', 'gold'); return; }
    confirmModal({
      title: 'Excluir este envio?',
      eyebrow: 'Painel ADM • ' + String(m.id).toUpperCase(),
      icon: 'trash',
      tone: 'gold',
      confirmLabel: 'Excluir print',
      confirmAction: 'delete-print-confirm',
      confirmData: { id: String(m.id) },
      body: '<p>O print sai do histórico' + (m.status === 'approved' ? ' (os pontos e o FG já creditados <strong>não</strong> são removidos automaticamente — use "Desfazer" antes se quiser estornar)' : '') + '.</p>' +
        '<p class="txt-sm muted">A foto é apagada do servidor e pode ser enviada novamente depois.</p>',
      onConfirm: function () { performDeletePrint(m.id); }
    });
  }


  function renumberPrintPlayers() {
    var tbody = document.getElementById('printPlayersBody');
    if (!tbody) return;
    var rowsN = tbody.querySelectorAll('[data-print-player]');
    for (var i = 0; i < rowsN.length; i++) {
      var cell = rowsN[i].querySelector('.print-pos');
      if (cell) cell.textContent = (i + 1) + 'º';
    }
  }
  function movePrintPlayerRow(el, dir) {
    var tr = el && el.closest ? el.closest('tr') : null;
    if (!tr || !tr.parentNode) return;
    var d = Number(dir) < 0 ? -1 : 1;
    if (d < 0 && tr.previousElementSibling) tr.parentNode.insertBefore(tr, tr.previousElementSibling);
    else if (d > 0 && tr.nextElementSibling) tr.parentNode.insertBefore(tr.nextElementSibling, tr);
    renumberPrintPlayers();
  }
  function printMoveButtonsHtml() {
    return '<button type="button" class="icon-btn" data-action="move-print-player" data-dir="-1" aria-label="Subir colocação" title="Subir colocação">' + icon('chevron-up') + '</button>' +
      '<button type="button" class="icon-btn" data-action="move-print-player" data-dir="1" aria-label="Descer colocação" title="Descer colocação">' + icon('chevron-down') + '</button>';
  }
  function addPrintPlayerRow() {
    var tbody = document.getElementById('printPlayersBody');
    if (!tbody) return;
    var idx = tbody.querySelectorAll('[data-print-player]').length;
    if (idx >= 8) { toast('Máximo de jogadores', 'Uma partida pode ter no máximo 8 membros da FANATIC pontuando.', 'gold'); return; }
    var opts = '<option value="">Adversário / não FANATIC</option>' + D.members.map(function (mm) {
      return '<option value="' + esc(mm.nick) + '">' + esc(mm.nick) + '</option>';
    }).join('');
    var tr = document.createElement('tr');
    tr.setAttribute('data-print-player', '');
    tr.setAttribute('data-read-nick', '');
    tr.innerHTML = '<td class="print-pos">' + (idx + 1) + 'º</td>' +
      '<td><select class="select" name="nick-' + idx + '">' + opts + '</select>' +
        '<div class="txt-xs muted" style="margin-top:3px">Lido: manual</div></td>' +
      '<td style="white-space:nowrap">' + printMoveButtonsHtml() + '</td>';
    tbody.appendChild(tr);
    renumberPrintPlayers();
  }
  /* Lê os campos da conferência/correção do print (resultado, placar, colocação
     dos membros na ordem da tabela). Usado ao aprovar pendentes e ao corrigir
     partidas já aprovadas (manual ou automaticamente). */
  function collectPrintReviewForm(form, m) {
    var fd = new FormData(form);
    var map = String(fd.get('map') || '').trim() || null;
    var result = String(fd.get('result') || '');
    if (result !== 'win' && result !== 'loss') result = null;
    var scoreFanatic = parseInt(fd.get('scoreFanatic'), 10);
    var scoreEnemy = parseInt(fd.get('scoreEnemy'), 10);
    var players = [];
    var seen = {};
    var dupNick = null;
    var aliases = {};
    var rows = form.querySelectorAll('[data-print-player]');
    var origPlayers = (m.analysis && Array.isArray(m.analysis.players)) ? m.analysis.players : [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var sel = row.querySelector('select');
      var nick = sel ? sel.value : '';
      var readNick = row.dataset.readNick || '';
      if (nick) {
        if (seen[nick]) dupNick = nick;
        seen[nick] = true;
        if (readNick && readNick !== nick && isSafeLearnedAlias(readNick, nick)) aliases[readNick] = nick;
      }
      var origIdx = parseInt(row.dataset.origIndex, 10);
      var origBase = (isFinite(origIdx) && origIdx >= 0 && origPlayers[origIdx]) ? origPlayers[origIdx] : {};
      players.push(Object.assign({}, origBase, {
        readNick: readNick, matchedNick: nick || null, isFanatic: !!nick,
        crestNew: !!nick && !getMember(nick) && !isDirectoryOnlyPlayer(nick),
        order: i + 1
      }));
    }
    var fanaticCount = players.filter(function (p) { return p.matchedNick; }).length;
    return {
      fields: {
        map: map, result: result,
        scoreFanatic: isFinite(scoreFanatic) ? scoreFanatic : null,
        scoreEnemy: isFinite(scoreEnemy) ? scoreEnemy : null,
        teamSize: Math.max(1, Math.min(8, fanaticCount)),
        side: String(fd.get('side') || '') || null
      },
      players: players, fanaticCount: fanaticCount, dupNick: dupNick, aliases: aliases
    };
  }

  function validatePrintReviewForm(form, parsed) {
    var selAll = form.querySelectorAll('select[name^="nick-"]');
    for (var si = 0; si < selAll.length; si++) selAll[si].classList.remove('is-invalid');
    if (parsed.dupNick) {
      for (var di = 0; di < selAll.length; di++) { if (selAll[di].value === parsed.dupNick) { selAll[di].classList.add('is-invalid'); try { selAll[di].focus(); } catch (e) {} } }
      toast('Jogador repetido', 'O mesmo membro aparece duas vezes no placar: ' + parsed.dupNick + '. Corrija a linha destacada.', 'gold');
      return false;
    }
    if (!parsed.fanaticCount) {
      for (var fi = 0; fi < selAll.length; fi++) selAll[fi].classList.add('is-invalid');
      toast('Nenhum jogador FANATIC', 'Selecione pelo menos um membro da FANATIC para pontuar.', 'gold');
      return false;
    }
    if (parsed.fanaticCount > 8) {
      toast('Muitos jogadores', 'Uma partida pode pontuar no máximo 8 membros da FANATIC.', 'gold');
      return false;
    }
    return true;
  }

  function openPrintReviewModal(id, opts) {
    var m = findPrint(id);
    if (!m) return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold'); return; }
    var a = m.analysis || {};
    var f = a.fields || {};
    var pending = m.status === 'pending';
    var correcting = m.status === 'approved';
    var editable = pending || correcting;
    var memberOpts = function (sel) {
      var known = !sel || D.members.some(function (mm) { return mm.nick === sel; });
      var extra = !known ? '<option value="' + esc(sel) + '" selected>' + esc(sel) + ' (novo • brasão)</option>' : '';
      return '<option value="">Adversário / não FANATIC</option>' + D.members.map(function (mm) {
        return '<option value="' + esc(mm.nick) + '"' + (sel === mm.nick ? ' selected' : '') + '>' + esc(mm.nick) + '</option>';
      }).join('') + extra;
    };
    var allPlayers = Array.isArray(a.players) ? a.players : [];
    var rows = allPlayers.filter(function (p) { return p && (correcting ? (p.matchedNick || p.isFanatic) : p.isFanatic); }).map(function (p, i) {
      var origIdx = allPlayers.indexOf(p);
      return '<tr data-print-player data-orig-index="' + origIdx + '" data-read-nick="' + esc(p.readNick || '') + '">' +
        '<td class="print-pos">' + (i + 1) + 'º</td>' +
        '<td><select class="select" name="nick-' + i + '"' + (editable ? '' : ' disabled') + '>' + memberOpts(p.matchedNick) + '</select>' +
          '<div class="txt-xs muted" style="margin-top:3px">Lido: ' + esc(p.readNick || 'null') + (p.patente ? ' • ' + esc(p.patente) : '') +
            (p.readNick ? ' <button class="nick-copy" type="button" data-action="copy-nick" data-nick="' + esc(p.readNick) + '">copiar</button>' : '') + '</div></td>' +
        '<td style="white-space:nowrap">' + (editable ? printMoveButtonsHtml() : '') + '</td>' +
      '</tr>';
    }).join('');

    var issues = (a.issues || []).length
      ? '<div class="print-issues">' + a.issues.map(function (t) { return '<span>' + icon('alert') + ' ' + esc(t) + '</span>'; }).join('') + '</div>'
      : '';

    var currentAwardsHtml = '';
    if (correcting && Array.isArray(m.awards) && m.awards.length) {
      currentAwardsHtml = '<div class="notice" style="margin-top:10px">' + icon('info') + '<span><strong>Pontuação atual:</strong> ' + esc(printAwardsLogText(m)) + '</span></div>';
    }

    var foot;
    if (pending) {
      foot = '<button class="btn btn--secondary" type="button" data-action="close-modal">Cancelar</button>' +
        '<button class="btn btn--ghost" type="button" data-action="reject-print" data-id="' + esc(m.id) + '">' + icon('x-circle') + 'Recusar</button>' +
        '<button class="btn btn--primary" type="submit" form="adminPrintForm" title="Ctrl+Enter">' + icon('check-circle') + 'Aprovar partida</button>';
    } else if (correcting) {
      foot = '<button class="btn btn--secondary" type="button" data-action="close-modal">Cancelar</button>' +
        '<button class="btn btn--primary" type="submit" form="adminPrintForm" title="Ctrl+Enter">' + icon('check-circle') + 'Salvar correção</button>';
    } else {
      foot = '<button class="btn btn--secondary" type="button" data-action="close-modal">Fechar</button>';
    }

    var noticeHtml = correcting
      ? '<div class="notice notice--gold" style="margin-top:12px">' + icon('info') + '<span><strong>Correção de partida aprovada.</strong> Ao salvar, os pontos e estatísticas são recalculados: quem <strong>sair</strong> da lista perde os pontos desta partida e quem <strong>entrar</strong> (ou mudar de colocação) recebe conforme a ordem. Use ▲▼ para reordenar e escolha "Adversário / não FANATIC" para remover alguém. O saldo de FG nunca fica negativo.</span></div>'
      : '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Para aprovar, basta escolher <strong>Vitória ou Derrota</strong> e a <strong>colocação dos membros</strong> (ordem da lista). Os pontos seguem a tabela salva no envio e o FG fica para resgate no prazo. Não é preciso preencher K/D/A.</span></div>';

    openModal({
      title: correcting ? 'Corrigir partida aprovada' : 'Conferir print',
      eyebrow: 'Painel ADM • Partida ' + esc(String(m.id).toUpperCase()) + ' • ' + esc(pending ? 'Pendente' : (correcting ? 'Aprovada' : m.status)),
      icon: 'scan',
      size: 'xl',
      body:
        '<div class="print-review-layout">' +
        '<div class="print-review-layout__media"><div class="print-preview print-zoom"><img src="' + esc(m.preview || m.image || m.thumb || '') + '" alt="Print enviado pelo membro" data-zoom-src="' + esc(m.preview || m.image || m.thumb || '') + '"' + (m.hasThumb && !(m.preview || m.image || m.thumb) ? ' data-print-thumb="' + esc(m.id) + '"' : '') + '><span class="print-zoom__hint">' + icon('zoom-in') + ' Passe o mouse para ampliar</span>' +
          '<div class="print-preview__bar"><span>' + esc(m.fileName || 'print.png') + ' • ' + (m.imgW || '?') + '×' + (m.imgH || '?') + '</span><span>' + esc(m.statusNote || '') + '</span></div>' +
        '</div></div>' +
        '<div class="print-review-layout__form"><form id="adminPrintForm" data-admin-form="' + (correcting ? 'printcorrect' : 'printreview') + '" data-id="' + esc(m.id) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Mapa', '<input class="input" name="map" type="text" maxlength="40" value="' + esc(f.map || '') + '"' + (editable ? '' : ' disabled') + '>', { id: 'prMap' }) +
            adminField('Resultado FANATIC', '<select class="select" name="result"' + (editable ? '' : ' disabled') + '><option value="">Não identificado</option><option value="win"' + (f.result === 'win' ? ' selected' : '') + '>Vitória</option><option value="loss"' + (f.result === 'loss' ? ' selected' : '') + '>Derrota</option></select>') +
            adminField('Placar FANATIC', '<input class="input" name="scoreFanatic" type="number" min="0" step="1" value="' + (f.scoreFanatic != null ? f.scoreFanatic : '') + '"' + (editable ? '' : ' disabled') + '>') +
            adminField('Placar adversário', '<input class="input" name="scoreEnemy" type="number" min="0" step="1" value="' + (f.scoreEnemy != null ? f.scoreEnemy : '') + '"' + (editable ? '' : ' disabled') + '>') +
            adminField('Lado da FANATIC', '<select class="select" name="side"' + (editable ? '' : ' disabled') + '><option value="">Não identificado</option><option value="left"' + (f.side === 'left' ? ' selected' : '') + '>Esquerda</option><option value="right"' + (f.side === 'right' ? ' selected' : '') + '>Direita</option></select>') +
          '</div>' +
          issues +
          currentAwardsHtml +
          '<div class="adm-subhead">Colocação dos membros (a ordem define 1º, 2º, 3º... na regra de pontos)</div>' +
          '<div class="print-players"><div class="table-wrap"><table>' +
            '<thead><tr><th>#</th><th>Nick FANATIC</th><th></th></tr></thead>' +
            '<tbody id="printPlayersBody">' + rows + '</tbody>' +
          '</table></div>' +
          (editable ? '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="btn btn--ghost btn--sm" data-action="add-print-player">+ Adicionar jogador</button><span class="txt-xs muted">Use ▲▼ para mudar a colocação e o botão acima se faltar algum membro.</span></div>' : '') +
          '</div>' +
          noticeHtml +
        '</form></div></div>',
      foot: foot
    });
    hydratePrintThumbImgs();
  }

  function submitPrintReview(form) {
    var m = findPrint(form.dataset.id);
    if (!m || m.status !== 'pending') return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold'); return; }
    var parsed = collectPrintReviewForm(form, m);
    if (!validatePrintReviewForm(form, parsed)) return;
    Object.keys(parsed.aliases).forEach(function (readNick) {
      S.learning = S.learning || { nickAliases: {} };
      S.learning.nickAliases[readNick] = parsed.aliases[readNick];
    });
    m.analysis.fields = Object.assign({}, m.analysis.fields, parsed.fields);
    m.analysis.players = parsed.players;
    m.status = 'approved';
    m.statusNote = 'Aprovada pelo ADM';
    m.review = { by: isMaster() ? 'Master' : 'Auxiliar', at: Date.now() };
    applyPrintAwards(m);
    adminLog('Partida ' + String(m.id).toUpperCase() + ' enviada por ' + (m.owner || SELF_NICK) + ' aprovada pelo ADM. Pontos: ' + (printAwardsLogText(m) || 'sem jogadores') + (m.fgAmount > 0 ? ' • FG liberado: ' + fmt(m.fgAmount) : '') + '.', 'GOLD', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Partida aprovada!', parsed.fanaticCount + ' jogador(es) pontuaram' + (m.fgAmount > 0 ? ' • +' + fmt(m.fgAmount) + ' FG liberados' : '') + '.', 'gold');
  }

  /* Corrige uma partida JÁ APROVADA (manual ou automática): estorna pontos e
     estatísticas dos jogadores antigos e credita os novos conforme a ordem.
     Quem sair perde os pontos; quem entrar recebe. Saldos nunca ficam negativos. */
  function submitPrintCorrection(form) {
    var m = findPrint(form.dataset.id);
    if (!m || m.status !== 'approved') return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares corrigem partidas aprovadas.', 'gold'); return; }
    var parsed = collectPrintReviewForm(form, m);
    if (!validatePrintReviewForm(form, parsed)) return;
    if (!parsed.fields.result) {
      toast('Informe o resultado', 'Escolha Vitória ou Derrota antes de salvar a correção.', 'gold');
      return;
    }

    var oldFields = Object.assign({}, (m.analysis && m.analysis.fields) || {});
    var oldAwards = Array.isArray(m.awards) ? m.awards.slice() : [];
    var oldResult = oldFields.result === 'win' ? 'win' : (oldFields.result === 'loss' ? 'loss' : null);
    var newResult = parsed.fields.result === 'win' ? 'win' : 'loss';

    // Recalcula com a mesma regra do print (tabela/regras copiadas no envio).
    var newAwards = printAwardsFor({
      analysis: { fields: parsed.fields, players: parsed.players },
      pointsTable: m.pointsTable, fgRules: m.fgRules, owner: m.owner || SELF_NICK, boost: m.boost
    });
    if (!newAwards.length) {
      toast('Sem jogadores para pontuar', 'Mantenha pelo menos um jogador FANATIC na lista.', 'gold');
      return;
    }
    // Mantém o FG em dobro do dono quando a partida tinha o boost FANATIC GOLD.
    var ownerCanonForBoost = D.canonicalNick(m.owner || SELF_NICK);
    if (m.boost && m.boost.gold) {
      newAwards.forEach(function (w) {
        if (w && D.canonicalNick(w.nick) === ownerCanonForBoost) w.fg = round2((Number(w.fg) || 0) * 2);
      });
    }

    function aggregateAwards(list, resultMode) {
      var out = {};
      (list || []).forEach(function (w) {
        if (!w || !w.nick) return;
        var key = D.canonicalNick(w.nick);
        var o = out[key] || (out[key] = { points: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 });
        o.points += Number(w.pts) || 0;
        if (resultMode === 'win') o.wins += 1;
        else if (resultMode === 'loss') o.losses += 1;
        o.kills += Number(w.kills) || 0;
        o.deaths += Number(w.deaths) || 0;
        o.assists += Number(w.assists) || 0;
      });
      return out;
    }
    var oldAgg = aggregateAwards(oldAwards, oldResult);
    var newAgg = aggregateAwards(newAwards, newResult);
    var touched = {};
    Object.keys(oldAgg).forEach(function (k) { touched[k] = true; });
    Object.keys(newAgg).forEach(function (k) { touched[k] = true; });

    function overrideKeyForMember(nick) {
      var core = Object.keys(S.adminData.members || {});
      var canon = D.canonicalNick(nick), nk = nickKeyOf(nick);
      for (var i = 0; i < core.length; i++) {
        var k = core[i];
        // Casa só pelo mesmo nick (sem apelidos/aprendizado) para não gravar
        // estatísticas de um membro na chave de outro.
        if (k === nick || nickKeyOf(k) === nk) return k;
      }
      return canon;
    }

    var memberPatch = {};
    Object.keys(touched).forEach(function (key) {
      var cur = getMember(key);
      if (!cur) return;
      var oa = oldAgg[key] || { points: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 };
      var na = newAgg[key] || { points: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 };
      var ovKey = overrideKeyForMember(key);
      var prevOv = Object.assign({}, S.adminData.members[ovKey] || {});
      memberPatch[ovKey] = {
        nick: prevOv.nick || cur.nick || key,
        points: Math.max(0, Math.round((Number(cur.points) || 0) - oa.points + na.points)),
        wins: Math.max(0, (Number(cur.wins) || 0) - oa.wins + na.wins),
        losses: Math.max(0, (Number(cur.losses) || 0) - oa.losses + na.losses),
        kills: Math.max(0, (Number(cur.kills) || 0) - oa.kills + na.kills),
        deaths: Math.max(0, (Number(cur.deaths) || 0) - oa.deaths + na.deaths),
        assists: Math.max(0, (Number(cur.assists) || 0) - oa.assists + na.assists)
      };
    });

    // FG: só o saldo de quem está corrigindo (o operador) é ajustado neste
    // cliente, sempre limitado a zero — nunca fica negativo. Para os demais,
    // libera o crédito de quem saiu para poder receber de novo se voltar.
    var selfCanon = D.canonicalNick(D.user.nick || SELF_NICK);
    var oldSelfFg = 0;
    oldAwards.forEach(function (w) { if (w && D.canonicalNick(w.nick) === selfCanon) oldSelfFg = round2(oldSelfFg + (Number(w.fg) || 0)); });
    var selfWasCredited = false;
    if (m.credited && typeof m.credited === 'object') {
      Object.keys(m.credited).forEach(function (k) { if (m.credited[k] && D.canonicalNick(k) === selfCanon) selfWasCredited = true; });
    }
    var creditedClear = {};
    oldAwards.forEach(function (w) {
      if (!w || !w.nick) return;
      var k = D.canonicalNick(w.nick);
      var still = newAwards.some(function (n) { return n && D.canonicalNick(n.nick) === k; });
      if (!still) creditedClear[k] = true;
    });
    if (selfWasCredited) creditedClear[selfCanon] = true;

    var totalFg = round2(newAwards.reduce(function (s, w) { return s + (Number(w.fg) || 0); }, 0));
    var payload = {
      action: 'correct-print',
      id: String(m.id),
      analysis: { fields: parsed.fields, players: parsed.players },
      awards: newAwards.map(function (w) {
        return {
          nick: w.nick, pos: w.pos, pts: w.pts, ptsBase: w.ptsBase, doubled: !!w.doubled,
          fg: w.fg, tagged: w.tagged !== false, crestNew: !!w.crestNew,
          kills: w.kills || 0, deaths: w.deaths || 0, assists: w.assists || 0, spinBonus: !!w.spinBonus
        };
      }),
      fgAmount: totalFg,
      memberRows: memberPatch,
      creditedClear: Object.keys(creditedClear)
    };
    var beforeText = printAwardsLogText(m) || 'sem jogadores';

    function commitCorrection(j) {
      Object.keys(parsed.aliases).forEach(function (readNick) {
        S.learning = S.learning || { nickAliases: {} };
        S.learning.nickAliases[readNick] = parsed.aliases[readNick];
      });
      m.analysis = m.analysis || {};
      m.analysis.fields = Object.assign({}, m.analysis.fields || {}, parsed.fields);
      m.analysis.players = parsed.players;
      Object.keys(memberPatch).forEach(function (ovKey) {
        var prev = S.adminData.members[ovKey] || {};
        S.adminData.members[ovKey] = Object.assign({}, prev, memberPatch[ovKey]);
      });
      m.awards = newAwards;
      m.awarded = true;
      m.fgAmount = totalFg;
      m.fgWindowMin = m.fgWindowMin || toInt(D.matchFg && D.matchFg.windowMin, 60, 1);
      m.fgClaimed = false;
      m.fgCredited = false;
      m.fgClaimedAt = null;
      m.correctedAt = Date.now();
      m.correctedBy = isMaster() ? 'Master' : 'Auxiliar';
      m.review = { by: m.correctedBy, at: m.correctedAt };
      m.status = 'approved';
      m.statusNote = 'Corrigida pelo ' + (isMaster() ? 'ADM' : 'Auxiliar');
      m.credited = (m.credited && typeof m.credited === 'object') ? m.credited : {};
      Object.keys(m.credited).forEach(function (k) {
        if (creditedClear[D.canonicalNick(k)] || creditedClear[k]) delete m.credited[k];
      });
      if (j && j.updatedAt) sharedVersion = j.updatedAt;
      if (selfWasCredited && oldSelfFg > 0) {
        var debit = Math.min(Number(S.fg) || 0, oldSelfFg);
        S.fg = Math.max(0, round2((Number(S.fg) || 0) - debit));
        if (debit > 0) addLedger('sistema', 'Estorno do FG da correção de partida', -debit, 'fg');
      }
      adminLog('Partida ' + String(m.id).toUpperCase() + ' corrigida pelo ADM. Pontuação: ' + beforeText + ' → ' + (printAwardsLogText(m) || 'sem jogadores') + '.', 'GOLD', 'gold');
      // Credita o novo FG do próprio operador (se houver) sem nunca deixar saldo negativo.
      try { autoCreditOwnPrints(); } catch (eCredit) {}
      save();
      closeModal();
      applyAdminData();
      refresh();
      toast('Partida corrigida!', 'Pontos atualizados: ' + (printAwardsLogText(m) || 'sem jogadores') + '.', 'gold');
    }

    if (!apiEnabled()) { commitCorrection({}); return; }
    fetch('/api/site', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.ok) throw new Error((j && j.error) || 'Não foi possível corrigir a partida');
        return j;
      });
    }).then(commitCorrection).catch(function (err) {
      toast('Não foi possível corrigir', (err && err.message) || 'Tente novamente.', 'gold');
    });
  }

  function askRejectPrint(id) {
    var m = findPrint(id);
    if (!m) return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold'); return; }
    openModal({
      title: 'Recusar print',
      eyebrow: 'Painel ADM • ' + esc(String(m.id).toUpperCase()),
      icon: 'x-circle',
      body:
        '<form id="adminRejectPrintForm" data-admin-form="rejectprint" data-id="' + esc(m.id) + '" novalidate>' +
          adminField('Motivo da recusa', '<textarea class="textarea" name="reason" maxlength="160" placeholder="Ex.: placar ilegível, jogador fora do cadastro, imagem de outra partida..." required></textarea>', { full: true }) +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>' + (m.status === 'approved'
            ? 'Esta partida já estava aprovada: ao recusar, os pontos/estatísticas creditados por ela serão estornados. A imagem é preservada no histórico.'
            : 'A imagem é preservada e o membro pode enviar um novo print. Nenhum ponto ou FG é creditado.') + '</span></div>' +
          adminFormFoot('Recusar partida', 'x-circle') +
        '</form>'
    });
  }

  function submitRejectPrint(form) {
    var m = findPrint(form.dataset.id);
    if (!m) return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold'); return; }
    var reason = String(new FormData(form).get('reason') || '').trim().slice(0, 160);
    // Partida já aprovada: ao recusar, estorna pontos/estatísticas e o FG do operador.
    var wasApproved = m.status === 'approved';
    if (wasApproved) { try { revertPrintAwards(m); } catch (eRev) {} }
    m.status = 'rejected';
    m.rejectNote = reason || 'Recusada pelo ADM';
    m.statusNote = wasApproved ? 'Aprovação desfeita e recusada pelo ADM' : 'Recusada pelo ADM';
    m.reviewedAt = Date.now();
    m.review = { by: isMaster() ? 'Master' : 'Auxiliar', at: Date.now() };
    adminLog('Partida ' + String(m.id).toUpperCase() + ' enviada por ' + (m.owner || SELF_NICK) + (wasApproved ? ' teve a aprovação desfeita e foi recusada pelo ADM: ' : ' recusada pelo ADM: ') + (m.rejectNote || 'não aceita') + '.', 'WARN', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Print recusado', m.rejectNote, 'muted');
  }

  function revokePrint(id) {
    var m = findPrint(id);
    if (!m || m.status !== 'approved') return;
    confirmModal({
      title: 'Desfazer aprovação?',
      eyebrow: 'Painel ADM • ' + String(m.id).toUpperCase(),
      icon: 'rotate-ccw',
      tone: 'gold',
      confirmLabel: 'Desfazer aprovação',
      body: '<p>Os pontos, vitórias/derrotas e estatísticas creditados por esta partida serão removidos de todos os jogadores.</p>' +
        (m.fgAmount > 0 ? '<p>O FG creditado (<strong>' + fmt(printSelfFgShare(m)) + ' FG</strong> da sua parte) será estornado do seu saldo.</p>' : '') +
        '<p class="txt-sm muted">O print continua no histórico como recusado, servindo de referência.</p>',
      onConfirm: function () {
        var win = m.analysis && m.analysis.fields && m.analysis.fields.result === 'win';
        (m.awards || []).forEach(function (w) {
          var cur = getMember(w.nick);
          if (!cur) return;
          var ov = Object.assign({}, S.adminData.members[w.nick] || {});
          ov.points = Math.max(0, Math.round((Number(cur.points) || 0) - w.pts));
          if (win) ov.wins = Math.max(0, (Number(cur.wins) || 0) - 1);
          else ov.losses = Math.max(0, (Number(cur.losses) || 0) - 1);
          ov.kills = Math.max(0, (Number(cur.kills) || 0) - w.kills);
          ov.deaths = Math.max(0, (Number(cur.deaths) || 0) - w.deaths);
          ov.assists = Math.max(0, (Number(cur.assists) || 0) - w.assists);
          S.adminData.members[w.nick] = ov;
        });
        var selfCanonRv = D.canonicalNick(SELF_NICK);
        var mineFg = 0;
        (m.awards || []).forEach(function (w) { if (w && D.canonicalNick(w.nick) === selfCanonRv) mineFg += (Number(w.fg) || 0); });
        if (printCreditedFor(m, SELF_NICK) && mineFg > 0) {
          S.fg = Math.max(0, round2(S.fg - mineFg));
          addLedger('sistema', 'Estorno do FG da partida desfeita', -mineFg, 'fg');
        }
        m.credited = {};
        m.awards = [];
        m.awarded = false;
        m.fgAmount = 0;
        m.fgClaimed = false;
        m.fgCredited = false;
        m.status = 'rejected';
        m.rejectNote = 'Aprovação desfeita pelo ADM';
        m.statusNote = 'Aprovação desfeita';
        m.reviewedAt = Date.now();
        m.review = { by: isMaster() ? 'Master' : 'Auxiliar', at: m.reviewedAt };
        adminLog('Partida ' + String(m.id).toUpperCase() + ' enviada por ' + (m.owner || SELF_NICK) + ': aprovação desfeita pelo ADM (pontos e FG estornados).', 'WARN', 'gold');
        save();
        applyAdminData();
        refresh();
        toast('Aprovação desfeita', 'Pontos, estatísticas e FG da partida foram removidos.', 'muted');
      }
    });
  }

  /* Aprovação rápida pela lista do ADM (usa os nicks já reconhecidos). */
  function approvePrintQuick(id) {
    var m = findPrint(id);
    if (!m || m.status !== 'pending') return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold'); return; }
    var matched = ((m.analysis && m.analysis.players) || []).filter(function (p) { return p.matchedNick; }).length;
    if (!matched) {
      openPrintReviewModal(id);
      toast('Corrija os nicks primeiro', 'Nenhum jogador FANATIC foi reconhecido. Abra a conferência e selecione os membros.', 'gold');
      return;
    }
    m.status = 'approved';
    m.statusNote = 'Aprovada pelo ADM';
    m.review = { by: isMaster() ? 'Master' : 'Auxiliar', at: Date.now() };
    applyPrintAwards(m);
    adminLog('Partida ' + String(m.id).toUpperCase() + ' enviada por ' + (m.owner || SELF_NICK) + ' aprovada pelo ADM. Pontos: ' + (printAwardsLogText(m) || 'sem jogadores') + (m.fgAmount > 0 ? ' • FG liberado: ' + fmt(m.fgAmount) : '') + '.', 'GOLD', 'gold');
    save();
    applyAdminData();
    refresh();
    toast('Partida aprovada!', matched + ' jogador(es) pontuaram' + (m.fgAmount > 0 ? ' • +' + fmt(m.fgAmount) + ' FG liberados' : '') + '.', 'gold');
  }

  /* Reanálise no servidor de print pendente (leitura interrompida/sem jogadores):
     relê a imagem salva, grava a nova análise e abre a conferência. */
  function reanalyzePrint(id) {
    var m = findPrint(id);
    if (!m || m.status !== 'pending') return;
    if (!isMaster() && !canAccessAux()) { toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold'); return; }
    if (!apiEnabled() || !window.FANATIC_API || !window.FANATIC_API.analyzePrint) {
      toast('Reanálise indisponível', 'A leitura no servidor exige o site publicado com a API ligada.', 'gold');
      return;
    }
    toast('Reanalisando print...', 'Lendo o placar no servidor.', 'muted');
    function got(image) {
      if (!image) {
        toast('Sem imagem salva', 'Este print não tem imagem no servidor. Peça para o membro reenviar.', 'gold');
        return;
      }
      window.FANATIC_API.analyzePrint(image, clanMemberNicks(), id, (S.learning && S.learning.nickAliases) || {}).then(function (r) {
        if (r && r.duplicate) {
          toast('Imagem duplicada', 'Esta imagem já foi analisada/enviada antes. Confira a duplicidade antes de aprovar.', 'gold');
          return;
        }
        if (!r || !r.fields) throw new Error('Resposta vazia da leitura');
        var cur = findPrint(id);
        if (!cur || cur.status !== 'pending') return;
        var analysis = buildServerAnalysis(r.fields);
        cur.analysis = analysis;
        if (r.sig) cur.serverSig = r.sig;
        if (r.ai) cur.aiVerdict = Object.assign({ at: Date.now() }, r.ai);
        var aiReasons = (r.ai && Array.isArray(r.ai.reasons) && r.ai.reasons.length) ? (' • IA FANATIC: ' + r.ai.reasons[0]) : '';
        cur.statusNote = 'Reanálise concluída • confira antes de aprovar' + aiReasons;
        cur.stage = 'Em conferência';
        save();
        applyAdminData();
        refresh();
        toast('Reanálise concluída', (analysis.players || []).length + ' jogador(es) FANATIC reconhecido(s). Confira a imagem antes de aprovar.', 'neon');
        openPrintReviewModal(id);
      }).catch(function (err) {
        toast('Falha na reanálise', (err && err.message) || 'Tente conferir manualmente.', 'gold');
      });
    }
    var direct = m.thumb || m.preview || m.image || '';
    if (direct) { got(direct); return; }
    fetch('/api/site?printImage=' + encodeURIComponent(id), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { got(j && j.image ? j.image : ''); })
      .catch(function () { got(''); });
  }

  function resetLearning() {
    confirmModal({
      title: 'Limpar apelidos aprendidos?',
      eyebrow: 'Base de aprendizado',
      icon: 'cpu',
      confirmLabel: 'Limpar apelidos',
      body: '<p>Os apelidos de nick corrigidos pelo ADM serão esquecidos. As partidas verificadas continuam intactas.</p>',
      onConfirm: function () {
        S.learning = { nickAliases: {} };
        save();
        applyAdminData();
        refresh();
        toast('Aprendizado limpo', 'Os apelidos de nick foram removidos da base.', 'muted');
      }
    });
  }

  /* ==========================================================================
     AÇÕES — LOJA
     ========================================================================== */
  /* ---------- Mascotes: compra permanente, equipar/desequipar ----------
     O pet equipado fica em S.equippedPet (conta) e é publicado para todos em
     S.mascots (nick normalizado -> petId). Só o próprio membro altera a sua
     entrada; o servidor preserva a dos demais. */
  /* Produto de mascote pelo petId (Loja atual ou catálogo base). Não depende de
     o item seguir ativo na Loja: quem já ganhou/comprou mantém o mascote. */
  function mascotProductByPetId(petId) {
    var id = cleanPetId(petId);
    if (!id) return null;
    var all = (D.products || []).concat(BASE.products || []);
    for (var i = 0; i < all.length; i++) {
      var p = all[i];
      if (p && p.petId === id && p.consumable === false) return p;
    }
    return null;
  }
  function ownedPetProductByPetId(petId) {
    var id = cleanPetId(petId);
    if (!id) return null;
    var all = (D.products || []).concat(BASE.products || []);
    for (var i = 0; i < all.length; i++) {
      var p = all[i];
      if (p && p.petId === id && p.consumable === false && (S.ownedItems || []).indexOf(p.id) !== -1) return p;
    }
    return null;
  }
  function ownMascotPet() {
    if (!isLoggedIn()) return '';
    var p = ownedPetProductByPetId(S.equippedPet);
    return p ? p.petId : '';
  }
  function syncOwnMascot(allowClear) {
    if (D.petsEnabled === false) return false;
    if (!isLoggedIn()) return false;
    S.mascots = cleanMascotsLocal(S.mascots);
    var k = accountKey(SELF_NICK);
    if (!k) return false;
    var before = S.mascots[k] || '';
    var pet = ownMascotPet();
    if (pet) S.mascots[k] = pet;
    else if (allowClear && before) S.mascots[k] = '';
    return (S.mascots[k] || '') !== before;
  }
  function syncAccountMascot() {
    S.equippedPet = cleanPetId(S.equippedPet);
    S.ownedItems = cleanOwnedItems(S.ownedItems);
    S.mascots = cleanMascotsLocal(S.mascots);
    return syncOwnMascot(true);
  }

  /* ---------- Prêmios do ADM entregues à conta do membro ----------
     O ADM grava os prêmios em S.adminData.members[nick].prizeQueue (estado
     compartilhado). O cliente do próprio membro reconcilia a fila ao carregar
     e no polling, aplicando FG/giros/mascotes e registrando em Meus prêmios.
     Uma lista na conta (claimedAdminPrizes) evita aplicar o mesmo prêmio 2x. */
  function adminMemberOv(nick) {
    if (!S.adminData || !S.adminData.members) return null;
    // 1) match exato
    if (Object.prototype.hasOwnProperty.call(S.adminData.members, nick)) return S.adminData.members[nick];
    // 2) match por nickKey
    var nk = nickKeyOf(nick), hitKey = null;
    Object.keys(S.adminData.members).forEach(function (k) {
      if (!hitKey && nickKeyOf(k) === nk) hitKey = k;
    });
    if (hitKey) return S.adminData.members[hitKey];
    // 3) match por canonicalNick (deeppfntc → DéeppFNTC, HiggsFANATIC → HiggSFANATIC, etc.)
    var canonNick = D.canonicalNick(nick);
    Object.keys(S.adminData.members).forEach(function (k) {
      if (!hitKey && D.canonicalNick(k) === canonNick) hitKey = k;
    });
    return hitKey ? S.adminData.members[hitKey] : null;
  }

  var adminPrizeSeq = 0;
  function makePrizeId() {
    adminPrizeSeq = (adminPrizeSeq + 1) % 1296;
    return 'gp' + Date.now().toString(36) + adminPrizeSeq.toString(36) + Math.floor(Math.random() * 900 + 100);
  }

  function adminPrizeProductId(g) {
    if (g && g.productId) return g.productId;
    var p = g && g.petId ? mascotProductByPetId(g.petId) : null;
    return p ? p.id : '';
  }

  function applyPrizeGrantToSelf(g) {
    var type = String(g.type || 'other');
    var qty = type === 'fg' ? round2(Number(g.qty) || 0) : Math.max(0, Math.round(Number(g.qty) || 0));
    var baseLabel = String(g.label || '').trim();
    var source = String(g.source || 'Premiação do ADM');
    var note = String(g.note || '').trim();
    var delivered = false;
    var prizeType = type;
    if (type === 'fg') {
      if (qty > 0) {
        S.fg = round2(S.fg + qty);
        addLedger('admin', baseLabel || ('Crédito ADM: +' + fmt(qty) + ' FG'), qty, 'fg');
      }
      prizeType = 'fg';
      delivered = true;
    } else if (type === 'spins') {
      if (qty > 0) {
        S.bonusSpins = Math.round(Number(S.bonusSpins) || 0) + qty;
        addLedger('admin', baseLabel || ('Crédito ADM: +' + qty + ' giro(s) bônus'), 0, 'fg');
      }
      prizeType = 'spins';
      delivered = true;
    } else if (type === 'mascot') {
      var petsOffGrant = D.petsEnabled === false;
      var pid = petsOffGrant ? '' : adminPrizeProductId(g);
      if (pid) {
        S.ownedItems = cleanOwnedItems(S.ownedItems);
        if (S.ownedItems.indexOf(pid) === -1) S.ownedItems.push(pid);
        var prod = (D.products || []).filter(function (x) { return x.id === pid; })[0];
        if (!baseLabel && prod) baseLabel = prod.name;
        var petId = cleanPetId(g.petId || (prod && prod.petId) || '');
        if (petId) {
          S.equippedPet = petId;
          syncOwnMascot(false);
        }
      }
      prizeType = 'mascot';
      delivered = !petsOffGrant;
    } else if (type === 'reet') {
      prizeType = 'reet';
      delivered = false;
    } else if (type === 'cash') {
      prizeType = 'cash';
      delivered = false;
    } else {
      prizeType = 'other';
      delivered = false;
    }
    if (!baseLabel) {
      if (type === 'fg') baseLabel = '+' + fmt(qty) + ' FG';
      else if (type === 'spins') baseLabel = '+' + qty + ' giro' + (qty === 1 ? '' : 's') + ' bônus na Roleta';
      else if (type === 'reet') baseLabel = 'REETFPS';
      else if (type === 'cash') baseLabel = 'PB Cash';
      else if (type === 'mascot') baseLabel = g.petId ? ((D.pets && D.pets[g.petId] && D.pets[g.petId].name) || 'Mascote 3D') : 'Mascote 3D';
      else baseLabel = 'Prêmio';
    }
    S.myPrizes = Array.isArray(S.myPrizes) ? S.myPrizes : [];
    S.myPrizes.unshift({
      id: 'adm-' + String(g.id || makePrizeId()),
      type: prizeType,
      label: baseLabel + (note ? ' • ' + note : ''),
      qty: qty || 1,
      at: Number(g.at) || Date.now(),
      source: source,
      delivered: delivered
    });
    if (S.myPrizes.length > 40) S.myPrizes.length = 40;
  }

  function reconcileAdminPrizes() {
    if (!isLoggedIn() || !S.adminData || !S.adminData.members) return { changed: false, sharedChanged: false, applied: [] };
    var ov = adminMemberOv(SELF_NICK);
    var queue = ov && Array.isArray(ov.prizeQueue) ? ov.prizeQueue : [];
    if (!queue.length) return { changed: false, sharedChanged: false, applied: [] };
    S.claimedAdminPrizes = Array.isArray(S.claimedAdminPrizes) ? S.claimedAdminPrizes.slice() : [];
    var claimed = {};
    S.claimedAdminPrizes.forEach(function (id) { claimed[String(id)] = true; });
    var changed = false, sharedChanged = false, applied = [];
    queue.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      var gid = g.id ? String(g.id) : '';
      if (!gid || claimed[gid]) return;
      try {
        applyPrizeGrantToSelf(g);
        claimed[gid] = true;
        S.claimedAdminPrizes.push(gid);
        changed = true;
        applied.push(g);
        if (g.type === 'mascot') sharedChanged = true;
      } catch (ePrize) { /* ignora prêmio inválido */ }
    });
    if (S.claimedAdminPrizes.length > 200) S.claimedAdminPrizes = S.claimedAdminPrizes.slice(-200);
    return { changed: changed, sharedChanged: sharedChanged, applied: applied };
  }

  function notifyReconciledPrizes(result) {
    if (!result || !result.changed || !result.applied || !result.applied.length) return;
    var labels = result.applied.map(function (g) {
      return String(g.label || g.type || 'prêmio');
    }).slice(0, 3);
    try {
      toast('Prêmio recebido do ADM!', labels.join(' • ') + (result.applied.length > 3 ? ' +' + (result.applied.length - 3) + ' outro(s)' : '') + '. Confira em Meus prêmios.', 'gold');
    } catch (eToast) { /* opcional */ }
  }
  function toggleEquipPet(productId) {
    if (!requireLogin('equipar o mascote')) return;
    if (D.petsEnabled === false) { toast('Mascotes 3D desativados', 'Os mascotes 3D foram desativados no site e na Loja.', 'muted'); return; }
    var p = (D.products || []).filter(function (x) { return x.id === productId; })[0];
    if (!p || !p.petId || p.consumable !== false) return;
    if ((S.ownedItems || []).indexOf(p.id) === -1) {
      toast('Mascote não adquirido', 'Compre o mascote na Loja para poder equipá-lo.', 'gold');
      return;
    }
    if (S.equippedPet === p.petId) {
      S.equippedPet = '';
      syncOwnMascot(true);
      save();
      applyAdminData();
      refresh();
      toast('Mascote desequipado', p.name + ' não aparece mais no seu nick até ser equipado de novo.', 'muted');
      return;
    }
    S.equippedPet = p.petId;
    syncOwnMascot(false);
    save();
    applyAdminData();
    refresh();
    toast('Mascote equipado!', p.name + ' agora aparece ao lado do seu nick no ranking e no pódio.', 'gold');
  }

  function buyProduct(id) {
    if (!requireLogin('comprar na Loja')) return;
    var p = D.products.filter(function (x) { return x.id === id; })[0];
    if (!p || p.active === false) return;
    if (p.petId && D.petsEnabled === false) { toast('Mascote 3D desativado', 'Os mascotes 3D foram desativados no site e na Loja.', 'gold'); return; }
    var owned = !p.consumable && S.ownedItems.indexOf(p.id) !== -1;
    if (owned) return;
    if (p.effect === 'points-double' && H.pointsActive(S)) {
      toast('Pontos em Dobro já está ativo', 'Aproveite o multiplicador 2x de pontos enquanto o tempo não expira.', 'muted');
      return;
    }
    if (p.effect === 'fg-double' && H.goldActive(S)) {
      toast('FG em Dobro já está ativo', 'Aproveite o multiplicador 2x de FG enquanto o tempo não expira.', 'muted');
      return;
    }
    var promo = U.productPromo(p, S);
    var payPrice = promo.price;
    var balance = round2(S.fg);
    if (balance < payPrice) {
      toast('Saldo insuficiente em FG', 'Você precisa de ' + fmt(round2(payPrice - balance)) + ' FG a mais para comprar "' + p.name + '".', 'gold');
      return;
    }
    var after = round2(balance - payPrice);
    var afterHtml = U.fgValue(after);
    var curHtml = U.fgValue(balance);
    var manual = p.category === 'reetfps' || p.category === 'pbcash';
    var isCash = p.category === 'pbcash';
    var effectDesc = p.effect === 'spin'
      ? 'Ganha +1 giro bônus na Roleta na hora, usado antes do saldo em FG.'
      : p.effect === 'fg-double'
        ? 'Ativa o multiplicador de FG em dobro por 24 horas. Pode ser comprado novamente quando expirar.'
        : p.effect === 'points-double'
          ? 'Ativa o multiplicador de pontos da temporada em dobro por 24 horas. Pode ser comprado novamente quando expirar.'
          : '';
    var permDesc = p.petId
      ? 'Mascote 3D permanente: fica vinculado à sua conta, já sai equipado e aparece no ranking. Você pode equipar ou desequipar em "Meus itens".'
      : p.consumable === false
        ? 'Item permanente: ficará disponível em "Meus itens".'
        : '';
    var effectNote;
    if (manual) {
      effectNote = isCash
        ? 'Entrega manual pelo ADM: informe sua chave PIX. O PIX do prêmio será enviado pelo Painel ADM e aparecerá em "Meus prêmios".'
        : 'Entrega manual pelo ADM: a KEY REETFPS será enviada pelo Painel ADM e aparecerá em "Meus prêmios".';
    } else if (effectDesc && permDesc) {
      effectNote = permDesc + ' Bônus incluso: ' + effectDesc;
    } else if (effectDesc) {
      effectNote = effectDesc;
    } else if (permDesc) {
      effectNote = permDesc;
    } else {
      effectNote = 'Item consumível: a entrega é imediata e pode ser comprado novamente quando quiser.';
    }

    if (manual) {
      openModal({
        tone: p.media === 'gold' ? 'gold' : 'neon',
        icon: 'cart',
        eyebrow: 'Loja FANATIC',
        title: isCash ? 'Comprar PB Cash' : 'Comprar REETFPS',
        body:
          '<form id="storeBuyForm" data-admin-form="storebuy" data-id="' + esc(p.id) + '" novalidate>' +
            '<div class="row" style="margin-bottom:12px;gap:12px">' +
              '<span class="shortcut__icon' + (p.media === 'gold' ? ' shortcut__icon--gold' : '') + '">' + icon(p.icon) + '</span>' +
              '<div><div class="fw-700" style="font-size:14px">' + esc(p.name) + '</div><div class="txt-sm muted">' + esc(p.catLabel) + '</div></div>' +
            '</div>' +
            '<div class="kv-list">' +
              '<div class="kv-row"><span>Preço' + (promo.running ? ' promocional' : '') + '</span><span class="gold">' + fmt(payPrice) + ' FG' + (promo.running && promo.showOld ? ' <s class="promo-old">' + fmt(promo.oldPrice) + ' FG</s>' : '') + '</span></div>' +
              (promo.running ? '<div class="kv-row kv-row--promo"><span>' + icon('flame') + ' Promoção</span><span>' + (promo.mode === 'time' ? 'Termina em ' + U.promoLeftText(promo.msLeft) : 'Restam ' + promo.left + ' de ' + promo.limit + ' unidades') + '</span></div>' : '') +
              '<div class="kv-row"><span>Saldo atual</span><span>' + curHtml + '</span></div>' +
              '<div class="kv-row kv-row--total"><span>Saldo após a compra</span><span>' + afterHtml + '</span></div>' +
            '</div>' +
            (isCash
              ? adminField('Chave PIX para recebimento', '<input class="input" name="pixKey" type="text" maxlength="160" required autocomplete="off" placeholder="CPF, celular, e-mail ou chave aleatória">', { full: true })
              : '') +
            '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>' + effectNote + '</span></div>' +
            adminFormFoot(isCash ? 'Comprar PB Cash' : 'Comprar REETFPS', 'cart') +
          '</form>'
      });
      return;
    }

    confirmModal({
      tone: p.media === 'gold' ? 'gold' : 'neon',
      icon: 'cart',
      eyebrow: 'Loja FANATIC',
      title: 'Confirmar compra',
      confirmLabel: 'Confirmar compra',
      body:
        '<div class="row" style="margin-bottom:12px;gap:12px">' +
          '<span class="shortcut__icon' + (p.media === 'gold' ? ' shortcut__icon--gold' : '') + '">' + icon(p.icon) + '</span>' +
          '<div><div class="fw-700" style="font-size:14px">' + esc(p.name) + '</div><div class="txt-sm muted">' + esc(p.catLabel) + '</div></div>' +
        '</div>' +
        '<div class="kv-list">' +
          '<div class="kv-row"><span>Preço' + (promo.running ? ' promocional' : '') + '</span><span class="gold">' + fmt(payPrice) + ' FG' + (promo.running && promo.showOld ? ' <s class="promo-old">' + fmt(promo.oldPrice) + ' FG</s>' : '') + '</span></div>' +
          (promo.running ? '<div class="kv-row kv-row--promo"><span>' + icon('flame') + ' Promoção</span><span>' + (promo.mode === 'time' ? 'Termina em ' + U.promoLeftText(promo.msLeft) : 'Restam ' + promo.left + ' de ' + promo.limit + ' unidades') + '</span></div>' : '') +
          '<div class="kv-row"><span>Saldo atual</span><span>' + curHtml + '</span></div>' +
          '<div class="kv-row kv-row--total"><span>Saldo após a compra</span><span>' + afterHtml + '</span></div>' +
        '</div>' +
        '<p class="txt-sm muted" style="margin-top:10px">' + effectNote + '</p>',
      onConfirm: function () {
        S.fg = round2(S.fg - payPrice);
        addLedger('loja', 'Compra: ' + p.name, -payPrice, 'fg');
        var extraParts = [];
        var deliveredParts = [];
        if (p.effect === 'spin') {
          S.bonusSpins = Math.round(Number(S.bonusSpins) || 0) + 1;
          extraParts.push('Você recebeu 1 giro bônus na Roleta.');
          deliveredParts.push('+1 giro na Roleta');
        } else if (p.effect === 'fg-double') {
          S.goldDoubleUntil = Date.now() + 24 * HOUR;
          extraParts.push('Multiplicador de FG em dobro ativo por 24 horas.');
          deliveredParts.push('FG em Dobro ativado');
        } else if (p.effect === 'points-double') {
          S.pointsDoubleUntil = Date.now() + 24 * HOUR;
          extraParts.push('Seus pontos em partidas serão dobrados pelas próximas 24 horas.');
          deliveredParts.push('Pontos em Dobro ativado');
        }
        // Efeito e item permanente são aditivos: um mascote com efeito entrega o
        // mascote (equipado) e também aplica o benefício configurado.
        var isPermanent = !!(p.petId || p.consumable === false);
        if (isPermanent) {
          if (S.ownedItems.indexOf(p.id) === -1) S.ownedItems.push(p.id);
          if (p.petId) {
            S.equippedPet = p.petId;
            syncOwnMascot(false);
            extraParts.push('Mascote equipado: ele já aparece ao lado do seu nick no ranking.');
            deliveredParts.push('Mascote equipado');
          } else {
            extraParts.push('Item permanente adicionado à sua conta e disponível em "Meus itens".');
            deliveredParts.push('Item permanente entregue');
          }
        } else if (!p.effect) {
          extraParts.push('Entrega imediata: o item já está na sua conta.');
          deliveredParts.push('Entregue na hora');
        }
        var extra = extraParts.length ? ' ' + extraParts.join(' ') : '';
        var delivered = deliveredParts.join(' + ');
        S.storeSales += 1;
        if (promo.running) {
          S.promoSold = (S.promoSold && typeof S.promoSold === 'object' && !Array.isArray(S.promoSold)) ? S.promoSold : {};
          S.promoSold[promo.key] = Math.max(0, Math.round(Number(S.promoSold[promo.key]) || 0)) + 1;
        }
        addLedger('loja', 'Entrega automática: ' + p.name + (delivered ? ' (' + delivered + ')' : ''), 0, 'fg');
        adminLog(SELF_NICK + ' comprou ' + p.name + ' por ' + fmt(payPrice) + ' FG' + (promo.running ? ' (promoção)' : '') + ' (entrega imediata).', 'GOLD', 'gold');
        save();
        closeModal();
        if (p.petId) applyAdminData();
        refresh();
        toast('Compra realizada!', p.name + ' •' + extra, 'gold');
      }
    });
  }

  /* Compra manual (REETFPS/PB Cash): cria pedido pendente para o ADM enviar KEY/PIX. */
  function submitStoreBuy(form) {
    if (!requireLogin('comprar na Loja')) return;
    var p = D.products.filter(function (x) { return x.id === form.dataset.id; })[0];
    if (!p || p.active === false) return;
    if (p.category !== 'reetfps' && p.category !== 'pbcash') return;
    var fd = new FormData(form);
    var pixKey = String(fd.get('pixKey') || '').trim().slice(0, 160);
    if (p.category === 'pbcash' && !pixKey) {
      toast('Informe a chave PIX', 'Digite a chave PIX que receberá o prêmio em PB Cash.', 'gold');
      return;
    }
    var promo = U.productPromo(p, S);
    var payPrice = promo.price;
    var balance = round2(S.fg);
    if (balance < payPrice) {
      toast('Saldo insuficiente em FG', 'Você precisa de ' + fmt(round2(payPrice - balance)) + ' FG a mais para comprar "' + p.name + '".', 'gold');
      return;
    }
    var now = Date.now();
    var isCash = p.category === 'pbcash';
    S.fg = round2(S.fg - payPrice);
    addLedger('loja', 'Compra: ' + p.name, -payPrice, 'fg');
    var order = {
      id: 'so' + now.toString(36) + Math.floor(Math.random() * 900 + 100),
      at: now,
      buyer: SELF_NICK,
      productId: p.id,
      name: p.name,
      category: p.category,
      catLabel: p.catLabel || (isCash ? 'PB Cash' : 'REETFPS'),
      price: payPrice,
      currency: 'fg',
      status: 'pending',
      pixKey: isCash ? pixKey : '',
      prize: '',
      deliveredAt: null,
      deliveredBy: null
    };
    S.storeOrders = Array.isArray(S.storeOrders) ? S.storeOrders : [];
    S.storeOrders.unshift(order);
    if (S.storeOrders.length > 150) S.storeOrders.length = 150;
    S.storeSales = (Number(S.storeSales) || 0) + 1;
    if (promo.running) {
      S.promoSold = (S.promoSold && typeof S.promoSold === 'object' && !Array.isArray(S.promoSold)) ? S.promoSold : {};
      S.promoSold[promo.key] = Math.max(0, Math.round(Number(S.promoSold[promo.key]) || 0)) + 1;
    }
    adminLog(SELF_NICK + ' comprou ' + p.name + ' por ' + fmt(payPrice) + ' FG' + (promo.running ? ' (promoção)' : '') + ' (entrega manual: ' + (isCash ? 'PIX' : 'KEY REETFPS') + ').', 'GOLD', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Pedido registrado!', p.name + ' • aguardando o ADM enviar ' + (isCash ? 'o PIX' : 'a KEY REETFPS') + '.', 'gold');
  }

  /* ADM: envia a KEY (REETFPS) ou o PIX (PB Cash) de um pedido da Loja. */
  function submitDeliverOrder(form) {
    if (!isMaster() || !isLoggedIn()) return;
    var id = form.dataset.id;
    var o = (S.storeOrders || []).filter(function (x) { return x && x.id === id; })[0];
    if (!o) { toast('Pedido não encontrado', 'Atualize o painel e tente novamente.', 'gold'); return; }
    if (o.status === 'delivered') { toast('Pedido já entregue', 'Este prêmio já foi enviado ao membro.', 'muted'); return; }
    var prize = String(new FormData(form).get('prize') || '').trim().slice(0, 500);
    if (!prize) {
      toast('Informe o prêmio', o.category === 'pbcash' ? 'Digite o PIX antes de enviar.' : 'Digite a KEY REETFPS antes de enviar.', 'gold');
      return;
    }
    var isCash = o.category === 'pbcash';
    o.status = 'delivered';
    o.prize = prize;
    o.deliveredAt = Date.now();
    o.deliveredBy = SELF_NICK;
    adminLog('ADM ' + SELF_NICK + ' enviou ' + (isCash ? 'o PIX' : 'a KEY REETFPS') + ' do pedido "' + o.name + '" para ' + o.buyer + '.', 'GOLD', 'gold');
    save();
    applyAdminData();
    refresh();
    toast(isCash ? 'PIX enviado!' : 'KEY enviada!', o.name + ' • ' + o.buyer + ' já pode ver o prêmio em "Meus prêmios".', 'gold');
  }

  /* ADM: exclui um pedido da Loja; some do painel do membro também. */
  function deleteStoreOrder(id) {
    if (!isMaster() || !isLoggedIn()) return;
    var o = (S.storeOrders || []).filter(function (x) { return x && x.id === id; })[0];
    if (!o) { toast('Pedido não encontrado', 'Atualize o painel e tente novamente.', 'gold'); return; }
    confirmModal({
      tone: 'gold',
      icon: 'trash',
      eyebrow: 'Painel ADM • Entregas',
      title: 'Excluir pedido da Loja?',
      confirmLabel: 'Excluir pedido',
      body: '<p>O pedido <strong>' + esc(o.name) + '</strong> de <strong>' + esc(o.buyer) + '</strong> será removido do Painel ADM e também de <strong>Meus prêmios</strong> do membro' + (o.status === 'delivered' ? ', incluindo a KEY/PIX já enviada' : '') + '.</p>' +
        '<p class="txt-sm muted">Saldo em FG, extrato e logs já registrados não são alterados.</p>',
      onConfirm: function () {
        S.storeOrders = (S.storeOrders || []).filter(function (x) { return x && x.id !== id; });
        S.storeOrdersDeleted = cleanOrderIdList([id].concat(S.storeOrdersDeleted || []));
        adminLog('ADM ' + SELF_NICK + ' excluiu o pedido "' + o.name + '" de ' + o.buyer + '.', 'WARN', 'gold');
        save();
        refresh();
        toast('Pedido excluído', o.name + ' foi removido do ADM e de "Meus prêmios" de ' + o.buyer + '.', 'gold');
      }
    });
  }

  /* ==========================================================================
     AÇÕES — SORTEIOS
     ========================================================================== */
  function issueTicketNumbers(draw, count) {
    S.ticketNumbers = S.ticketNumbers || {};
    var arr = S.ticketNumbers[draw.id];
    if (!Array.isArray(arr)) arr = S.ticketNumbers[draw.id] = [];
    var used = {};
    Object.keys(S.ticketNumbers).forEach(function (k) {
      (S.ticketNumbers[k] || []).forEach(function (n) { used[String(n)] = true; });
    });
    var seq = Math.max(14561, Number(S.ticketSeq) || 14561);
    for (var i = 0; i < count; i++) {
      do { seq++; } while (used['F-' + seq]);
      used['F-' + seq] = true;
      arr.push('F-' + seq);
    }
    S.ticketSeq = seq;
    return arr;
  }

  function joinDraw(id) {
    if (!requireLogin('participar do sorteio')) return;
    var draw = D.draws.filter(function (d) { return d.id === id; })[0];
    if (!draw) return;
    var dl = H.drawDeadline(S, draw);
    if (!dl || dl <= Date.now()) {
      toast('Sorteio encerrado', 'Este sorteio não aceita mais bilhetes. Confira os sorteios ativos.', 'muted');
      refresh();
      return;
    }
    var tickets = H.drawTickets(S, draw.id);
    if (draw.ticketFg === 0) {
      if (tickets >= draw.freeTickets) return;
      S.tickets[draw.id] = tickets + 1;
      issueTicketNumbers(draw, 1);
      addLedger('sorteio', 'Bilhete grátis: ' + draw.title, 0, 'fg');
      save();
      refresh();
      toast('Bilhete garantido!', 'Você está participando de "' + draw.title + '". Boa sorte!', 'gold');
      return;
    }
    if (S.fg < draw.ticketFg) {
      toast('Saldo insuficiente em FG', 'O bilhete custa ' + fmt(draw.ticketFg) + ' FG. Resgate seu bônus diário ou visite a Loja.', 'gold');
      return;
    }
    S.fg -= draw.ticketFg;
    S.tickets[draw.id] = tickets + 1;
    issueTicketNumbers(draw, 1);
    addLedger('sorteio', 'Bilhete: ' + draw.title, -draw.ticketFg, 'fg');
    save();
    refresh();
    toast('Bilhete garantido!', 'Você agora tem ' + (tickets + 1) + ' bilhete' + (tickets + 1 > 1 ? 's' : '') + ' em "' + draw.title + '".', 'gold');
  }

  /* ==========================================================================
     FOTO DE PERFIL — seleção, corte circular e pré-visualização
     ========================================================================== */
  function photoField(prefix, initials, tone, currentPhoto, hint) {
    currentPhoto = validPhoto(currentPhoto) || null;
    return '<div class="field field--full">' +
      '<label class="field__label">Foto de perfil</label>' +
      '<div class="photo-pick">' +
        '<span data-photo-preview="' + prefix + '" data-initials="' + esc(initials) + '" data-tone="' + esc(tone || 'gold') + '">' +
          U.avatar(initials, tone || 'gold', { size: 56, ring: 'gold', photo: currentPhoto }) +
        '</span>' +
        '<div style="flex:1;min-width:0">' +
          '<div class="photo-pick__btns">' +
            '<label class="btn btn--secondary btn--sm" for="' + prefix + 'PhotoFile">' + icon('camera') + 'Escolher foto</label>' +
            '<button class="btn btn--ghost btn--sm" type="button" data-action="clear-photo" data-photo-clear="' + prefix + '">' + icon('trash') + 'Remover foto</button>' +
          '</div>' +
          '<p class="photo-pick__hint">' + esc(hint || 'PNG, JPG ou WEBP até 8 MB, cortada automaticamente em círculo. A foto aparece no pódio, no ranking, no perfil, no painel ADM e no cabeçalho.') + '</p>' +
        '</div>' +
      '</div>' +
      '<input type="hidden" name="photo" data-photo-value="' + prefix + '" value="' + esc(currentPhoto || '') + '">' +
      '<input id="' + prefix + 'PhotoFile" data-photo-file="' + prefix + '" type="file" accept="image/*" hidden>' +
    '</div>';
  }

  function applyPhotoPreview(prefix, photo) {
    var holder = document.querySelector('[data-photo-preview="' + prefix + '"]');
    if (!holder) return;
    var input = document.querySelector('input[data-photo-value="' + prefix + '"]');
    if (input) input.value = photo || '';
    holder.innerHTML = U.avatar(holder.dataset.initials || '?', holder.dataset.tone || 'gold', { size: 56, ring: 'gold', photo: validPhoto(photo) || null });
  }

  /* Corta a imagem em quadrado central em alta qualidade (até 512×512, sem
     ampliar fotos pequenas) e devolve data URL JPEG. */
  function processPhotoFile(file, cb) {
    if (!file || String(file.type || '').indexOf('image/') !== 0) {
      toast('Arquivo inválido', 'Envie uma imagem (PNG, JPG ou WEBP).', 'gold');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('Imagem muito grande', 'Envie uma imagem de até 8 MB.', 'gold');
      return;
    }
    var reader = new FileReader();
    function fail() { toast('Não foi possível ler a imagem', 'Tente outro arquivo de imagem.', 'gold'); }
    reader.onerror = fail;
    reader.onload = function () {
      var img = new Image();
      img.onerror = fail;
      img.onload = function () {
        var srcW = Number(img.naturalWidth || img.width) || 0;
        var srcH = Number(img.naturalHeight || img.height) || 0;
        var side = Math.min(srcW, srcH);
        var outSize = side > 0 ? Math.min(512, Math.round(side)) : 512;
        var canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        var ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          try { ctx.imageSmoothingQuality = 'high'; } catch (eSmooth) {}
          ctx.fillStyle = '#101010';
          ctx.fillRect(0, 0, outSize, outSize);
          if (side > 0) {
            ctx.drawImage(img, (srcW - side) / 2, (srcH - side) / 2, side, side, 0, 0, outSize, outSize);
          } else {
            ctx.drawImage(img, 0, 0, outSize, outSize);
          }
        }
        cb(canvas.toDataURL('image/jpeg', 0.93));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  /* ==========================================================================
     AÇÕES — PERFIL
     ========================================================================== */
  function openEditProfile() {
    var u = getUser();
    openModal({
      title: 'Editar perfil',
      eyebrow: 'Área do Membro',
      icon: 'settings',
      body:
        '<form id="editProfileForm" novalidate>' +
          photoField('ep', u.initials, 'gold', validPhoto(u.photo)) +
          '<div class="form-grid" style="margin-top:12px">' +
            adminField('Nick', '<input class="input" id="epNick" name="nick" type="text" minlength="3" maxlength="16" value="' + esc(u.nick) + '" required autocomplete="off">', { full: true, id: 'epNick' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Aqui você pode <strong>trocar a foto</strong> e <strong>alterar o nick</strong>. As alterações ficam salvas neste navegador e valem para o perfil, o pódio, o ranking e o cabeçalho.</span></div>' +
          adminFormFoot('Salvar alterações', 'check') +
        '</form>'
    });
  }

  function submitEditProfile(form) {
    var fd = new FormData(form);
    var nick = String(fd.get('nick') || '').trim();
    if (nick.length < 3 || nick.length > 16) {
      toast('Nick inválido', 'Use entre 3 e 16 caracteres.', 'gold');
      return;
    }
    var photo = validPhoto(fd.get('photo'));
    var prev = Object.assign({}, S.profile || {});
    prev.nick = nick;
    prev.initials = nick.slice(0, 2).toUpperCase();
    prev.tag = '@' + nick.toLowerCase().replace(/[^a-z0-9._]/g, '');
    if (photo) prev.photo = photo;
    else delete prev.photo;
    S.profile = prev;
    // Espelha a foto escolhida na própria linha de membro (pódio, ranking, ADM).
    var ov = Object.assign({}, S.adminData.members[SELF_NICK] || {});
    if (photo) ov.photo = photo;
    else delete ov.photo;
    S.adminData.members[SELF_NICK] = ov;
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Perfil atualizado!', photo ? 'Foto salva e nick agora é ' + nick + '.' : 'Seu nick agora é ' + nick + '.', 'neon');
  }

  /* ==========================================================================
     OBJETIVO DE PATENTE PB — cronograma de XP do membro (painel do membro)
     XP atual, XP da meta, prazo (ou XP por dia) e registros diários ficam
     salvos na conta do membro (S.pbGoal, sincronizado pelo /api/state).
     ========================================================================== */
  function pbLocalDateKey(ts) {
    var d = new Date(Number(ts) || Date.now());
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  /* Aceita "12.000.000", "12mi", "52,3mi", "500mil", "500k", "1.500.000" etc. */
  function parseXpInput(raw) {
    var s = String(raw == null ? '' : raw).trim().toLowerCase();
    if (!s) return NaN;
    s = s.replace(/\s+/g, '').replace(/xp/g, '').replace(/pontos?/g, '');
    var mult = 1;
    var m = s.match(/(milhões|milhoes|milhão|milhao|mil|mi|m|k|bi|b)$/);
    if (m) {
      var suf = m[1];
      s = s.slice(0, s.length - suf.length);
      if (suf === 'b' || suf === 'bi') mult = 1000000000;
      else if (suf === 'k' || suf === 'mil') mult = 1000;
      else mult = 1000000;
    }
    if (!s || !/^[0-9.,]+$/.test(s)) return NaN;
    var hasDot = s.indexOf('.') !== -1, hasComma = s.indexOf(',') !== -1;
    var numStr;
    if (hasDot && hasComma) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) numStr = s.replace(/\./g, '').replace(',', '.');
      else numStr = s.replace(/,/g, '');
    } else if (hasComma) {
      var commas = s.split(',');
      if (commas.length > 2 || (commas.length === 2 && commas[1].length === 3 && commas[0].length >= 1 && commas[0].length <= 3 && mult === 1)) {
        numStr = s.replace(/,/g, '');
      } else {
        numStr = s.replace(',', '.');
      }
    } else if (hasDot) {
      var dots = s.split('.');
      if (dots.length > 2 || (dots.length === 2 && dots[1].length === 3)) numStr = s.replace(/\./g, '');
      else numStr = s;
    } else {
      numStr = s;
    }
    var n = parseFloat(numStr);
    if (!isFinite(n) || n < 0) return NaN;
    return Math.round(n * mult);
  }

  var PB_STAR_RANKS = { 1: 'General de Brigada', 2: 'General de Divisão', 3: 'General de Exército', 4: 'Marechal', 5: 'Herói de Guerra' };
  function pbRankLabelFor(label, stars) {
    var s = String(label || '').trim();
    if (s) return s;
    var n = Math.max(1, Math.min(5, parseInt(stars, 10) || 1));
    return PB_STAR_RANKS[n] || (n + ' estrela' + (n > 1 ? 's' : ''));
  }
  function pbStarPickHtml(name, value) {
    var val = Math.max(1, Math.min(5, parseInt(value, 10) || 1));
    var btns = '';
    for (var i = 1; i <= 5; i++) {
      btns += '<button type="button" class="pb-star-pick__btn' + (i <= val ? ' is-on' : '') + '" data-action="pb-star-set" data-star="' + i + '" data-group="' + esc(name) + '" aria-label="' + i + ' estrela' + (i > 1 ? 's' : '') + '" title="' + i + ' estrela' + (i > 1 ? 's' : '') + '">★</button>';
    }
    return '<div class="pb-star-pick" data-pb-stars="' + esc(name) + '" role="group" aria-label="Escolher estrelas">' +
      '<input type="hidden" name="' + esc(name) + '" value="' + val + '">' + btns + '</div>';
  }
  /* Formata os dígitos com pontos de milhar enquanto digita: 11894274 → 11.894.274 */
  function formatXpDigits(raw) {
    var digits = String(raw == null ? '' : raw).replace(/\D/g, '');
    digits = digits.replace(/^0+(?=\d)/, '');
    if (digits.length > 13) digits = digits.slice(0, 13);
    var out = '';
    for (var i = 0; i < digits.length; i++) {
      var fromEnd = digits.length - i;
      if (i > 0 && fromEnd % 3 === 0) out += '.';
      out += digits.charAt(i);
    }
    return out;
  }

  function pbGoalEditFormHtml(plan) {
    var entries = (plan && Array.isArray(plan.entries)) ? plan.entries : [];
    var sumEntries = entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
    var currentXp = plan ? (plan.auto
      ? (pbOfficialXpFor((S.session && S.session.nick) || SELF_NICK || '') || Math.max(0, Number(plan.baseXp) || 0))
      : (Math.max(0, Number(plan.baseXp) || 0) + sumEntries)) : 0;
    var patents = D.pbPatents || [];
    var currentPat = pbCurrentGoalPatent(plan);
    var targetPat = pbTargetGoalPatent(plan, currentPat);
    var curKey = currentPat ? String(currentPat.key || '') : '';
    var toKey = targetPat ? String(targetPat.key || '') : '';
    var mode = plan && plan.mode === 'perDay' && Number(plan.perDayGoal) > 0 ? 'perDay' : 'days';
    if (plan && mode === 'days' && !(Number(plan.daysGoal) > 0) && Number(plan.perDayGoal) > 0) mode = 'perDay';
    var daysVal = plan && Number(plan.daysGoal) > 0 ? String(plan.daysGoal) : '';
    var perVal = plan && Number(plan.perDayGoal) > 0 ? fmt(plan.perDayGoal) : '';
    function pbModeField(fieldMode, label, inputId, name, placeholder, value, hidden) {
      return '<div class="field" data-pb-field="' + fieldMode + '"' + (hidden ? ' style="display:none"' : '') + '>' +
        '<label class="field__label" for="' + inputId + '">' + esc(label) + '</label>' +
        '<input class="input" id="' + inputId + '" name="' + name + '" type="text" inputmode="numeric" data-xp-format maxlength="17" autocomplete="off" placeholder="' + esc(placeholder) + '" value="' + esc(value) + '"></div>';
    }
    function pbPatentFieldHtml(label, side, selectId, name, selectedKey, selectedPat) {
      return adminField(label,
        '<div class="pb-goal__pickrow pb-goal__patentpick">' +
          ((selectedPat && selectedPat.img) ? '<img class="pb-goal__patentimg" data-pb-patent-img="' + side + '" src="' + esc(selectedPat.img) + '" alt="" width="42" height="42" loading="lazy" decoding="async">' : '') +
          '<select class="select" id="' + selectId + '" name="' + name + '" data-pb-patent-select="' + side + '" aria-label="' + esc(label) + '"' + (patents.length ? '' : ' disabled') + '>' + pbPatentOptionsHtml(patents, selectedKey, selectedPat ? selectedPat.name : '') + '</select>' +
        '</div>' +
        '<span class="pb-goal__fieldhint">' + (side === 'from' ? 'Sincronizada com Minha Patente PB' : 'Escolha livremente a patente que quer alcançar') + '</span>',
        { full: true, id: selectId });
    }
    return '<form id="pbGoalModalForm" data-admin-form="pbgoal" novalidate>' +
      '<div class="form-grid">' +
        pbPatentFieldHtml('Patente atual', 'from', 'pbgFromKey', 'fromKey', curKey, currentPat) +
        pbPatentFieldHtml('Patente meta', 'to', 'pbgToKey', 'toKey', toKey, targetPat) +
        adminField('XP atual', '<input class="input" id="pbgBase" name="baseXp" type="text" inputmode="numeric" data-xp-format maxlength="17" placeholder="Ex.: 11.894.274" value="' + esc(plan ? fmt(currentXp) : '') + '" autocomplete="off" required>', { id: 'pbgBase' }) +
        adminField('XP da meta', '<input class="input" id="pbgTarget" name="targetXp" type="text" inputmode="numeric" data-xp-format maxlength="17" placeholder="Ex.: 52.212.918" value="' + esc(plan && Number(plan.targetXp) > 0 ? fmt(plan.targetXp) : '') + '" autocomplete="off" required>', { id: 'pbgTarget' }) +
        adminField('Calcular com base em', '<select class="select" id="pbgMode" name="planMode" data-pb-mode>' +
          '<option value="days"' + (mode === 'days' ? ' selected' : '') + '>Prazo em dias</option>' +
          '<option value="perDay"' + (mode === 'perDay' ? ' selected' : '') + '>XP por dia</option>' +
        '</select>', { id: 'pbgMode' }) +
        pbModeField('days', 'Prazo (dias)', 'pbgDays', 'daysGoal', 'Ex.: 30', daysVal, mode !== 'days') +
        pbModeField('perDay', 'XP por dia', 'pbgPerDay', 'perDayGoal', 'Ex.: 500.000', perVal, mode !== 'perDay') +
      '</div>' +
      '<p class="pb-goal__hint">Digite apenas os números do XP: os pontos de milhar aparecem sozinhos (ex.: 125346547 vira 125.346.547). A patente atual fica sincronizada com Minha Patente PB e a patente meta é escolhida livremente na lista.</p>' +
      (sumEntries > 0 ? '<p class="pb-goal__hint">Você já registrou <strong>' + fmt(sumEntries) + ' XP</strong> em ' + entries.length + ' dia(s). Ao editar, o XP atual digitado mantém esses registros (a base é ajustada automaticamente).</p>' : '') +
      adminFormFoot('Salvar meta', 'target') +
    '</form>';
  }

  function getPbGoalPlan() {
    var p = S.pbGoal;
    // Meta personalizada (salva manualmente pelo membro) tem prioridade.
    if (p && typeof p === 'object' && !p.cleared && p.manual === true && Number(p.targetXp) > 0) return p;
    // Meta automática: patente atual e próxima patente conforme o XP oficial do PB.
    var autoPlan = (U.pbAutoGoal ? U.pbAutoGoal(S, (S.session && S.session.nick) || SELF_NICK || '') : null);
    if (autoPlan) return autoPlan;
    return (p && typeof p === 'object' && !p.cleared && Number(p.targetXp) > 0) ? p : null;
  }

  function openPbGoalModal() {
    var plan = getPbGoalPlan();
    openModal({
      title: 'Editar meta de patente PB',
      eyebrow: 'Área do Membro',
      icon: 'target',
      body: pbGoalEditFormHtml(plan)
    });
  }

  function submitPbGoal(form) {
    if (!requireLogin('planejar sua meta de XP')) return;
    var fd = new FormData(form);
    var fromKey = String(fd.get('fromKey') || '').trim().toLowerCase();
    var toKey = String(fd.get('toKey') || '').trim().toLowerCase();
    var fromLabel = String(fd.get('fromLabel') || '').trim().slice(0, 24);
    var toLabel = String(fd.get('toLabel') || '').trim().slice(0, 24);
    var fromStars = parseInt(fd.get('fromStars'), 10);
    var toStars = parseInt(fd.get('toStars'), 10);
    var toSelEl = form.querySelector('[name="toKey"]');
    if (!toLabel && toSelEl && toSelEl.options && toSelEl.selectedIndex >= 0 && toSelEl.options[toSelEl.selectedIndex]) {
      toLabel = String(toSelEl.options[toSelEl.selectedIndex].textContent || '').trim().slice(0, 24);
    }
    var fromPat = pbPatentForGoalRank(fromStars, fromLabel, fromKey) || (!fromKey && !fromLabel ? pbCurrentGoalPatent(null) : null);
    var toPat = pbPatentForGoalRank(toStars, toLabel, toKey);
    if (!toPat && toKey.indexOf('ladder:') === 0 && toLabel) {
      toPat = { key: toKey, name: toLabel, stars: 0, img: '' };
    }
    if (!fromPat) { toast('Selecione a patente atual', 'Escolha a sua patente atual na lista (sincronizada com Minha Patente PB).', 'gold'); return; }
    if (!toPat) { toast('Selecione a patente meta', 'Escolha a patente que você quer alcançar na lista.', 'gold'); return; }
    var fromPatKey = String(fromPat.key || '').trim().toLowerCase();
    var toPatKey = String(toPat.key || '').trim().toLowerCase();
    var fromPatName = String(fromPat.name || fromLabel || '').slice(0, 24);
    var toPatName = String(toPat.name || toLabel || '').slice(0, 24);
    var fromPatStars = Number(fromPat.stars) || 0;
    var toPatStars = Number(toPat.stars) || 0;
    var baseXp = parseXpInput(fd.get('baseXp'));
    var targetXp = parseXpInput(fd.get('targetXp'));
    if (!isFinite(baseXp) || baseXp < 0) { toast('XP atual inválido', 'Digite o XP atual. Ex.: 11.894.274.', 'gold'); return; }
    if (!isFinite(targetXp) || targetXp <= 0) { toast('XP da meta inválido', 'Digite o XP que você quer alcançar. Ex.: 52.212.918.', 'gold'); return; }
    if (targetXp <= baseXp) { toast('Meta menor que o XP atual', 'O XP da meta precisa ser maior que o XP atual.', 'gold'); return; }
    if (targetXp > 999999999999) { toast('XP muito alto', 'Confira o valor da meta (limite 999 bilhões).', 'gold'); return; }
    var mode = String(fd.get('planMode') || 'days') === 'perDay' ? 'perDay' : 'days';
    var daysGoal = 0, perDayGoal = 0;
    if (mode === 'days') {
      daysGoal = parseInt(fd.get('daysGoal'), 10);
      if (!isFinite(daysGoal) || daysGoal < 1 || daysGoal > 3650) { toast('Prazo inválido', 'Informe o prazo em dias (1 a 3650).', 'gold'); return; }
    } else {
      perDayGoal = parseXpInput(fd.get('perDayGoal'));
      if (!isFinite(perDayGoal) || perDayGoal <= 0) { toast('XP por dia inválido', 'Informe quanto de XP pretende fazer por dia. Ex.: 500.000.', 'gold'); return; }
      if (perDayGoal > 999999999999) { toast('XP por dia muito alto', 'Confira o valor informado.', 'gold'); return; }
    }
    var prev = getPbGoalPlan();
    var entries = [];
    if (prev && Array.isArray(prev.entries)) {
      entries = prev.entries.filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) && Number(e.xp) > 0; })
        .map(function (e) { return { date: String(e.date).slice(0, 10), xp: Math.round(Number(e.xp) || 0), at: Number(e.at) || Date.now() }; });
    }
    var sumEntries = entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
    if (sumEntries > baseXp) {
      toast('XP atual menor que os registros', 'Você já registrou ' + fmt(sumEntries) + ' XP nos registros diários. Remova algum registro ou informe um XP atual maior ou igual.', 'gold');
      return;
    }
    var newBaseXp = Math.round(baseXp - sumEntries);
    var now = Date.now();
    var prevRankKey = String(S.pbRank || (D.user && D.user.pbRank) || '').trim().toLowerCase();
    var rankChanged = !!(fromPatKey && fromPatKey !== prevRankKey);
    S.pbGoal = {
      fromKey: fromPatKey, fromLabel: fromPatName, fromStars: fromPatStars,
      toKey: toPatKey, toLabel: toPatName, toStars: toPatStars,
      baseXp: newBaseXp, targetXp: Math.round(targetXp),
      mode: mode, daysGoal: daysGoal, perDayGoal: perDayGoal,
      startAt: prev && prev.startAt ? Number(prev.startAt) : now,
      entries: entries,
      manual: true,
      auto: false,
      createdAt: prev && prev.createdAt ? prev.createdAt : now,
      updatedAt: now
    };
    // Mantém "Minha Patente PB" sincronizada com a patente atual escolhida aqui.
    if (fromPatKey) {
      S.pbRank = fromPatKey;
      if (rankChanged) {
        try {
          S.adminData = S.adminData || {};
          S.adminData.members = S.adminData.members || {};
          var selfKPb = SELF_NICK;
          var foundKPb = null;
          Object.keys(S.adminData.members).forEach(function (mk) {
            if (!foundKPb && D.canonicalNick(mk) === D.canonicalNick(selfKPb)) foundKPb = mk;
          });
          if (foundKPb) selfKPb = foundKPb;
          var ovPb = Object.assign({}, S.adminData.members[selfKPb] || {});
          ovPb.pbRank = fromPatKey;
          ovPb.pbRankAt = now;
          S.adminData.members[selfKPb] = ovPb;
        } catch (ePbRankSync) { /* segue */ }
      }
    }
    save();
    if (rankChanged) {
      try { applyAdminData(); } catch (eApplyPb) { /* segue */ }
      if (apiEnabled()) {
        fetch('/api/site', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set-pb-rank', rank: fromPatKey })
        }).then(function (r) { return r.json().catch(function () { return {}; }); })
          .then(function (j) { if (j && j.updatedAt) sharedVersion = j.updatedAt; })
          .catch(function () { /* o save local já manteve a escolha */ });
      }
    }
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (eBlur2) { /* ok */ }
    var wasModal = !!(form.closest && form.closest('#modalRoot'));
    if (wasModal) closeModal();
    refresh();
    var falta = Math.max(0, targetXp - baseXp);
    if (mode === 'days') {
      toast('Cronograma salvo!', 'Faltam ' + fmt(falta) + ' XP: ' + fmt(Math.ceil(falta / daysGoal)) + ' XP/dia durante ' + daysGoal + ' dias.', 'gold');
    } else {
      var dNeed = Math.ceil(falta / perDayGoal);
      toast('Cronograma salvo!', 'Faltam ' + fmt(falta) + ' XP: ' + dNeed + ' dia' + (dNeed === 1 ? '' : 's') + ' no ritmo de ' + fmt(perDayGoal) + ' XP/dia.', 'gold');
    }
  }

  function submitPbGoalLog(form) {
    if (!requireLogin('registrar XP diário')) return;
    var plan = getPbGoalPlan();
    if (!plan) {
      toast('Crie sua meta primeiro', 'Defina XP atual, XP da meta e o prazo para começar a registrar o XP diário.', 'gold');
      return;
    }
    var fd = new FormData(form);
    var todayKey = pbLocalDateKey(Date.now());
    var dateKey = String(fd.get('xpDate') || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) dateKey = todayKey;
    if (dateKey > todayKey) { toast('Data inválida', 'Não dá para registrar XP de uma data futura.', 'gold'); return; }
    var xp = parseXpInput(fd.get('xpAmount'));
    if (!isFinite(xp) || xp <= 0) { toast('XP inválido', 'Informe a quantidade de XP ganha no dia. Ex.: 800.000.', 'gold'); return; }
    if (xp > 999999999999) { toast('Valor muito alto', 'Confira o XP informado.', 'gold'); return; }
    plan.entries = Array.isArray(plan.entries) ? plan.entries.slice() : [];
    var hit = plan.entries.filter(function (e) { return e && e.date === dateKey; })[0];
    if (hit) { hit.xp = Math.round((Number(hit.xp) || 0) + xp); hit.at = Date.now(); }
    else plan.entries.push({ date: dateKey, xp: Math.round(xp), at: Date.now() });
    plan.entries.sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : (String(a.date) > String(b.date) ? 1 : 0); });
    if (plan.entries.length > 500) plan.entries = plan.entries.slice(-500);
    plan.updatedAt = Date.now();
    save();
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (eBlur) { /* ok */ }
    var wasLogModal = !!(form.closest && form.closest('#modalRoot'));
    if (wasLogModal) closeModal();
    refresh();
    var total = (Number(plan.baseXp) || 0) + plan.entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
    var remaining = Math.max(0, (Number(plan.targetXp) || 0) - total);
    var whenTxt = dateKey === todayKey ? 'hoje' : dateKey.split('-').reverse().join('/');
    if (remaining <= 0) toast('Meta de patente batida!', '+' + fmt(xp) + ' XP em ' + whenTxt + '. Você alcançou a meta de ' + fmt(plan.targetXp) + ' XP!', 'gold');
    else toast('XP registrado!', '+' + fmt(xp) + ' XP em ' + whenTxt + '. Faltam ' + fmt(remaining) + ' XP para a meta.', 'neon');
  }

  function openPbLogModal() {
    if (!requireLogin('registrar XP diário')) return;
    var plan = getPbGoalPlan();
    if (!plan) { openPbGoalModal(); return; }
    var entries = Array.isArray(plan.entries) ? plan.entries.filter(function (e) { return e && Number(e.xp) > 0; }) : [];
    var sumEntries = entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
    var currentXp = (Math.max(0, Number(plan.baseXp) || 0)) + sumEntries;
    var targetXp = Math.max(0, Number(plan.targetXp) || 0);
    var remaining = Math.max(0, targetXp - currentXp);
    var todayKey = pbLocalDateKey(Date.now());
    openModal({
      title: 'Registrar XP de hoje',
      eyebrow: 'Meta de Patente PB',
      icon: 'plus',
      body:
        '<form id="pbLogModalForm" data-admin-form="pblog" novalidate>' +
          '<div class="pb-log-summary">' +
            '<div><span>XP atual</span><strong>' + fmt(currentXp) + '</strong></div>' +
            '<div><span>Meta</span><strong>' + fmt(targetXp) + '</strong></div>' +
            '<div><span>Falta</span><strong>' + fmt(remaining) + '</strong></div>' +
          '</div>' +
          '<div class="form-grid" style="margin-top:12px">' +
            adminField('Dia', '<input class="input" id="pbLogModalDate" name="xpDate" type="date" value="' + esc(todayKey) + '" max="' + esc(todayKey) + '">', { id: 'pbLogModalDate' }) +
            adminField('XP ganho no dia', '<input class="input" id="pbLogModalXp" name="xpAmount" type="text" inputmode="numeric" data-xp-format maxlength="17" placeholder="Ex.: 800.000" autocomplete="off" required autofocus>', { id: 'pbLogModalXp' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Os pontos de milhar aparecem sozinhos ao digitar. Pode registrar mais de uma vez no mesmo dia: o total do dia é somado e o site calcula sua <strong>média diária</strong>, ajusta a <strong>meta diária</strong> e atualiza a <strong>previsão de dias</strong> automaticamente.</span></div>' +
          adminFormFoot('Registrar XP', 'check') +
        '</form>'
    });
  }

  /* Patente do Point Blank escolhida pelo membro (aparece no ranking). */
  function setPbPatent(key) {
    if (!requireLogin('escolher sua patente PB')) return;
    var k = String(key == null ? '' : key).trim().toLowerCase();
    var valid = null;
    (D.pbPatents || []).forEach(function (p) { if (p && p.key === k) valid = p; });
    var rankKey = valid ? valid.key : '';
    S.pbRank = rankKey;
    try {
      S.adminData = S.adminData || {};
      S.adminData.members = S.adminData.members || {};
      var selfK = SELF_NICK;
      var foundK = null;
      Object.keys(S.adminData.members).forEach(function (mk) {
        if (!foundK && D.canonicalNick(mk) === D.canonicalNick(selfK)) foundK = mk;
      });
      if (foundK) selfK = foundK;
      var ov = Object.assign({}, S.adminData.members[selfK] || {});
      if (rankKey) ov.pbRank = rankKey; else delete ov.pbRank;
      ov.pbRankAt = Date.now();
      S.adminData.members[selfK] = ov;
    } catch (ePat) { /* segue */ }
    save();
    applyAdminData();
    refresh();
    toast(valid ? 'Patente PB atualizada!' : 'Patente removida',
      valid ? valid.name + ' agora aparece junto do seu nick no ranking.' : 'Seu nome volta a aparecer sem patente PB no ranking.',
      valid ? 'gold' : 'muted');
    if (apiEnabled()) {
      fetch('/api/site', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-pb-rank', rank: rankKey })
      }).then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (j) {
          if (j && j.updatedAt) sharedVersion = j.updatedAt;
        }).catch(function () { /* o save local já manteve a escolha */ });
    }
  }

  function pbGoalPatentByKey(key) {
    var k = String(key == null ? '' : key).trim().toLowerCase();
    if (!k) return null;
    var list = D.pbPatents || [];
    for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].key || '').trim().toLowerCase() === k) return list[i];
    return null;
  }
  function pbGoalPatentByName(name) {
    var n = String(name == null ? '' : name).trim().toLowerCase();
    if (!n) return null;
    var list = D.pbPatents || [];
    for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].name || '').trim().toLowerCase() === n) return list[i];
    return null;
  }
  function pbGoalPatentByStars(stars) {
    var s = Number(stars);
    var list = D.pbPatents || [];
    var i;
    if (isFinite(s)) {
      for (i = 0; i < list.length; i++) if (list[i] && Number(list[i].stars) === s) return list[i];
    }
    var keyByStar = { 1: 'general-de-brigada', 2: 'general-de-divisao', 3: 'general-de-exercito', 4: 'marechal', 5: 'heroi-de-guerra' };
    return pbGoalPatentByKey(keyByStar[s]);
  }
  function pbPatentForGoalRank(stars, label, key) {
    return pbGoalPatentByKey(key) || pbGoalPatentByName(label) || pbGoalPatentByStars(stars);
  }
  function pbCurrentGoalPatent(plan) {
    var list = D.pbPatents || [];
    if (plan && plan.auto && plan.fromKey) {
      var autoFromPat = pbGoalPatentByKey(plan.fromKey);
      if (autoFromPat) return autoFromPat;
    }
    var selKey = String((S && S.pbRank) || (D.user && D.user.pbRank) || '').trim().toLowerCase();
    var pat = pbGoalPatentByKey(selKey);
    if (pat) return pat;
    if (plan) {
      pat = pbPatentForGoalRank(plan.fromStars, plan.fromLabel, plan.fromKey);
      if (pat) return pat;
    }
    return list[0] || null;
  }
  function pbTargetGoalPatent(plan, fromPat) {
    var list = D.pbPatents || [];
    if (plan && String(plan.toKey || '').indexOf('ladder:') === 0) {
      return { key: plan.toKey, name: plan.toLabel || 'Próxima patente', img: '', stars: Number(plan.toStars) || 0, synthetic: true };
    }
    var pat = plan ? pbPatentForGoalRank(plan.toStars, plan.toLabel, plan.toKey) : null;
    if (pat) return pat;
    if (plan && plan.toLabel && Number(plan.toStars) === 0) {
      return { key: plan.toKey || ('ladder:' + String(plan.toLabel)), name: plan.toLabel, img: '', stars: 0, synthetic: true };
    }
    var idx = -1;
    if (fromPat) {
      for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].key) === String(fromPat.key)) { idx = i; break; }
    }
    if (list.length) return list[idx >= 0 ? Math.min(list.length - 1, idx + 1) : list.length - 1] || null;
    return null;
  }
  function pbPatentOptionsHtml(list, selectedKey, selectedLabel) {
    var out = '';
    var found = false;
    (list || []).forEach(function (p) {
      if (!p || !p.key) return;
      if (String(p.key) === String(selectedKey)) found = true;
      out += '<option value="' + esc(p.key) + '"' + (String(p.key) === String(selectedKey) ? ' selected' : '') + '>' + esc(p.name || p.key) + '</option>';
    });
    if (!found && selectedKey && String(selectedKey).indexOf('ladder:') === 0) {
      out = '<option value="' + esc(selectedKey) + '" selected>' + esc(selectedLabel || String(selectedKey).replace(/^ladder:/, '')) + '</option>' + out;
    }
    return out;
  }

  /* XP oficial do jogador sincronizado do site do Point Blank (se houver). */
  function pbOfficialXpFor(nick) {
    try {
      var k = nickKeyOf(nick || '');
      if (!k) return 0;
      var A = (S && S.adminData && S.adminData.members) || {};
      var key = Object.keys(A).filter(function (x) {
        var mm = A[x];
        return mm && nickKeyOf(mm.nick || x) === k;
      })[0];
      if (key && A[key] && Number(A[key].pbXp) > 0) return Math.round(Number(A[key].pbXp));
      var m = (D.members || []).filter(function (x) { return x && nickKeyOf(x.nick) === k; })[0];
      if (m && Number(m.pbXp) > 0) return Math.round(Number(m.pbXp));
    } catch (ePbXp) { /* segue sem XP oficial */ }
    return 0;
  }

  /* Card da Meta de Patente PB na barra lateral (ao lado de "Meta do Clã"). */
  function pbSideGoalCard() {
    var plan = getPbGoalPlan();
    if (!isLoggedIn()) {
      return '<section class="card pb-side-goal" aria-label="Meta de Patente PB">' +
        '<div class="card__head"><h2 class="card__title">' + icon('target') + '<span>Meta de Patente PB</span></h2>' + U.badge('Sua meta', 'gold', 'star') + '</div>' +
        '<p class="pb-side-goal__text">Entre na sua conta para criar sua meta de patente do Point Blank, registrar o XP do dia e ver o progresso atualizando sozinho.</p>' +
        '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="login-required" data-feature="criar sua meta de patente">' + icon('lock') + 'Entrar e criar minha meta</button>' +
      '</section>';
    }
    if (!plan) {
      return '<section class="card pb-side-goal" aria-label="Meta de Patente PB">' +
        '<div class="card__head"><h2 class="card__title">' + icon('target') + '<span>Meta de Patente PB</span></h2>' + U.badge('Você ainda não criou', 'muted', 'flag') + '</div>' +
        '<p class="pb-side-goal__text">Escolha sua patente do PB, coloque seu <strong>XP atual</strong>, o <strong>XP da meta</strong> e o <strong>prazo</strong> (ou o XP por dia). O site calcula quanto falta e atualiza sozinho conforme você registra o XP diário.</p>' +
        '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="pbgoal-edit">' + icon('target') + 'Criar minha meta</button>' +
      '</section>';
    }
    var entries = Array.isArray(plan.entries) ? plan.entries.filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) && Number(e.xp) > 0; }) : [];
    var sumEntries = entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
    var baseXp = Math.max(0, Number(plan.baseXp) || 0);
    var targetXp = Math.max(0, Number(plan.targetXp) || 0);
    var manualXp = baseXp + sumEntries;
    var officialPbXp = pbOfficialXpFor((S.session && S.session.nick) || (D.user && D.user.nick) || SELF_NICK || '');
    var currentXp = Math.max(manualXp, officialPbXp);
    var remaining = Math.max(0, targetXp - currentXp);
    var journey = Math.max(1, targetXp - baseXp);
    var pct = remaining <= 0 ? 100 : Math.max(0, Math.min(100, ((currentXp - baseXp) / journey) * 100));
    var todayKey = pbLocalDateKey(Date.now());
    var startKey = pbLocalDateKey(plan.startAt || plan.createdAt || Date.now());
    var sD = null, tD = null;
    var mS = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startKey); if (mS) sD = new Date(Number(mS[1]), Number(mS[2]) - 1, Number(mS[3]));
    var mT = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey); if (mT) tD = new Date(Number(mT[1]), Number(mT[2]) - 1, Number(mT[3]));
    var elapsedDays = (sD && tD) ? Math.max(0, Math.round((tD.getTime() - sD.getTime()) / 86400000)) : 0;
    var distinct = {};
    entries.forEach(function (e) { distinct[e.date] = true; });
    var loggedDays = Object.keys(distinct).length;
    var avgLogged = loggedDays ? (sumEntries / loggedDays) : 0;
    var hasActualPace = loggedDays > 0 && avgLogged > 0;
    var avgRounded = hasActualPace ? Math.round(avgLogged) : 0;
    var daysGoal = Math.max(0, parseInt(plan.daysGoal, 10) || 0);
    var perDayGoal = Math.max(0, Number(plan.perDayGoal) || 0);
    var mode = (plan.mode === 'perDay' && perDayGoal > 0) ? 'perDay' : 'days';
    if (mode === 'days' && daysGoal <= 0 && perDayGoal > 0) mode = 'perDay';
    var fromPat = pbCurrentGoalPatent(plan);
    var toPat = pbTargetGoalPatent(plan, fromPat);
    var fromName = fromPat ? String(fromPat.name || '') : pbRankLabelFor(plan && plan.fromLabel, 1);
    var toName = toPat ? String(toPat.name || '') : pbRankLabelFor(plan && plan.toLabel, 4);
    var fromStarsFallback = (Number(plan.fromStars) >= 1 && Number(plan.fromStars) <= 5) ? Number(plan.fromStars) : 1;
    var fromImgHtml = (fromPat && fromPat.img)
      ? '<img class="pb-side-goal__rankimg" src="' + esc(fromPat.img) + '" alt="' + esc(fromPat.name) + '" width="46" height="46" loading="lazy" decoding="async">'
      : '<span class="pb-side-goal__stars">' + new Array(fromStarsFallback + 1).join('★') + '</span>';
    var toImgHtml = (toPat && toPat.img) ? '<img class="pb-side-goal__rankimg pb-side-goal__rankimg--sm" src="' + esc(toPat.img) + '" alt="' + esc(toPat.name) + '" width="26" height="26" loading="lazy" decoding="async">' : '';
    var status = { label: 'Comece hoje', tone: 'muted', icon: 'flag' };
    var mainLabel = 'Falta', mainVal = fmt(remaining) + ' XP', subLine = '', hintLine = '';
    var plannedPerDay = 0, daysLeft = 0, needPerDay = 0, daysNeed = 0, dynamicGoal = 0;
    var estDays = 0, finTxt = '';
    var baseFromTs = (tD ? tD.getTime() : Date.now());
    var fmtDayTs = function (ts) {
      var d = new Date(ts);
      return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
    };
    if (remaining <= 0) {
      status = { label: 'Meta batida!', tone: 'online', icon: 'check-circle' };
      mainLabel = 'Meta'; mainVal = 'Concluída';
      subLine = 'Você alcançou ' + fmt(targetXp) + ' XP (' + toName + ')!';
      hintLine = 'Edite a meta para mirar a próxima patente.';
    } else if (mode === 'days' && daysGoal > 0) {
      plannedPerDay = journey / daysGoal;
      daysLeft = Math.max(0, daysGoal - elapsedDays);
      needPerDay = Math.ceil(remaining / Math.max(1, daysLeft));
      dynamicGoal = needPerDay;
      estDays = Math.ceil(remaining / Math.max(1, (hasActualPace ? avgLogged : plannedPerDay)));
      finTxt = fmtDayTs(baseFromTs + estDays * 86400000);
      mainLabel = daysLeft > 0 ? 'Meta diária' : 'Falta';
      mainVal = daysLeft > 0 ? fmt(needPerDay) + ' XP/dia' : fmt(remaining) + ' XP';
      subLine = hasActualPace
        ? ('Sua média: ' + fmt(avgRounded) + ' XP/dia • previsão ' + estDays + ' dia' + (estDays === 1 ? '' : 's') + ' (' + finTxt + ')')
        : ('Sem registros ainda • previsão ' + estDays + ' dia' + (estDays === 1 ? '' : 's') + ' (' + finTxt + ')');
      hintLine = daysLeft > 0
        ? ('Plano de ' + daysGoal + ' dias • restam ' + daysLeft + ' dia' + (daysLeft === 1 ? '' : 's') + '.')
        : 'Prazo encerrado — conclua o restante para bater a meta.';
      if (hasActualPace) {
        if (daysLeft <= 0) status = { label: 'Prazo vencido', tone: 'live', icon: 'clock' };
        else if (avgLogged >= plannedPerDay * 1.15) status = { label: 'Adiantado', tone: 'online', icon: 'trending-up' };
        else if (avgLogged >= plannedPerDay * 0.95) status = { label: 'Em dia', tone: 'online', icon: 'check-circle' };
        else if (avgLogged >= plannedPerDay * 0.7) status = { label: 'Quase no ritmo', tone: 'gold', icon: 'clock' };
        else status = { label: 'Abaixo do ritmo', tone: 'gold', icon: 'trending-down' };
      }
    } else if (mode === 'perDay' && perDayGoal > 0) {
      dynamicGoal = hasActualPace ? Math.max(1, Math.round(avgLogged)) : perDayGoal;
      daysNeed = Math.ceil(remaining / perDayGoal);
      estDays = Math.ceil(remaining / Math.max(1, dynamicGoal));
      finTxt = fmtDayTs(baseFromTs + estDays * 86400000);
      mainLabel = 'Previsão'; mainVal = estDays + ' dia' + (estDays === 1 ? '' : 's');
      if (hasActualPace) {
        subLine = 'Sua média: ' + fmt(avgRounded) + ' XP/dia • meta diária automática de ' + fmt(dynamicGoal) + ' XP/dia';
        hintLine = 'Previsão para ' + finTxt + ' no seu ritmo atual (ajusta sozinho conforme você registra).';
        status = { label: 'No seu ritmo', tone: 'online', icon: 'trending-up' };
      } else {
        subLine = 'Sem registros ainda • usando o ritmo inicial de ' + fmt(perDayGoal) + ' XP/dia';
        hintLine = 'Previsão para ' + finTxt + ' • a meta diária se ajusta pela sua média de XP registrada.';
      }
    }
    var todayEntry = entries.filter(function (e) { return e.date === todayKey; })[0];
    var todayXp = todayEntry ? (Number(todayEntry.xp) || 0) : 0;
    var meNick = (D.user && D.user.nick) || SELF_NICK || 'Membro';
    var statItems = [];
    var footLine = '';
    if (remaining <= 0) {
      statItems.push({ label: 'Meta', val: 'Concluída', wide: true });
      statItems.push({ label: 'Alcançado', val: fmt(targetXp) + ' XP' });
      footLine = 'Edite a meta para mirar a próxima patente.';
    } else {
      statItems.push({ label: 'Falta para a meta', val: fmt(remaining) + ' XP', wide: true });
      if (mode === 'days' && daysGoal > 0) {
        if (daysLeft > 0) statItems.push({ label: 'Meta diária', val: fmt(needPerDay) + ' XP/dia' });
        else statItems.push({ label: 'Prazo', val: 'Encerrado' });
        statItems.push({ label: 'Previsão', val: estDays + ' dia' + (estDays === 1 ? '' : 's') });
        footLine = (hasActualPace ? 'Sua média: ' + fmt(avgRounded) + ' XP/dia em ' + loggedDays + ' dia' + (loggedDays === 1 ? '' : 's') + ' • ' : '') +
          (daysLeft > 0 ? ('restam ' + daysLeft + ' dia' + (daysLeft === 1 ? '' : 's') + ' no plano.') : 'prazo encerrado.');
      } else if (mode === 'perDay' && perDayGoal > 0) {
        statItems.push({ label: 'Meta diária', val: fmt(dynamicGoal) + ' XP/dia' });
        statItems.push({ label: 'Previsão', val: estDays + ' dia' + (estDays === 1 ? '' : 's') });
        footLine = hasActualPace
          ? ('Sua média: ' + fmt(avgRounded) + ' XP/dia em ' + loggedDays + ' dia' + (loggedDays === 1 ? '' : 's') + ' • conclusão ' + finTxt + '.')
          : ('Sem registros ainda: ritmo inicial de ' + fmt(perDayGoal) + ' XP/dia • conclusão ' + finTxt + '.');
      } else {
        statItems.push({ label: 'Hoje', val: todayXp > 0 ? '+' + fmt(todayXp) + ' XP' : '—' });
        statItems.push({ label: 'Registrado', val: fmt(sumEntries) + ' XP' });
        footLine = 'Registre o XP do dia para o cronograma acompanhar seu ritmo.';
      }
    }
    if (plan.auto) {
      statItems = [];
      if (remaining <= 0) {
        status = { label: 'Patente máxima', tone: 'online', icon: 'check-circle' };
        statItems.push({ label: 'Patente atual', val: fromName, wide: true });
        statItems.push({ label: 'Próxima patente', val: 'Máxima' });
        footLine = 'Você atingiu a patente máxima do Point Blank.';
      } else {
        status = { label: 'Meta automática', tone: 'online', icon: 'target' };
        statItems.push({ label: 'Falta para ' + toName, val: fmt(remaining) + ' XP', wide: true });
        statItems.push({ label: 'Patente atual', val: fromName });
        statItems.push({ label: 'Próxima patente', val: toName });
        footLine = plan.xpEstimated
          ? 'Meta automática: personagem sem XP público no PB — usando o XP mínimo da patente atual.'
          : 'Meta automática: patente e XP sincronizados do Point Blank oficial.';
      }
    }
    return '<section class="card pb-side-goal" aria-label="Meta de Patente PB">' +
      '<div class="card__head pb-side-goal__head">' +
        '<h2 class="card__title">' + icon('target') + '<span>Meta de Patente PB</span></h2>' +
        U.badge(status.label, status.tone, status.icon) +
      '</div>' +
      '<div class="pb-side-goal__hero">' +
        fromImgHtml +
        '<div class="pb-side-goal__id">' +
          '<strong class="pb-side-goal__nick">' + esc(meNick) + '</strong>' +
          '<span class="pb-side-goal__rank">' + esc(fromName) + '</span>' +
          '<span class="pb-side-goal__goal">' +
            ((toPat && toPat.img) ? '<img src="' + esc(toPat.img) + '" alt="" width="18" height="18" loading="lazy" decoding="async">' : '') +
            '<span>' + (plan.auto ? 'Próxima patente: ' : 'Meta: ') + esc(toName) + '</span>' +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="pb-side-goal__bar" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso de XP até a meta"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
      '<div class="pb-side-goal__xprow">' +
        '<span class="pb-side-goal__xplabel">EXP TOTAL</span>' +
        '<span class="pb-side-goal__xpnum"><strong>' + fmt(currentXp) + '</strong> <small>/ ' + fmt(targetXp) + '</small> <em>(' + Math.round(pct) + '%)</em></span>' +
      '</div>' +
      '<div class="pb-side-goal__stats">' +
        statItems.map(function (st) {
          return '<div' + (st.wide ? ' class="pb-side-goal__stat--wide"' : '') + '><span>' + esc(st.label) + '</span><strong>' + esc(st.val) + '</strong></div>';
        }).join('') +
      '</div>' +
      '<p class="pb-side-goal__hint">' + esc(footLine) + '</p>' +
      ((officialPbXp > 0 || plan.auto) ? '<span class="pb-side-goal__sync">' + icon('check-circle') + (plan.xpEstimated ? ' Patente sincronizada do Point Blank oficial' : ' XP sincronizado do Point Blank oficial') + '</span>' : '') +
      (plan.auto ? '' : '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="pbgoal-log">' + icon('plus') + 'Registrar XP de hoje</button>') +
      '<div class="pb-side-goal__actions">' +
        '<button class="btn btn--ghost btn--sm" type="button" data-action="pbgoal-edit">' + icon('settings') + (plan.auto ? 'Personalizar meta' : 'Editar meta') + '</button>' +
        '<a class="btn btn--secondary btn--sm" href="#/membro">' + icon('file-text') + 'Ver cronograma</a>' +
      '</div>' +
    '</section>';
  }

  /* ==========================================================================
     SESSÃO / LOGIN
     Jogar bingo, girar a roleta ou resgatar prêmios exige sessão iniciada.
     ========================================================================== */
  function isLoggedIn() {
    return !!(S.session && S.session.nick);
  }

  /* ---------- Dados por conta ----------
     Cada login tem os próprios dados. Ao trocar de conta, os campos abaixo
     são salvos no perfil da conta atual (S.profiles) e os da próxima são
     carregados. A identidade exibida acompanha a sessão. */
  var ACCOUNT_FIELDS = ['fg', 'bonusSpins', 'lastBonusDate', 'lastSpinBonusDate', 'lastBonusAmount', 'bonusStreak',
    'goldDoubleUntil', 'pointsDoubleUntil', 'spins', 'ledger', 'claimedAchievements', 'ownedItems', 'tickets', 'ticketNumbers', 'ticketSeq',
    'myPrizes', 'claimedAdminPrizes', 'readNotifications', 'celebratedPrints', 'profile', 'onboarding', 'missions', 'equippedPet', 'pbGoal', 'pbRank'];

  /* Campos COMPARTILHADOS do site (todos os visitantes veem o mesmo):
     configuração do ADM, ranking, loja, bingo, sorteios, XP do clã, etc. */
  var SHARED_FIELDS = ['adminData', 'clan', 'auxWallets', 'auxGrants', 'auxGiven', 'drawResults', 'bingo', 'storeSales', 'promoSold', 'pbSync', 'storeOrders', 'storeOrdersDeleted', 'siteLogs', 'seasonPayout', 'newPlayers', 'learning', 'deadlines', 'matchPrints', 'reactions', 'mascots'];

  function accountKey(nick) {
    return D.nickKey ? D.nickKey(nick) : String(nick == null ? '' : nick).toLowerCase();
  }

  function snapshotAccount() {
    if (!isLoggedIn()) return;
    var snap = {};
    ACCOUNT_FIELDS.forEach(function (f) { snap[f] = S[f]; });
    S.profiles[accountKey(S.session.nick)] = snap;
  }

  function freshAccountData(nick) {
    var canonNick = D.canonicalNick(nick);
    var member = (D.members || []).filter(function (m) { return D.canonicalNick(m.nick) === canonNick; })[0] || null;
    var fgInit = member ? Number(member.fg) || 0 : 0;
    var spinsInit = member ? Number(member.bonusSpins) || 0 : 0;
    // Prêmios do ADM ainda na fila já aparecem somados em D.members para exibição;
    // desconta aqui porque o reconcile da fila vai creditá-los na conta.
    try {
      var ovP = adminMemberOv(nick);
      var qP = ovP && Array.isArray(ovP.prizeQueue) ? ovP.prizeQueue : [];
      var pendFg = 0, pendSpins = 0;
      qP.forEach(function (g) {
        if (!g || typeof g !== 'object') return;
        if (g.type === 'fg') pendFg += Number(g.qty) || 0;
        else if (g.type === 'spins') pendSpins += Number(g.qty) || 0;
      });
      fgInit = Math.max(0, round2(fgInit - pendFg));
      spinsInit = Math.max(0, Math.round(spinsInit - pendSpins));
    } catch (eFresh) { /* usa valores do membro */ }
    return {
      fg: fgInit,
      bonusSpins: spinsInit,
      lastBonusDate: null, lastSpinBonusDate: null, lastBonusAmount: 0, bonusStreak: 0,
      goldDoubleUntil: 0, pointsDoubleUntil: 0,
      spins: [], ledger: [], claimedAchievements: [], ownedItems: [], tickets: {}, ticketNumbers: {}, ticketSeq: 14561,
      myPrizes: [], claimedAdminPrizes: [], readNotifications: [], celebratedPrints: null, profile: null, pbGoal: null, pbRank: '',
      onboarding: { tourSeen: false, dismissed: false }, missions: {}, equippedPet: ''
    };
  }

  function loadAccountData(nick) {
    var key = accountKey(nick);
    // Garante que S seja um objeto válido antes de prosseguir (proteção Safari/iOS)
    if (typeof S !== 'object' || S === null) { S = freshAccountData(nick); }
    S.profiles = S.profiles || {};
    var snap = S.profiles[key] || freshAccountData(nick);
    ACCOUNT_FIELDS.forEach(function (f) {
      try {
        if (snap[f] === undefined) {
          if (f === 'claimedAdminPrizes' || f === 'myPrizes') S[f] = [];
          else if (f === 'celebratedPrints') S[f] = null;
          return;
        }
        if (f === 'adminData' && !snap[f]) return; // mantém a configuração atual se não houver uma salva
        S[f] = snap[f];
      } catch (e) { /* ignora atribuição problemática */ }
    });
    try { S.ownedItems = cleanOwnedItems(S.ownedItems); } catch (e) {}
    try { S.onboarding = (snap && snap.onboarding) || { tourSeen: false, dismissed: false }; } catch (e) {}
    try { S.missions = (snap && snap.missions) || {}; } catch (e) {}
    try { S.readNotifications = Array.isArray(S.readNotifications) ? S.readNotifications.filter(Boolean).map(String) : []; } catch (eRead) { S.readNotifications = []; }
    try { S.celebratedPrints = Array.isArray(S.celebratedPrints) ? S.celebratedPrints.filter(Boolean).map(String) : null; } catch (eCeleb) { S.celebratedPrints = null; }
    SELF_NICK = nick;
    try { S.session = { nick: nick, at: Date.now() }; } catch (e) {}
  }

  /* ---------- Integração com o backend (opcional) ----------
     Só entra em ação quando window.FANATIC_API_ENABLED = true (index.html)
     e as funções /api estão publicadas. Sem isso, tudo continua local. */
  function apiEnabled() {
    // API sempre ativada: backend no Vercel já está configurado
    return true;
  }

  var teamPresenceRenderedSig = '';

  function refreshTeamPresence() {
    if (!apiEnabled() || !window.FANATIC_API.players) return;
    window.FANATIC_API.players().then(function (out) {
      var photos = {}, presence = {}, accountNicks = {};
      (out.players || []).forEach(function (p) {
        if (!p || !p.nick) return;
        var nk = D.nickKey ? D.nickKey(p.nick) : String(p.nick).toLowerCase();
        accountNicks[nk] = true;
        if (p.photo) photos[p.nick] = p.photo;
        if (p.lastSeen) presence[p.nick] = Number(p.lastSeen) || 0;
      });
      var photosChanged = JSON.stringify(photos) !== JSON.stringify(S.remotePhotos || {});
      var accountsChanged = JSON.stringify(accountNicks) !== JSON.stringify(S.accountNicks || {});
      S.remotePhotos = photos;
      S.teamPresence = presence;
      S.accountNicks = accountNicks;
      if (photosChanged || accountsChanged) { applyAdminData(); refresh(); return; }
      if (teamPresenceSignature(S.teamPresence) !== teamPresenceRenderedSig) {
        try { renderLeft(); } catch (e) { renderRight(); }
      }
    }).catch(function () { });
  }

  function sendPresenceHeartbeat() {
    if (!apiEnabled() || !isLoggedIn()) return;
    // Garante que a função heartbeat existe antes de chamar
    if (!window.FANATIC_API.heartbeat) {
      // Fallback: tenta atualizar presence via API genérica
      if (window.FANATIC_API.getState) {
        window.FANATIC_API.getState().then(function (out) {
          var data = out.data || {};
          if (data.teamPresence && typeof data.teamPresence === 'object') {
            S.teamPresence = data.teamPresence;
          }
        }).catch(function () { });
      }
      return;
    }
    var hbNick = SELF_NICK;
    window.FANATIC_API.heartbeat().then(function () {
      if (!isLoggedIn() || SELF_NICK !== hbNick) return;
      S.teamPresence = S.teamPresence || {};
      S.teamPresence[hbNick] = Date.now();
      // Força renovação da presença visual imediatamente
      try { renderLeft(); } catch (e) { }
    }).catch(function (err) {
      // Log silencioso em produção; em desenvolvimento poderia abrir console
      if (window.console) console.warn('Heartbeat falhou:', err.message || err);
    });
  }

  var apiSaveTimer = null;
  function apiSaveSoon() {
    if (!apiEnabled() || !isLoggedIn()) return;
    if (apiSaveTimer) clearTimeout(apiSaveTimer);
    apiSaveTimer = setTimeout(function () {
      apiSaveTimer = null;
      var data = {};
      ACCOUNT_FIELDS.forEach(function (f) { data[f] = S[f]; });
      var sent = hashText(JSON.stringify(data));
      window.FANATIC_API.putState(data).then(function (r) {
        accountSavedHash = sent;
        if (r && r.updatedAt) accountVersion = r.updatedAt;
      }).catch(function () { /* offline: mantém local */ });
    }, 1500);
  }

  function apiApplyAccount(res, mode) {
    snapshotAccount();
    var nick = res && res.player ? res.player.nick : null;
    if (!nick) { toast('Dados de login invalidos', 'Resposta do servidor incompleta.', 'gold'); closeModal(); return Promise.resolve(); }
    loadAccountData(nick);
    function finishLogin() {
      try { save(); } catch (eSave) {}
      closeModal();
      try { applyAdminData(); } catch (e) {}
      var loginReconciled = { changed: false, count: 0 };
      try { loginReconciled = reconcileAdminPrizes(); } catch (e) {}
      try { if (loginReconciled.changed) { save(); saveSharedSite(); } } catch (e) {}
      try { notifyReconciledPrizes(loginReconciled); } catch (e) {}
      refresh();
      try { resumePrintQueue(); } catch (e) {}
      try { sendPresenceHeartbeat(); } catch (e) {}
      try { refreshTeamPresence(); } catch (e) {}
      toast('Bem-vindo!', 'Sessao iniciada como ' + nick + '. Seus dados foram carregados.', 'neon');
      if (mode === 'register') { try { openOnboardingTour(); } catch (eTour) {} }
    }
    return window.FANATIC_API.getState().then(function (out) {
      try {
        var data = out && out.data ? out.data : {};
        if (typeof data !== 'object' || Array.isArray(data)) data = {};
        ACCOUNT_FIELDS.forEach(function (f) {
          try { if (data[f] !== undefined) S[f] = data[f]; } catch (e) { /* ignora atribuicao problematica */ }
        });
        if (!Array.isArray(S.readNotifications)) S.readNotifications = [];
        try { S.ownedItems = cleanOwnedItems(S.ownedItems); } catch (e) {}
        syncAccountMascot();
        // --- CORRECAO reforcada: garante status correto ao fazer login ---
        S.claimedAdminPrizes = Array.isArray(S.claimedAdminPrizes) ? S.claimedAdminPrizes.map(String) : [];
        S.adminData = normalizeAdminData(S.adminData);
        // Role no login: preserva a hierarquia (NUNCA rebaixar Master/Auxiliar
        // para Membro - foi isso que escondia os paineis ADM/Auxiliar).
        var loginBaseRole = null;
        try {
          var lk = nickKeyOf(nick);
          var brow = (BASE.members || []).filter(function (x) {
            return nickKeyOf(x.nick) === lk || (D.canonicalNick && nickKeyOf(D.canonicalNick(x.nick)) === lk);
          })[0];
          if (lk === 'neghajufntc') loginBaseRole = 'Master';
          else if (brow && (brow.role === 'Master' || brow.role === 'Auxiliar')) loginBaseRole = brow.role;
        } catch (eRole) { /* mantem o role atual */ }
        if (!S.adminData.members[nick]) {
          S.adminData.members[nick] = {
            status: 'Aprovada', role: loginBaseRole || 'Membro', lastLogin: Date.now()
          };
        } else {
          try { S.adminData.members[nick].status = 'Aprovada'; } catch (e) {}
          // Se a conta estava marcada como excluída/nick reutilizado, o novo login a libera.
          try { if (S.adminData.members[nick] && S.adminData.members[nick]._deleted) delete S.adminData.members[nick]._deleted; } catch (eUndel) {}
          try {
            var curRole = S.adminData.members[nick].role;
            if (loginBaseRole === 'Master') {
              S.adminData.members[nick].role = 'Master';
            } else if (loginBaseRole === 'Auxiliar' && curRole !== 'Master') {
              S.adminData.members[nick].role = 'Auxiliar';
            } else if (!curRole) {
              S.adminData.members[nick].role = loginBaseRole || 'Membro';
            }
          } catch (e) {}
          try { S.adminData.members[nick].lastLogin = Date.now(); } catch (e) {}
        }
        // ---------------------------------------------------------
        accountSavedHash = accountSnapshotHash();
        if (out && out.updatedAt) accountVersion = out.updatedAt;
        autoCreditOwnPrints();
        if (mode === 'register') adminLog('Nova conta criada e conectada: ' + nick + '.', 'GOLD', 'gold');
        else adminLog('Membro ' + nick + ' entrou no site.', 'INFO', 'neon');
      } catch (eTop) { console.warn('[login] erro pos-login:', eTop); }
      finishLogin();
    }).catch(function (err) {
      // getState falhou, mas o login no servidor ja foi feito (sessao ok).
      console.warn('[login] getState falhou:', err);
      try {
        S.adminData = normalizeAdminData(S.adminData);
        if (!S.adminData.members[nick]) S.adminData.members[nick] = { status: 'Aprovada', role: 'Membro', lastLogin: Date.now() };
        accountSavedHash = accountSnapshotHash();
      } catch (e) {}
      finishLogin();
    });
  }

  /* ---------- Estado compartilhado do site ---------- */
  var sharedVersion = null;
  var sharedSavedHash = null;
  var sharedSaveTimer = null;
  var saveSharedWarned = false;
  var reactionsVersion = null;

  function sharedSnapshot() {
    var o = {};
    SHARED_FIELDS.forEach(function (f) { o[f] = S[f]; });
    return o;
  }
  function hashText(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  function sharedHashNow() { return hashText(JSON.stringify(sharedSnapshot())); }

  /* Thumbs dos prints: gravados no servidor (tabela print_images) e
     carregados sob demanda para exibir miniaturas/imagens. */
  var printThumbCache = {};
  var printThumbMissing = {};
  function loadPrintThumb(id) {
    if (printThumbCache[id]) return Promise.resolve(printThumbCache[id]);
    if (printThumbMissing[id]) return Promise.resolve(null);
    var p = (S.matchPrints || []).filter(function (x) { return x && x.id === id; })[0];
    if (p && typeof p.thumb === 'string') {
      printThumbCache[id] = p.thumb;
      return Promise.resolve(p.thumb);
    }
    if (p && p.hasThumb) {
      return fetch('/api/site?printImage=' + encodeURIComponent(id), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (r.status === 404) {
            // A imagem não existe mais no servidor (ex.: limpeza/exclusão): para de tentar.
            printThumbMissing[id] = true;
            if (p) { p.hasThumb = false; if (p.thumb !== undefined) delete p.thumb; }
            return null;
          }
          return r.ok ? r.json() : null;
        })
        .then(function (j) {
          if (j && j.ok && j.image) { printThumbCache[id] = j.image; return j.image; }
          return null;
        })
        .catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  function hydratePrintThumbImgs() {
    var els = document.querySelectorAll('img[data-print-thumb]');
    var todo = [];
    for (var hi = 0; hi < els.length; hi++) {
      var el = els[hi];
      if (el.getAttribute('src')) continue;
      todo.push(el);
    }
    if (!todo.length) return;
    var byId = {};
    todo.forEach(function (el) {
      var id = el.getAttribute('data-print-thumb');
      if (printThumbCache[id]) { el.setAttribute('src', printThumbCache[id]); return; }
      if (!byId[id]) byId[id] = [];
      byId[id].push(el);
    });
    var ids = Object.keys(byId);
    Promise.all(ids.map(function (id) {
      return loadPrintThumb(id).then(function (src) {
        var list = byId[id] || [];
        list.forEach(function (el) { if (src) el.setAttribute('src', src); else el.remove(); });
      });
    })).catch(function () { });
  }

  function applySharedSite(data) {
    if (!data || typeof data !== 'object') return;
    var localPrints = Array.isArray(S.matchPrints) ? S.matchPrints.slice() : [];
    SHARED_FIELDS.forEach(function (f) { if (data[f] !== undefined) S[f] = data[f]; });
    S.reactions = (data.reactions && typeof data.reactions === 'object' && !Array.isArray(data.reactions)) ? data.reactions : {};
    S.mascots = cleanMascotsLocal(S.mascots);
    // Rede lenta/recarga imediata: preserva os prints do próprio membro que
    // estão em análise localmente (ou que já terminaram antes do envio ao servidor).
    if (isLoggedIn() && Array.isArray(S.matchPrints)) {
      var serverList = S.matchPrints.slice();
      var byId = {};
      serverList.forEach(function (p) { if (p && p.id) byId[p.id] = p; });
      localPrints.forEach(function (lp) {
        if (!lp || !lp.id) return;
        if ((lp.owner || SELF_NICK) !== SELF_NICK) return;
        var sp = byId[lp.id];
        if (!sp) {
          if (lp.status === 'processing') {
            serverList.push(lp);
            byId[lp.id] = lp;
          }
          return;
        }
        // Cópia do servidor ainda "processing": a local é mais nova (progresso,
        // resultado ou fila retomada) e vale para os prints do próprio membro.
        if (sp.status === 'processing') {
          var idx = serverList.indexOf(sp);
          if (idx !== -1) serverList[idx] = lp;
          byId[lp.id] = lp;
        }
      });
      S.matchPrints = serverList;
    }
    sanitizeOrdersFor(S);
    S.ownedItems = cleanOwnedItems(S.ownedItems);
    sharedSavedHash = sharedHashNow();
  }

  function loadSharedSite() {
    if (!apiEnabled()) return Promise.resolve();
    return fetch('/api/site', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (out) {
        if (!out || !out.ok) { applyAdminData(); refresh(); return; }
        sharedVersion = out.updatedAt || null;
        var data = out.data || {};
        if (!Object.keys(data).length) {
          // Primeira vez: publica o que está neste navegador (só o Master consegue).
          if (isLoggedIn()) { sharedSavedHash = 'seed'; saveSharedSite(); }
          applyAdminData();
          refresh();
          return;
        }
        applySharedSite(data);
        var credited = autoCreditOwnPrints();
        applyAdminData();
        var reconciled = reconcileAdminPrizes();
        // A normalização local (adminData, mascotes, pedidos) altera o snapshot
        // compartilhado sem ser edição do usuário. A base do polling é recalculada
        // DEPOIS dessas etapas; senão o hash fica divergente e o poll para de agir.
        if (credited || reconciled.changed) {
          save();
          saveSharedSite();
        }
        sharedSavedHash = sharedHashNow();
        notifyReconciledPrizes(reconciled);
        refresh();
      }).catch(function () { try { applyAdminData(); refresh(); } catch (e) {} });
  }

  function pollSharedSite() {
    if (!apiEnabled()) return;
    fetch('/api/site?meta=1&_=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (meta) {
        // Auto-update: se o servidor publicou uma versão mais nova, recarrega
        // sozinho em até ~5s (PC e celular) sem precisar atualizar manualmente.
        if (meta && meta.build) checkServerBuild(meta.build);
        if (!meta || !meta.ok || !meta.updatedAt) return;
        if (meta.updatedAt === sharedVersion) return;
        // Não sobrescreve alterações locais ainda não salvas.
        if (sharedSavedHash && sharedHashNow() !== sharedSavedHash) return;
        return fetch('/api/site', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (out) {
            if (!out || !out.ok) return;
            sharedVersion = out.updatedAt || meta.updatedAt;
            reactionsVersion = sharedVersion;
            applySharedSite(out.data || {});
            var credited = autoCreditOwnPrints();
            applyAdminData();
            var reconciled = reconcileAdminPrizes();
            if (credited || reconciled.changed) {
              save();
              saveSharedSite();
            }
            sharedSavedHash = sharedHashNow();
            notifyReconciledPrizes(reconciled);
            refresh();
          });
      }).catch(function () { });
  }

  function saveSharedSite(attempt) {
    if (!apiEnabled() || !isLoggedIn()) return;
    if (sharedSaveTimer) clearTimeout(sharedSaveTimer);
    sharedSaveTimer = setTimeout(function () {
      sharedSaveTimer = null;
      var data = sharedSnapshot();
      var sent = hashText(JSON.stringify(data));
      fetch('/api/site', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: data, baseVersion: sharedVersion })
      }).then(function (r) {
        return r.json().then(function (j) { return { status: r.status, j: j }; });
      }).then(function (r) {
        if (r.status === 200 && r.j && r.j.ok) {
          var dirtyBefore = sharedHashNow() !== sent;
          if (r.j.reactions) absorbSharedReactions(r.j.reactions);
          if (r.j.updatedAt) sharedVersion = r.j.updatedAt;
          (S.matchPrints || []).forEach(function (p) { if (p.autoPending) delete p.autoPending; });
          // Thumbs enviados ja foram gravados no servidor (tabela print_images):
          // cache no navegador e remoção do thumb do estado compartilhado.
          var sentIds = {};
          (data.matchPrints || []).forEach(function (p) { if (p && p.id) sentIds[p.id] = true; });
          (S.matchPrints || []).forEach(function (p) {
            if (p && p.id && sentIds[p.id] && typeof p.thumb === 'string') {
              printThumbCache[p.id] = p.thumb;
              delete p.thumb;
              p.hasThumb = true;
            }
          });
          if (!dirtyBefore) {
            sharedSavedHash = sharedHashNow();
          } else {
            sharedSavedHash = sent;
            maybeSaveShared();
          }
        } else if (r.status === 409) {
          resolveAutoConflict(attempt || 0);
        } else if (r.status !== 200) {
          if (!saveSharedWarned) {
            saveSharedWarned = true;
            try { toast('Não foi possível salvar os dados no servidor', 'A sincronização do site pode não ter chegado.', 'gold'); } catch (e) {}
          }
        }
      }).catch(function () {
        if (!saveSharedWarned) {
          saveSharedWarned = true;
          try { toast('Não foi possível salvar os dados no servidor', 'A sincronização do site pode não ter chegado.', 'gold'); } catch (e) {}
        }
      });
    }, 1800);
  }

  /* Outro membro salvou antes: recarrega o estado e reaplica a(s) partida(s) sobre ele. */
  function resolveAutoConflict(attempt) {
    var keep = (S.matchPrints || []).filter(function (p) { return p.autoPending; })
      .map(function (p) { return JSON.parse(JSON.stringify(p)); });
    if (!keep.length || attempt >= 3) return;
    fetch('/api/site', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (out) {
        if (!out || !out.ok) return;
        sharedVersion = out.updatedAt || null;
        applySharedSite(out.data || {});
        keep.forEach(function (k) {
          var list = S.matchPrints || (S.matchPrints = []);
          var idx = -1;
          list.forEach(function (p, i) { if (p.id === k.id) idx = i; });
          if (idx !== -1) {
            if (list[idx].status === 'approved') return;
            list.splice(idx, 1);
          }
          if (!k.awarded) applyPrintAwards(k);
          k.status = 'approved';
          k.statusNote = 'Aprovada automaticamente';
          k.autoPending = true;
          list.unshift(k);
        });
        autoCreditOwnPrints();
        applyAdminData();
        var reconciled = reconcileAdminPrizes();
        if (reconciled.changed) save();
        sharedSavedHash = sharedHashNow();
        notifyReconciledPrizes(reconciled);
        refresh();
        saveSharedSite(attempt + 1);
      }).catch(function () { });
  }

  /* Crédito de FG por partida: o mapa m.credited é { nick: true } (booleano).
     Procura comparando nick canônico, aceitando também formato antigo aninhado,
     para nunca creditar duas vezes. */
  function printCreditedFor(m, nick) {
    if (!m || !m.credited || typeof m.credited !== 'object' || Array.isArray(m.credited)) return false;
    var target = D.canonicalNick(nick);
    if (!target) return false;
    return Object.keys(m.credited).some(function (k) {
      if (!m.credited[k]) return false;
      return D.canonicalNick(k) === target || k === nick;
    });
  }
  function markPrintCredited(m, nick) {
    if (!m) return;
    m.credited = (m.credited && typeof m.credited === 'object' && !Array.isArray(m.credited)) ? m.credited : {};
    var canon = D.canonicalNick(nick);
    if (canon) m.credited[canon] = true;
  }

  /* FG e giros das partidas aprovadas caem sozinhos na conta do dono do print.
     Os demais jogadores recebem pelo servidor (fila de prêmios do membro). */
  function autoCreditOwnPrints() {
    if (!isLoggedIn()) return false;
    var changed = false;
    var selfCanon = D.canonicalNick(D.user.nick || SELF_NICK);
    if (!selfCanon) return false;
    (S.matchPrints || []).forEach(function (m) {
      if (!m || m.status !== 'approved' || !Array.isArray(m.awards)) return;
      if (printCreditedFor(m, selfCanon)) return;
      // Print já resgatado antes da premiação automática: não credita de novo.
      var ownerCanon = D.canonicalNick(m.owner || '');
      if (ownerCanon === selfCanon && m.fgClaimed) { markPrintCredited(m, selfCanon); changed = true; return; }
      var mine = m.awards.filter(function (a) { return a && D.canonicalNick(a.nick) === selfCanon; });
      if (!mine.length) return;
      var fg = 0, spins = 0, creditNick = selfCanon;
      mine.forEach(function (a) {
        fg += Number(a.fg) || 0;
        if (a.spinBonus) spins += 1;
        if (a.nick) creditNick = D.canonicalNick(a.nick);
      });
      fg = round2(fg);
      if (fg > 0) {
        S.fg = round2(S.fg + fg);
        addLedger('sistema', 'FG de partida aprovada (print)', fg, 'fg');
      }
      if (spins > 0) S.bonusSpins = (Number(S.bonusSpins) || 0) + spins;
      markPrintCredited(m, creditNick);
      if (creditNick !== selfCanon) markPrintCredited(m, selfCanon);
      changed = true;
    });
    return changed;
  }

  /* ---------- Membro altera próprio nick/ID ---------- */
  function renameSelfNick(newNick) {
    if (!isLoggedIn()) return Promise.reject(new Error('Entre no site para alterar o nick'));
    return fetch('/api/site', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rename-self', newNick: newNick })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok || !data.ok) throw new Error(data.error || 'Não foi possível alterar o nick');
        return data;
      });
    });
  }

  function openChangeNickModal() {
    var current = (S.session && S.session.nick) || (D.user && D.user.nick) || '';
    openModal({
      title: 'Alterar nick/ID',
      eyebrow: 'Área do Membro',
      icon: 'user',
      body:
        '<form id="changeNickForm" data-admin-form="selfnick" novalidate>' +
          '<div class="form-grid">' +
            adminField('Nick/ID atual', '<input class="input" type="text" value="' + esc(current) + '" disabled>', { full: true }) +
            adminField('Novo nick/ID', '<input class="input" id="cnNick" name="newNick" type="text" minlength="2" maxlength="32" required autocomplete="off" placeholder="Use de 2 a 32 caracteres">', { full: true, id: 'cnNick' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>O novo nick vale para login, perfil, ranking, prints e histórico. O nick antigo fica reservado como alias e não pode ser usado por outra conta.</span></div>' +
          adminFormFoot('Alterar nick', 'check') +
        '</form>'
    });
  }

  function submitChangeNick(form) {
    if (form.dataset.busy === '1') return;
    var fd = new FormData(form);
    var typed = validNewNickInput(fd.get('newNick'));
    if (!typed) {
      toast('Nick inválido', 'Use de 2 a 32 caracteres, sem ";" ou caracteres de controle.', 'gold');
      return;
    }
    var newNick = D.canonicalNick(typed) || typed;
    var current = (S.session && S.session.nick) || (D.user && D.user.nick) || '';
    if (nickKeyOf(newNick) === nickKeyOf(current) && newNick === current) {
      toast('Nick igual ao atual', 'Digite um nick diferente do atual.', 'gold');
      return;
    }
    form.dataset.busy = '1';
    renameSelfNick(newNick).then(function (data) {
      form.dataset.busy = '';
      var oldNick = current || (D.user && D.user.nick) || '';
      var applied = D.canonicalNick(data.newNick || newNick) || newNick;
      applyLocalNickRename(oldNick, applied);
      syncSessionAfterServerRename(oldNick, applied);
      if (S.session) S.session.nick = applied;
      SELF_NICK = applied;
      S.savedLoginId = applied;
      try {
        D.user.nick = applied;
        D.user.initials = String(applied).slice(0, 2).toUpperCase();
        D.user.tag = '@' + applied.toLowerCase().replace(/[^a-z0-9._]/g, '');
      } catch (eUser) { /* applyAdminData atualiza abaixo */ }
      save();
      applyAdminData();
      refresh();
      closeModal();
      toast('Nick alterado!', (oldNick ? oldNick + ' agora é ' : 'Seu nick agora é ') + applied + '.', 'neon');
      // Sincroniza com o servidor (renomes e referências já foram atualizados lá).
      try { loadSharedSite(); } catch (eLoad) { /* estado local já atualizado */ }
    }).catch(function (err) {
      form.dataset.busy = '';
      toast('Não foi possível alterar o nick', (err && err.message) || 'Tente novamente.', 'gold');
    });
  }

  /* ---------- Membro altera própria senha ---------- */
  function changePassword(oldPassword, newPassword) {
    if (!isLoggedIn()) return Promise.reject(new Error('Entre no site para alterar a senha'));
    return fetch('/api/site', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'change-password', oldPassword: oldPassword, newPassword: newPassword })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok || !data.ok) throw new Error(data.error || 'Não foi possível alterar a senha');
        return data;
      });
    });
  }

  function openChangePasswordModal() {
    openModal({
      title: 'Alterar senha',
      eyebrow: 'Área do Membro',
      icon: 'lock',
      body:
        '<form id="changePassForm" data-admin-form="selfpass" novalidate>' +
          '<div class="form-grid">' +
            adminField('Senha atual', '<input class="input" id="cpOld" name="oldPassword" type="password" autocomplete="current-password" required placeholder="Digite sua senha atual">', { full: true, id: 'cpOld' }) +
            adminField('Nova senha', '<input class="input" id="cpNew" name="newPassword" type="password" minlength="6" maxlength="64" autocomplete="new-password" required placeholder="Mínimo 6 caracteres">', { id: 'cpNew' }) +
            adminField('Confirmar nova senha', '<input class="input" id="cpNew2" name="newPassword2" type="password" minlength="6" maxlength="64" autocomplete="new-password" required placeholder="Repita a nova senha">', { id: 'cpNew2' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Depois de alterar, todas as sessões desta conta são encerradas por segurança. Entre novamente com a nova senha.</span></div>' +
          adminFormFoot('Alterar senha', 'check') +
        '</form>'
    });
  }

  function submitChangePassword(form) {
    if (form.dataset.busy === '1') return;
    var fd = new FormData(form);
    var oldPass = String(fd.get('oldPassword') || '');
    var newPass = String(fd.get('newPassword') || '');
    var newPass2 = String(fd.get('newPassword2') || '');
    if (!oldPass) { toast('Informe a senha atual', 'Digite sua senha atual para confirmar.', 'gold'); return; }
    if (newPass.length < 6) { toast('Senha curta', 'A nova senha precisa ter pelo menos 6 caracteres.', 'gold'); return; }
    if (newPass !== newPass2) { toast('Senhas diferentes', 'Confirme a mesma nova senha nos dois campos.', 'gold'); return; }
    form.dataset.busy = '1';
    changePassword(oldPass, newPass).then(function () {
      form.dataset.busy = '';
      var nick = (S.session && S.session.nick) || (D.user && D.user.nick) || '';
      try { snapshotAccount(); } catch (eSnap) { /* segue */ }
      S.session = null;
      S.savedLoginId = nick;
      closeModal();
      try { applyAdminData(); } catch (eApply) { /* segue */ }
      save();
      refresh();
      toast('Senha alterada!', 'Sua sessão foi encerrada. Entre novamente com a nova senha.', 'gold');
      openLoginModal('entrar com a nova senha');
    }).catch(function (err) {
      form.dataset.busy = '';
      toast('Não foi possível alterar a senha', (err && err.message) || 'Tente novamente.', 'gold');
    });
  }

  function maybeSaveShared() {
    if (!apiEnabled() || !isLoggedIn()) return;
    if (!sharedSavedHash) return;
    if (sharedHashNow() === sharedSavedHash) return;
    saveSharedSite();
  }

  /* ---------- Sincronização periódica da CONTA (saldo, giros, bilhetes...) ---------- */
  var accountSavedHash = null;
  var accountVersion = null;

  function accountSnapshotHash() {
    var data = {};
    ACCOUNT_FIELDS.forEach(function (f) { data[f] = S[f]; });
    return hashText(JSON.stringify(data));
  }

  function pollAccountState() {
    if (!apiEnabled() || !isLoggedIn()) return;
    if (isBusyForReload()) return;
    // Se há alterações locais ainda não enviadas, não sobrescreve.
    if (accountSavedHash && accountSnapshotHash() !== accountSavedHash) return;
    fetch('/api/state?meta=1', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (meta) {
        if (!meta || !meta.ok || !meta.updatedAt) return;
        if (meta.updatedAt === accountVersion) return;
        return fetch('/api/state', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            if (!j || !j.data) return;
            var data = j.data;
            var server = {};
            ACCOUNT_FIELDS.forEach(function (f) { server[f] = data[f]; });
            accountVersion = j.updatedAt || meta.updatedAt;
            if (hashText(JSON.stringify(server)) === accountSnapshotHash()) return;
            ACCOUNT_FIELDS.forEach(function (f) { if (data[f] !== undefined) S[f] = data[f]; });
            if (!Array.isArray(S.readNotifications)) S.readNotifications = [];
            var mascotChanged = syncAccountMascot();
            accountSavedHash = accountSnapshotHash();
            if (mascotChanged) maybeSaveShared();
            applyAdminData();
            var accReconciled = reconcileAdminPrizes();
            if (accReconciled.changed) {
              save();
              saveSharedSite();
              sharedSavedHash = sharedHashNow();
            }
            notifyReconciledPrizes(accReconciled);
            refresh();
          });
      }).catch(function () { });
  }

  /* ---------- Hash de senha (PBKDF2 no navegador; nunca texto puro) ---------- */
  function bytesToB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64ToBytes(b64) {
    var s = atob(b64 || '');
    var arr = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
    return arr;
  }
  function fallbackHash(password, saltBytes) {
    var str = Array.prototype.join.call(saltBytes, ',') + '|' + password;
    var h = 2166136261, h2 = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    for (var j = str.length - 1; j >= 0; j--) { h2 ^= str.charCodeAt(j); h2 = Math.imul(h2, 16777619); }
    return { salt: bytesToB64(saltBytes), hash: (h >>> 0).toString(16) + (h2 >>> 0).toString(16), iter: 0 };
  }
  function hashPassword(password, saltB64, cb) {
    var salt;
    if (saltB64) salt = b64ToBytes(saltB64);
    else {
      salt = new Uint8Array(16);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(salt);
      else for (var i = 0; i < 16; i++) salt[i] = Math.floor(Math.random() * 256);
    }
    try {
      if (window.crypto && crypto.subtle && window.TextEncoder) {
        crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
          .then(function (key) {
            return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
          })
          .then(function (bits) {
            cb({ salt: bytesToB64(salt), hash: bytesToB64(new Uint8Array(bits)), iter: 120000 });
          })
          .catch(function () { cb(fallbackHash(password, salt)); });
        return;
      }
    } catch (err) { /* usa fallback */ }
    cb(fallbackHash(password, salt));
  }

  function requireLogin(feature) {
    if (isLoggedIn()) return true;
    openLoginModal(feature);
    return false;
  }

  function openLoginModal(feature) {
    openModal({
      title: 'Entre no site',
      eyebrow: 'Acesso do membro',
      icon: 'user',
      locked: true,
      body:
        '<form id="loginForm" novalidate>' +
          '<div class="notice" style="margin-bottom:12px">' + icon('lock') + '<span>Para <strong>' + esc(feature || 'continuar') + '</strong> você precisa estar logado no site.</span></div>' +
          adminField('ID (nick do jogo)', '<input class="input" id="lgNick" name="nick" type="text" value="' + esc(S.savedLoginId || '') + '" autocomplete="off" placeholder="Digite seu nick">', { full: true, id: 'lgNick' }) +
          adminField('Senha', '<input class="input" id="lgPass" name="password" type="password" autocomplete="current-password" placeholder="Digite sua senha" required>', { full: true, id: 'lgPass' }) +
          '<label class="check-inline"><input type="checkbox" name="saveId" value="true"' + (S.savedLoginId ? ' checked' : '') + '> <span>Salvar ID para o próximo acesso</span></label>' +
          adminFormFoot('Entrar', 'check') +
        '</form>' +
        '<p class="txt-sm muted" style="margin-top:10px;text-align:center">Ainda não tem conta? ' +
          '<button class="card__link" type="button" data-action="register-account">Criar conta</button>' +
        '</p>' +
        '<p class="txt-sm muted" style="margin-top:4px;text-align:center">' +
          'Esqueceu a senha? <button class="card__link" type="button" data-action="recover-account">Recuperar acesso</button>' +
        '</p>'
    });
  }

  function openRecoverModal(prefillNick) {
    openModal({
      title: 'Recuperar acesso',
      eyebrow: 'Acesso do membro',
      icon: 'lock',
      locked: true,
      body:
        '<form id="recoverForm" data-admin-form="recover" novalidate>' +
          '<div class="notice" style="margin-bottom:12px">' + icon('info') + '<span>Informe seu ID, o código de recuperação e a nova senha. O código é definido pelo Master no servidor.</span></div>' +
          adminField('ID (nick do jogo)', '<input class="input" id="rcNick" name="nick" type="text" value="' + esc(prefillNick || '') + '" autocomplete="off" placeholder="Digite seu nick" required>', { full: true, id: 'rcNick' }) +
          adminField('Código de recuperação', '<input class="input" id="rcCode" name="code" type="password" autocomplete="off" placeholder="Código fornecido pelo Master" required>', { full: true, id: 'rcCode' }) +
          adminField('Nova senha', '<input class="input" id="rcPass" name="newPassword" type="password" minlength="6" autocomplete="new-password" placeholder="Mínimo 6 caracteres" required>', { id: 'rcPass' }) +
          adminField('Confirmar nova senha', '<input class="input" id="rcPass2" name="newPassword2" type="password" minlength="6" autocomplete="new-password" placeholder="Repita a nova senha" required>', { id: 'rcPass2' }) +
          adminFormFoot('Redefinir senha', 'check') +
        '</form>'
    });
  }

  function submitRecover(form) {
    var fd = new FormData(form);
    var nick = String(fd.get('nick') || '').trim();
    var code = String(fd.get('code') || '');
    var pass = String(fd.get('newPassword') || '');
    var pass2 = String(fd.get('newPassword2') || '');
    if (!nick || !code) { toast('Dados incompletos', 'Informe o ID e o código de recuperação.', 'gold'); return; }
    if (pass.length < 6) { toast('Senha curta', 'A nova senha precisa ter pelo menos 6 caracteres.', 'gold'); return; }
    if (pass !== pass2) { toast('Senhas diferentes', 'Confirme a mesma senha nos dois campos.', 'gold'); return; }
    if (!apiEnabled()) {
      toast('Recuperação com backend', 'A recuperação de senha funciona no site publicado (API ligada).', 'muted');
      return;
    }
    window.FANATIC_API.recover(nick, code, pass).then(function (res) {
      S.savedLoginId = res && res.player ? res.player.nick : nick;
      save();
      closeModal();
      refresh();
      toast('Senha redefinida!', 'Entre novamente com a nova senha.', 'gold');
      openLoginModal('entrar com a nova senha');
    }).catch(function (err) {
      toast('Não foi possível recuperar', err.message || 'Verifique o ID e o código.', 'gold');
    });
  }

  function submitLogin(form) {
    var fd = new FormData(form);
    var typed = String(fd.get('nick') || '').trim();
    var pass = String(fd.get('password') || '');
    if (!typed) {
      toast('Informe seu ID', 'Digite o nick do jogo para entrar.', 'gold');
      return;
    }
    var typedMember = D.members.filter(function (m) { return m.nick.toLowerCase() === typed.toLowerCase(); })[0];
    if (typedMember && (typedMember.role === 'Banido' || typedMember.status === 'Bloqueada' || typedMember.status === 'Suspensa')) {
      toast('Conta bloqueada', 'Sua conta está banida/suspensa. Procure um administrador.', 'gold');
      return;
    }
    if (apiEnabled()) {
      window.FANATIC_API.login(typed, pass).then(function (r) { return apiApplyAccount(r, 'login'); }).catch(function (err) {
        toast('Não foi possível entrar', err.message || 'Verifique seu ID e senha.', 'gold');
      });
      return;
    }
    // Chave interna normalizada (NFKC + minúsculas) separada do nick exibido.
    var key = D.nickKey ? D.nickKey(typed) : typed.toLowerCase();
    var player = (D.players || []).filter(function (p) { return p.key === key || (D.nickKey && D.nickKey(p.nick) === key); })[0];
    var acc = S.accounts[key];
    if (!acc) {
      toast('Este ID ainda não tem conta', 'Crie sua conta para entrar no site.', 'gold');
      openRegisterModal(player ? player.nick : typed);
      return;
    }
    hashPassword(pass, acc.salt, function (hashed) {
      if (hashed.hash !== acc.hash) {
        toast('Senha incorreta', 'Confira sua senha e tente novamente.', 'gold');
        return;
      }
      snapshotAccount();
      loadAccountData(acc.nick);
      syncAccountMascot();
      S.savedLoginId = fd.get('saveId') ? acc.nick : '';
      adminLog('Membro ' + acc.nick + ' entrou no site.', 'INFO', 'neon');
      save();
      closeModal();
      applyAdminData();
      var localLoginReconciled = reconcileAdminPrizes();
      if (localLoginReconciled.changed) save();
      notifyReconciledPrizes(localLoginReconciled);
      refresh();
      toast('Bem-vindo!', 'Sessão iniciada como ' + acc.nick + '. Seus dados foram carregados.', 'neon');
    });
  }

  function openRegisterModal(prefillNick) {
    var recruiters = D.members.filter(function (m) { return m.role === 'Auxiliar' || m.role === 'Master'; });
    openModal({
      title: 'Criar conta',
      eyebrow: 'Cadastro de membro',
      icon: 'user',
      size: 'lg',
      locked: true,
      body:
        '<form id="registerForm" data-admin-form="register" novalidate>' +
          '<div class="form-grid">' +
            adminField('ID (nick do jogo)', '<input class="input" id="rgNick" name="nick" type="text" maxlength="32" value="' + esc(prefillNick || '') + '" autocomplete="off" placeholder="Digite seu nick" required>', { full: true, id: 'rgNick' }) +
            adminField('Quem recrutou você', '<select class="select" id="rgAux" name="aux" required><option value="">Selecione...</option>' + recruiters.map(function (a) { return '<option value="' + esc(a.nick) + '">' + esc(a.nick) + (a.role === 'Master' ? ' (Master)' : ' (Auxiliar)') + '</option>'; }).join('') + '</select>', { full: true, id: 'rgAux' }) +
            adminField('Senha', '<input class="input" id="rgPass" name="password" type="password" minlength="6" autocomplete="new-password" placeholder="Mínimo 6 caracteres" required>', { id: 'rgPass' }) +
            adminField('Confirmar senha', '<input class="input" id="rgPass2" name="password2" type="password" minlength="6" autocomplete="new-password" placeholder="Repita a senha" required>', { id: 'rgPass2' }) +
          '</div>' +
          '<label class="check-inline" style="margin-top:10px"><input type="checkbox" name="saveId" value="true"' + (prefillNick ? ' checked' : '') + '> <span>Salvar ID para o próximo acesso</span></label>' +
          '<div class="notice" style="margin-top:12px">' + icon('shield-check') + '<span>O ID mantém a grafia oficial do catálogo. Sua senha é salva com hash neste navegador.</span></div>' +
          adminFormFoot('Criar conta e entrar', 'check') +
        '</form>'
    });
  }

  function submitRegister(form) {
    var fd = new FormData(form);
    var typed = String(fd.get('nick') || '').trim();
    var aux = String(fd.get('aux') || '');
    var pass = String(fd.get('password') || '');
    var pass2 = String(fd.get('password2') || '');
    if (!typed) { toast('Informe o ID', 'Digite o nick do jogo.', 'gold'); return; }
    if (!aux) { toast('Informe quem recrutou', 'Selecione o auxiliar ou Master responsável.', 'gold'); return; }
    if (pass.length < 6) { toast('Senha curta', 'Use pelo menos 6 caracteres.', 'gold'); return; }
    if (pass !== pass2) { toast('Senhas diferentes', 'Confirme a mesma senha nos dois campos.', 'gold'); return; }
    if (apiEnabled()) {
      window.FANATIC_API.register(typed, pass, aux).then(function (r) { return apiApplyAccount(r, 'register'); }).catch(function (err) {
        toast('Não foi possível criar a conta', err.message || 'Tente novamente.', 'gold');
      });
      return;
    }
    var key = D.nickKey ? D.nickKey(typed) : typed.toLowerCase();
    if (S.accounts[key]) { toast('Este ID já tem conta', 'Use Entrar para acessar sua conta.', 'gold'); return; }
    var player = (D.players || []).filter(function (p) { return p.key === key || (D.nickKey && D.nickKey(p.nick) === key); })[0] || null;
    if (!player) {
      S.newPlayers = S.newPlayers || [];
      if (!S.newPlayers.some(function (p) { return (D.nickKey ? D.nickKey(p.nick) : p.nick.toLowerCase()) === key; })) {
        S.newPlayers.push({ nick: typed, createdAt: Date.now() });
      }
    }
    hashPassword(pass, null, function (hashed) {
      S.accounts[key] = {
        key: key,
        nick: player ? player.nick : typed,
        playerId: player ? player.id : null,
        aux: aux,
        salt: hashed.salt,
        hash: hashed.hash,
        iter: hashed.iter,
        createdAt: Date.now()
      };
      snapshotAccount();
      loadAccountData(S.accounts[key].nick);
      syncAccountMascot();
      S.savedLoginId = fd.get('saveId') ? S.accounts[key].nick : '';
      save();
      closeModal();
      applyAdminData();
      refresh();
      toast('Conta criada!', 'Bem-vindo, ' + S.accounts[key].nick + '. Sua sessão já está ativa com os seus dados.', 'gold');
    });
  }

  function logoutSession() {
    var oldSelf = SELF_NICK;
    if (S.teamPresence && oldSelf) { try { delete S.teamPresence[oldSelf]; } catch (ePres) {} }
    if (apiEnabled()) window.FANATIC_API.logout().then(function () { try { refreshTeamPresence(); } catch (ePres2) {} }).catch(function () { });
    snapshotAccount();
    S.session = null;
    save();
    refresh();
    openLoginModal('entrar novamente');
    toast('Você saiu da sessão', 'Bingo, roleta e resgates exigem login.', 'muted');
  }

  /* ==========================================================================
     BINGO FANATIC
     Edição única por vez, cartela de 75 bolas (vitória só com cartela cheia),
     marcação manual, pedido de BINGO com conferência do ADM, modos manual e
     automático, globo animado, locução/efeitos e prêmios em Meus Prêmios.
     ========================================================================== */
  var BINGO_MAX_CARDS = 500;
  var bingoCardOptions = [];
  var bingoAudioCtx = null;

  function bingoLetter(n) {
    n = Number(n) || 0;
    return n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O';
  }

  function bingoApprovedNicks() {
    return D.members.filter(function (m) { return m.status === 'Aprovada'; }).map(function (m) { return m.nick; });
  }

  function bingoAllowedNicks() {
    var b = S.bingo || {};
    var approved = bingoApprovedNicks();
    if (!Array.isArray(b.allowed)) return approved;
    return b.allowed.filter(function (n) { return approved.indexOf(n) !== -1; });
  }

  function bingoMeAllowed() { return bingoAllowedNicks().indexOf(getUser().nick) !== -1; }
  function bingoMyNick() { return isLoggedIn() ? S.session.nick : getUser().nick; }
  function bingoMyCard() { return (S.bingo.cards || {})[bingoMyNick()] || null; }

  function bingoPrizeLabel(ed) {
    ed = ed || S.bingo.edition || {};
    if (ed.prizeType === 'spins') return fmt(ed.prizeQty) + ' giro' + (Number(ed.prizeQty) === 1 ? '' : 's') + ' na Roleta';
    if (ed.prizeType === 'reet') return 'REETFPS 1 dia' + (Number(ed.prizeQty) > 1 ? ' ×' + ed.prizeQty : '');
    if (ed.prizeType === 'other') return ed.prizeLabel || 'Prêmio especial';
    return fmt(ed.prizeQty) + ' FG';
  }

  function bingoRandomCard() {
    var cols = [];
    for (var c = 0; c < 5; c++) {
      var pool = [];
      for (var n = c * 15 + 1; n <= c * 15 + 15; n++) pool.push(n);
      var picked = [];
      for (var k = 0; k < 5; k++) picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      cols.push(picked);
    }
    var cells = [];
    for (var r = 0; r < 5; r++) for (var c2 = 0; c2 < 5; c2++) cells.push(cols[c2][r]);
    cells[12] = 0; // casa livre (logo FANATIC)
    return cells;
  }

  function bingoCardSigs() {
    return Object.keys(S.bingo.cards || {}).map(function (k) { return ((S.bingo.cards[k] || {}).cells || []).join(','); });
  }

  function bingoGenerateUnique(sigs) {
    var cells = bingoRandomCard();
    for (var t = 0; t < 80; t++) {
      if (sigs.indexOf(cells.join(',')) === -1) return cells;
      cells = bingoRandomCard();
    }
    return cells;
  }

  function bingoNewOptions() {
    var sigs = bingoCardSigs();
    var opts = [];
    for (var i = 0; i < 4; i++) {
      var used = sigs.concat(opts.map(function (o) { return o.join(','); }));
      opts.push(bingoGenerateUnique(used));
    }
    return opts;
  }

  /* ---------- Som e locução ---------- */
  function bingoTone(freq, dur, type, when, gain) {
    if (!S.bingoSound) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      bingoAudioCtx = bingoAudioCtx || new Ctx();
      var ctx = bingoAudioCtx;
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      var t0 = ctx.currentTime + (when || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.1, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.18));
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + (dur || 0.18) + 0.05);
    } catch (err) { /* áudio indisponível */ }
  }

  function bingoSfx(kind) {
    if (!S.bingoSound) return;
    if (kind === 'start') { bingoTone(440, .12); bingoTone(660, .12, 'triangle', .12); bingoTone(880, .2, 'triangle', .24); }
    else if (kind === 'ball') { bingoTone(720, .12, 'square', 0, .06); bingoTone(980, .16, 'triangle', .1, .08); }
    else if (kind === 'bingo') { bingoTone(520, .15); bingoTone(520, .15, 'triangle', .2); bingoTone(780, .25, 'triangle', .4); }
    else if (kind === 'win') { [523, 659, 784, 1046].forEach(function (f, i) { bingoTone(f, .22, 'triangle', i * .14, .11); }); }
    else if (kind === 'error') { bingoTone(220, .25, 'sawtooth', 0, .06); }
  }

  function speakBall(letter, n) {
    if (!S.bingoSound || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    try {
      var u = new SpeechSynthesisUtterance('Letra ' + letter + ', bola ' + n);
      u.lang = 'pt-BR';
      u.rate = 1;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (err) { /* sem voz */ }
  }

  function toggleBingoSound() {
    S.bingoSound = !S.bingoSound;
    save();
    if (S.bingoSound) bingoSfx('ball');
    else if (window.speechSynthesis) window.speechSynthesis.cancel();
    refresh();
  }

  /* ---------- Sorteio das bolas ---------- */
  function bingoPickBall() {
    var remaining = [];
    for (var n = 1; n <= 75; n++) if (S.bingo.drawn.indexOf(n) === -1) remaining.push(n);
    if (!remaining.length) return null;
    var rnd = Math.random();
    try {
      var arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      rnd = arr[0] / 4294967296;
    } catch (err) { /* usa Math.random */ }
    return remaining[Math.floor(rnd * remaining.length)];
  }

  function drawBingoBall() {
    var b = S.bingo;
    if (!b || b.status !== 'running' || b.animating) return null;
    if (b.drawn.length >= 75) {
      // Todas as 75 bolas saíram: encerra a rodada em vez de ficar "rodando" para sempre.
      b.status = 'finished';
      b.nextBallAt = 0;
      b.history.unshift({ round: b.round, edition: b.edition.name, prize: bingoPrizeLabel(b.edition), winner: b.winner || null, at: Date.now(), balls: b.drawn.length });
      if (b.history.length > 10) b.history.length = 10;
      save();
      return null;
    }
    var ball = bingoPickBall();
    if (ball == null) return null;
    b.drawn.push(ball);
    b.animating = true;
    b.animBall = ball;
    b.animUntil = Date.now() + 5500; // 3,5s de mistura + 2s de destaque
    b.nextBallAt = b.animUntil + Math.max(1, Number(b.ballEvery) || 5) * 1000;
    bingoSfx('ball');
    setTimeout(function () { speakBall(bingoLetter(ball), ball); }, 3500);
    save();
    return ball;
  }

  function finishBallAnimation() {
    var b = S.bingo;
    if (!b || !b.animating) return;
    b.animating = false;
    b.animBall = null;
    b.animUntil = 0;
    save();
    if (route === 'bingo' || route === 'adm') refresh();
  }

  /* ---------- Cartelas ---------- */
  function openCardModal() {
    if (!requireLogin('escolher sua cartela')) return;
    var b = S.bingo;
    if (b.status !== 'open') { toast('Inscrições encerradas', 'Só é possível escolher cartela antes do sorteio começar.', 'muted'); return; }
    if (bingoMyCard()) { toast('Você já tem cartela', 'Cada membro tem só uma cartela por rodada.', 'muted'); return; }
    if (!bingoMeAllowed()) { toast('Participação não liberada', 'Sua conta não está liberada para esta edição.', 'gold'); return; }
    if (Object.keys(b.cards || {}).length >= BINGO_MAX_CARDS) { toast('Limite de cartelas atingido', 'Esta edição já tem 500 cartelas.', 'gold'); return; }
    bingoCardOptions = bingoNewOptions();
    renderCardModal();
  }

  function renderCardModal() {
    var b = S.bingo;
    var paid = b.edition.paid && b.edition.cardPrice > 0;
    openModal({
      title: 'Escolha sua cartela',
      eyebrow: 'Bingo • ' + esc(b.edition.name),
      icon: 'bingo',
      size: 'lg',
      body:
        '<div class="notice" style="margin-bottom:12px">' + icon('info') + '<span>' +
          (paid ? 'Cartela de <strong>' + fmt(b.edition.cardPrice) + ' FG</strong> — o valor é descontado só ao confirmar a cartela escolhida.' : 'Participação <strong>gratuita</strong> nesta edição.') +
          ' Depois de confirmar não é possível trocar.</span></div>' +
        '<div class="bingo-options">' + bingoCardOptions.map(function (cells, i) {
          return '<div class="bingo-option">' +
            '<div class="bingo-option__head"><span>Cartela ' + (i + 1) + '</span></div>' +
            H.bingoCardHtml(cells, []) +
            '<button class="btn btn--gold btn--sm btn--block" type="button" data-action="choose-bingo-card" data-index="' + i + '">' + icon('check') + 'Escolher esta</button>' +
          '</div>';
        }).join('') + '</div>' +
        '<div class="adm-form-actions" style="justify-content:space-between">' +
          '<button class="btn btn--secondary btn--sm" type="button" data-action="regen-bingo-cards">' + icon('rotate-ccw') + 'Gerar novas cartelas</button>' +
          '<button class="btn btn--ghost btn--sm" type="button" data-action="close-modal">Cancelar</button>' +
        '</div>'
    });
  }

  function chooseBingoCard(index) {
    var b = S.bingo;
    var cells = bingoCardOptions[index];
    if (!cells) return;
    var nick = bingoMyNick();
    if (b.cards[nick]) return;
    if (b.status !== 'open') { toast('Inscrições encerradas', 'O sorteio já começou.', 'muted'); return; }
    var price = b.edition.paid ? Math.max(0, Number(b.edition.cardPrice) || 0) : 0;
    if (price > S.fg) { toast('Saldo insuficiente em FG', 'A cartela custa ' + fmt(price) + ' FG.', 'gold'); return; }
    if (price > 0) {
      S.fg = round2(S.fg - price);
      addLedger('sorteio', 'Cartela do Bingo • ' + b.edition.name, -price, 'fg');
    }
    b.cards[nick] = { cells: cells, marked: [], chosenAt: Date.now(), paid: price };
    b.checksUsed[nick] = b.checksUsed[nick] || 0;
    save();
    closeModal();
    refresh();
    toast('Cartela confirmada!', 'Boa sorte! Marque os números manualmente conforme forem sorteados.', 'gold');
  }

  function toggleBingoMark(n) {
    if (!requireLogin('marcar a cartela')) return;
    var card = bingoMyCard();
    var b = S.bingo;
    if (!card || n === 0) return;
    if (b.pendingCheck) { toast('Aguardando conferência', 'Não é possível marcar enquanto há cartela em conferência.', 'muted'); return; }
    var i = card.marked.indexOf(n);
    if (i === -1) card.marked.push(n); else card.marked.splice(i, 1);
    save();
    var el = document.querySelector('[data-bingo-cell="' + n + '"]');
    if (el) {
      var on = card.marked.indexOf(n) !== -1;
      el.classList.toggle('is-marked', on);
      el.setAttribute('aria-pressed', on);
    }
    var cnt = document.querySelector('[data-bingo-mark-count]');
    if (cnt) cnt.textContent = card.marked.length + '/24 marcadas';
  }

  /* ---------- BINGO: pedido e conferência ---------- */
  function requestBingo() {
    if (!requireLogin('pedir conferência do BINGO')) return;
    var nick = bingoMyNick();
    var b = S.bingo;
    var card = b.cards[nick];
    if (!card) { toast('Você não tem cartela', 'Escolha sua cartela antes de pedir BINGO.', 'gold'); return; }
    if (b.status !== 'running') { toast('Rodada não está em andamento', 'O pedido de BINGO só vale durante o sorteio.', 'muted'); return; }
    if (b.pendingCheck) { toast('Já existe cartela em conferência', 'Aguarde a conferência automática.', 'muted'); return; }
    if ((b.checksUsed[nick] || 0) >= 2) { toast('Limite de conferências', 'Cada membro tem direito a 2 solicitações por rodada.', 'gold'); return; }
    b.checksUsed[nick] = (b.checksUsed[nick] || 0) + 1;
    b.pendingCheck = {
      nick: nick, at: Date.now(),
      card: card.cells.slice(), marked: card.marked.slice(), drawn: b.drawn.slice(),
      result: null
    };
    b.status = 'paused';
    bingoSfx('bingo');
    save();
    autoValidatePendingBingo();
  }

  /* Conferência automática: válida → paga na hora; inválida → avisa e retoma. */
  function autoValidatePendingBingo() {
    var b = S.bingo;
    var pc = b.pendingCheck;
    if (!pc) return;
    var d = bingoCheckData(pc);
    if (d.valid) {
      pc.result = 'valid';
      payBingoWinner();
      return;
    }
    b.lastCheck = Object.assign({}, pc, { result: 'invalid' });
    b.pendingCheck = null;
    if (b.status === 'paused') { b.status = 'running'; b.nextBallAt = Date.now() + 3000; }
    save();
    refresh();
    bingoSfx('error');
    toast('Ainda não é BINGO',
      (d.missing.length ? d.missing.length + ' número(s) não marcado(s). ' : '') +
      (d.wrong.length ? d.wrong.length + ' marcação(ões) indevida(s). ' : '') +
      (d.notDrawn.length ? d.notDrawn.length + ' número(s) ainda não sorteados. ' : '') +
      'O sorteio continua.', 'muted');
  }

  function bingoCheckData(pc) {
    if (!pc) return null;
    var numbers = pc.card.filter(function (n) { return n !== 0; });
    var correct = pc.marked.filter(function (n) { return pc.drawn.indexOf(n) !== -1; });
    var wrong = pc.marked.filter(function (n) { return pc.drawn.indexOf(n) === -1; });
    var missing = numbers.filter(function (n) { return pc.marked.indexOf(n) === -1; });
    var notDrawn = numbers.filter(function (n) { return pc.drawn.indexOf(n) === -1; });
    return {
      correct: correct, wrong: wrong, missing: missing, notDrawn: notDrawn,
      valid: missing.length === 0 && wrong.length === 0 && notDrawn.length === 0
    };
  }

  function checkPendingBingo() {
    var b = S.bingo;
    if (!b.pendingCheck) return;
    var d = bingoCheckData(b.pendingCheck);
    b.pendingCheck.result = d.valid ? 'valid' : 'invalid';
    save();
    refresh();
    bingoSfx(d.valid ? 'win' : 'error');
    toast(d.valid ? 'Cartela válida!' : 'Cartela inválida',
      d.valid
        ? 'Todos os 24 números foram marcados e já foram sorteados. Confirme a premiação.'
        : (d.missing.length ? d.missing.length + ' número(s) não marcado(s). ' : '') +
          (d.wrong.length ? d.wrong.length + ' marcação(ões) indevida(s). ' : '') +
          (d.notDrawn.length ? d.notDrawn.length + ' número(s) ainda não sorteados.' : ''),
      d.valid ? 'gold' : 'muted');
  }

  function creditBingoPrize(nick, edition) {
    var qty = Math.max(0, Number(edition.prizeQty) || 0);
    var label = bingoPrizeLabel(edition);
    var entry = {
      id: 'pr' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10),
      type: edition.prizeType, label: label, qty: qty, at: Date.now(),
      source: 'Bingo • ' + edition.name,
      delivered: edition.prizeType === 'fg' || edition.prizeType === 'spins'
    };
    S.myPrizes.unshift(entry);
    if (S.myPrizes.length > 30) S.myPrizes.length = 30;
    if (nick === bingoMyNick()) {
      if (edition.prizeType === 'fg') { S.fg = round2(S.fg + qty); addLedger('sorteio', 'Prêmio do Bingo • ' + edition.name, qty, 'fg'); }
      if (edition.prizeType === 'spins') { S.bonusSpins = Math.round(Number(S.bonusSpins) || 0) + qty; addLedger('sorteio', 'Prêmio do Bingo: ' + qty + ' giro(s) na Roleta', 0, 'fg'); }
    } else {
      var cur = getMember(nick);
      var ov = Object.assign({}, S.adminData.members[nick] || {});
      if (edition.prizeType === 'fg') ov.fg = round2(((cur && cur.fg) || 0) + qty);
      if (edition.prizeType === 'spins') ov.bonusSpins = Math.round(((cur && cur.bonusSpins) || 0) + qty);
      S.adminData.members[nick] = ov;
    }
    return entry;
  }

  function payBingoWinner() {
    var b = S.bingo;
    if (!b.pendingCheck) return;
    var d = bingoCheckData(b.pendingCheck);
    if (!d.valid) { toast('Cartela inválida', 'Confira a cartela antes de pagar.', 'gold'); return; }
    var nick = b.pendingCheck.nick;
    var entry = creditBingoPrize(nick, b.edition);
    b.winner = nick;
    b.status = 'finished';
    b.pendingCheck.result = 'paid';
    b.lastCheck = Object.assign({}, b.pendingCheck, { result: 'paid' });
    b.pendingCheck = null;
    b.history.unshift({ round: b.round, edition: b.edition.name, prize: bingoPrizeLabel(b.edition), winner: nick, at: Date.now(), balls: b.drawn.length });
    if (b.history.length > 10) b.history.length = 10;
    save();
    applyAdminData();
    refresh();
    bingoSfx('win');
    toast('BINGO confirmado!', nick + ' ganhou ' + entry.label + '. Prêmio registrado em Meus Prêmios.', 'gold');
  }

  function resumeBingo() {
    var b = S.bingo;
    if (!b.pendingCheck) return;
    b.pendingCheck = null;
    b.status = 'running';
    b.nextBallAt = Date.now() + 2000;
    save();
    refresh();
    toast('Sorteio retomado', 'A conferência foi encerrada e o sorteio continua.', 'muted');
  }

  /* ---------- Controle do ADM ---------- */
  function bingoOpenEdition() {
    var b = S.bingo;
    if (b.status === 'open' || b.status === 'running' || b.status === 'paused') {
      toast('Já existe uma edição ativa', 'Encerre ou cancele a edição atual antes de abrir outra.', 'muted');
      return;
    }
    b.round = Math.max(1, Number(b.round) || 1) + 1;
    b.status = 'open';
    b.drawn = [];
    b.cards = {};
    b.checksUsed = {};
    b.pendingCheck = null;
    b.winner = null;
    b.nextBallAt = 0;
    b.animating = false;
    b.animBall = null;
    b.animUntil = 0;
    adminLog('Bingo: edição "' + b.edition.name + '" aberta (rodada ' + b.round + ').', 'INFO', 'neon');
    save();
    refresh();
    toast('Edição aberta!', 'Membros com conta aprovada já podem escolher a cartela.', 'gold');
  }

  function bingoStart() {
    var b = S.bingo;
    if (b.status !== 'open' && b.status !== 'paused') { toast('Abra uma edição primeiro', 'Use "Abrir edição" antes de iniciar o sorteio.', 'muted'); return; }
    if (!Object.keys(b.cards || {}).length) { toast('Nenhuma cartela inscrita', 'Aguarde os membros escolherem as cartelas.', 'gold'); return; }
    b.status = 'running';
    b.nextBallAt = Date.now() + 1200;
    adminLog('Bingo: sorteio iniciado na rodada ' + b.round + ' com ' + Object.keys(b.cards).length + ' cartela(s).', 'INFO', 'neon');
    save();
    refresh();
    bingoSfx('start');
    toast('Sorteio iniciado!', 'Boa sorte a todos os participantes.', 'gold');
  }

  function bingoSetMode(mode) {
    S.bingo.mode = mode === 'manual' ? 'manual' : 'auto';
    if (S.bingo.mode === 'auto' && S.bingo.status === 'running' && !S.bingo.animating) S.bingo.nextBallAt = Date.now() + 800;
    save();
    refresh();
    toast('Modo do sorteio', S.bingo.mode === 'auto' ? 'Automático (' + S.bingo.ballEvery + 's entre as bolas).' : 'Manual (o ADM clica em "Sortear próxima bola").', 'muted');
  }

  function bingoStop() {
    var b = S.bingo;
    if (b.status !== 'running' && b.status !== 'paused' && b.status !== 'open') return;
    b.status = 'finished';
    b.nextBallAt = 0;
    b.animating = false;
    b.pendingCheck = null;
    b.history.unshift({ round: b.round, edition: b.edition.name, prize: bingoPrizeLabel(b.edition), winner: b.winner || null, at: Date.now(), balls: b.drawn.length });
    if (b.history.length > 10) b.history.length = 10;
    adminLog('Bingo: rodada ' + b.round + ' encerrada pelo ADM.', 'INFO', 'neon');
    save();
    refresh();
    toast('Rodada encerrada', b.winner ? 'Ganhador: ' + b.winner + '.' : 'Sem ganhador nesta rodada.', 'muted');
  }

  function bingoCancelEdition() {
    var b = S.bingo;
    var refundTotal = 0;
    Object.keys(b.cards || {}).forEach(function (nick) {
      var c = b.cards[nick];
      if (!c || !c.paid) return;
      if (nick === bingoMyNick()) S.fg = round2(S.fg + c.paid);
      else {
        var cur = getMember(nick);
        var ov = Object.assign({}, S.adminData.members[nick] || {});
        ov.fg = round2(((cur && cur.fg) || 0) + c.paid);
        S.adminData.members[nick] = ov;
      }
      refundTotal = round2(refundTotal + c.paid);
    });
    b.status = 'idle';
    b.cards = {};
    b.pendingCheck = null;
    b.winner = null;
    b.drawn = [];
    b.animating = false;
    b.animBall = null;
    b.nextBallAt = 0;
    if (refundTotal > 0) addLedger('sorteio', 'Reembolso do Bingo cancelado', refundTotal, 'fg');
    adminLog('Bingo: edição cancelada' + (refundTotal ? ' • ' + fmt(refundTotal) + ' FG reembolsados' : '') + '.', 'WARN', 'gold');
    save();
    applyAdminData();
    refresh();
    toast('Edição cancelada', refundTotal > 0 ? fmt(refundTotal) + ' FG devolvidos aos participantes.' : 'Nenhuma cartela paga para reembolsar.', 'muted');
  }

  function deleteBingoHistory(index) {
    var b = S.bingo;
    if (!Array.isArray(b.history) || !b.history[index]) return;
    var item = b.history[index];
    confirmModal({
      title: 'Excluir bingo anterior?',
      eyebrow: 'Histórico do Bingo',
      icon: 'trash',
      confirmLabel: 'Excluir do histórico',
      body: '<p>O registro da <strong>rodada ' + esc(item.round) + '</strong> (' + esc(item.edition || 'Bingo') + ' • ' + esc(item.winner || 'sem ganhador') + ') será apagado do histórico.</p>' +
        '<p class="txt-sm muted">Prêmios e FG já entregues não são afetados.</p>',
      onConfirm: function () {
        b.history.splice(index, 1);
        save();
        refresh();
        toast('Bingo excluído do histórico', 'Rodada ' + item.round + ' removida.', 'muted');
      }
    });
  }

  function clearBingoHistory() {
    var b = S.bingo;
    if (!Array.isArray(b.history) || !b.history.length) return;
    var n = b.history.length;
    confirmModal({
      title: 'Limpar todo o histórico?',
      eyebrow: 'Histórico do Bingo',
      icon: 'trash',
      tone: 'gold',
      confirmLabel: 'Limpar histórico',
      body: '<p>Todos os <strong>' + n + ' registros</strong> de bingos anteriores serão apagados.</p>' +
        '<p class="txt-sm muted">Prêmios e FG já entregues não são afetados.</p>',
      onConfirm: function () {
        b.history = [];
        save();
        refresh();
        toast('Histórico limpo', n + ' registro(s) removido(s).', 'muted');
      }
    });
  }

  function submitAdminBingo(form) {
    var fd = new FormData(form);
    var b = S.bingo;
    var name = String(fd.get('name') || '').trim().slice(0, 40) || 'Bingo FANATIC';
    var type = ['fg', 'spins', 'reet', 'other'].indexOf(String(fd.get('prizeType'))) !== -1 ? String(fd.get('prizeType')) : 'fg';
    b.edition = {
      name: name,
      prizeType: type,
      prizeQty: Math.max(0, Math.round(parseFloat(fd.get('prizeQty')) || 0)),
      prizeLabel: String(fd.get('prizeLabel') || '').trim().slice(0, 60),
      paid: String(fd.get('paid')) === 'true',
      cardPrice: Math.max(0, Math.round(parseFloat(fd.get('cardPrice')) || 0))
    };
    var every = Math.round(parseFloat(fd.get('ballEvery')));
    b.ballEvery = [3, 5, 10].indexOf(every) !== -1 ? every : 5;
    b.mode = String(fd.get('mode')) === 'manual' ? 'manual' : 'auto';
    b.allowed = fd.getAll('allowed').map(String);
    adminLog('Bingo configurado: "' + name + '" • prêmio ' + bingoPrizeLabel(b.edition) + ' • ' + (b.edition.paid ? 'cartela ' + fmt(b.edition.cardPrice) + ' FG' : 'grátis') + '.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Configuração salva!', b.edition.name + ' • ' + bingoPrizeLabel(b.edition) + ' • ' + (b.edition.paid ? 'cartela ' + fmt(b.edition.cardPrice) + ' FG' : 'participação grátis') + '.', 'neon');
  }


  function claimMission(id, scope) {
    if (!isLoggedIn()) { toast('Entre para continuar', 'Faça login para resgatar missões.', 'gold'); return; }
    var board = H.missionBoard ? H.missionBoard(S) : null;
    if (!board) return;
    var list = scope === 'weekly' ? board.weekly : board.daily;
    var m = list.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    if (m.claimed) { toast('Recompensa já resgatada', 'Volte no próximo período e cumpra novas missões.', 'muted'); return; }
    if (!m.reached) { toast('Missão em andamento', 'Progresso: ' + m.progress + '/' + m.target + '.', 'gold'); return; }
    var ms = S.missions || (S.missions = {});
    if (scope === 'weekly') {
      if (!ms.weekly || ms.weekly.week !== board.week) ms.weekly = { week: board.week, claimed: [] };
      if (ms.weekly.claimed.indexOf(id) !== -1) return;
      ms.weekly.claimed.push(id);
    } else {
      if (!ms.daily || ms.daily.day !== board.day) ms.daily = { day: board.day, claimed: [] };
      if (ms.daily.claimed.indexOf(id) !== -1) return;
      ms.daily.claimed.push(id);
    }
    var reward = Number(m.reward) || 0;
    if (reward > 0) {
      S.fg = round2((Number(S.fg) || 0) + reward);
      addLedger('missao', 'Missão concluída: ' + m.label, reward, 'fg');
    }
    save();
    applyAdminData();
    refresh();
    if (reward > 0) toast('Missão concluída!', '+' + fmt(reward) + ' FG creditados na sua conta.', 'gold');
    else toast('Missão concluída!', m.label, 'neon');
  }

  function openOnboardingTour() {
    if (S.session && S.session.nick) {
      S.onboarding = S.onboarding || { tourSeen: false, dismissed: false };
      S.onboarding.tourSeen = true;
      save();
    }
    var cards = [
      { icon: 'scan', title: '1. Envie o print', text: 'Na aba Temporada, envie a foto do placar final da partida. A IA lê mapa, resultado, jogadores e K/D/A.' },
      { icon: 'target', title: '2. Pontue por colocação', text: 'Cada jogador FANATIC no placar recebe pontos conforme a posição e o resultado (vitória ou derrota).' },
      { icon: 'gift', title: '3. Ganhe FG e giros', text: 'Vitórias liberam FANATIC GOLD automaticamente e a cada 25 vitórias você ganha 1 giro na roleta.' },
      { icon: 'trophy', title: '4. Suba no ranking', text: 'Acumule pontos na temporada, resgate o bônus diário, cumpra missões e conquiste premiações exclusivas.' }
    ];
    openModal({
      title: 'Como funciona a arena',
      eyebrow: 'Guia rápido FANATIC',
      icon: 'flame',
      size: 'lg',
      body: '<div class="tour-grid">' + cards.map(function (x) {
        return '<div class="tour-card"><span class="tour-card__icon">' + icon(x.icon) + '</span><div><strong>' + esc(x.title) + '</strong><p>' + esc(x.text) + '</p></div></div>';
      }).join('') + '</div>',
      foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Entendi</button>' +
        '<a class="btn btn--primary" href="#/temporada" data-action="close-modal">' + icon('upload') + 'Enviar print</a>'
    });
  }

  /* ---------- Curtidas no histórico do jogador (4 emojis, compartilhadas) ---------- */
  var MEMBER_REACTIONS = [
    { id: 'heart', emoji: '❤️', label: 'Curtir' },
    { id: 'laugh', emoji: '😂', label: 'Rir' },
    { id: 'fire', emoji: '🔥', label: 'Top' },
    { id: 'clap', emoji: '👏', label: 'Aplaudir' }
  ];
  function reactionKey(v) {
    var s = String(v == null ? '' : v).trim();
    try { s = s.normalize('NFKC'); } catch (e) { /* navegador antigo */ }
    return s.toLowerCase();
  }
  function memberReactionCounts(nick) {
    var out = {};
    MEMBER_REACTIONS.forEach(function (r) { out[r.id] = 0; });
    var byVoter = (S.reactions && typeof S.reactions === 'object' && !Array.isArray(S.reactions)) ? S.reactions[reactionKey(nick)] : null;
    if (!byVoter || typeof byVoter !== 'object') return out;
    Object.keys(byVoter).forEach(function (voter) {
      var counts = byVoter[voter] || {};
      MEMBER_REACTIONS.forEach(function (r) {
        out[r.id] += Math.max(0, Math.round(Number(counts[r.id]) || 0));
      });
    });
    return out;
  }
  function memberReactionHtml(nick) {
    var counts = memberReactionCounts(nick);
    return '<div class="mh-reactions" data-mh-reactions="' + esc(nick) + '" role="group" aria-label="Curtidas de ' + esc(nick) + '">' +
      MEMBER_REACTIONS.map(function (r) {
        return '<button class="mh-reaction" type="button" data-action="react-member" data-nick="' + esc(nick) + '" data-emoji="' + r.id + '" aria-label="' + esc(r.label + ' com ' + r.emoji) + '" title="' + esc(r.label) + '">' +
          '<span class="mh-reaction__em" aria-hidden="true">' + r.emoji + '</span>' +
          '<span class="mh-reaction__n" data-reaction-count="' + r.id + '">' + counts[r.id] + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  }
  function refreshReactionWidgets(nick) {
    var nodes = document.querySelectorAll('[data-mh-reactions]');
    var key = nick ? reactionKey(nick) : null;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var nodeNick = node.getAttribute('data-mh-reactions') || '';
      if (key && reactionKey(nodeNick) !== key) continue;
      var counts = memberReactionCounts(nodeNick);
      MEMBER_REACTIONS.forEach(function (r) {
        var el = node.querySelector('[data-reaction-count="' + r.id + '"]');
        if (el) el.textContent = counts[r.id];
      });
    }
  }
  function mergeReactionMaps(a, b) {
    var out = {};
    function add(src) {
      if (!src || typeof src !== 'object' || Array.isArray(src)) return;
      Object.keys(src).forEach(function (t) {
        var tKey = reactionKey(t);
        var tv = src[t];
        if (!tKey || !tv || typeof tv !== 'object' || Array.isArray(tv)) return;
        Object.keys(tv).forEach(function (v) {
          var vKey = reactionKey(v);
          var counts = tv[v];
          if (!vKey || !counts || typeof counts !== 'object' || Array.isArray(counts)) return;
          var vo = out[tKey] && out[tKey][vKey];
          MEMBER_REACTIONS.forEach(function (r) {
            var n = Math.max(0, Math.min(9999, Math.round(Number(counts[r.id]) || 0)));
            if (n <= 0) return;
            if (!out[tKey]) out[tKey] = {};
            if (!vo) vo = out[tKey][vKey] = {};
            if (n > (Number(vo[r.id]) || 0)) vo[r.id] = n;
          });
        });
      });
    }
    add(a);
    add(b);
    return out;
  }
  function absorbSharedReactions(serverReactions) {
    if (!serverReactions || typeof serverReactions !== 'object' || Array.isArray(serverReactions)) return false;
    var before = JSON.stringify(S.reactions || {});
    var merged = mergeReactionMaps(S.reactions, serverReactions);
    if (JSON.stringify(merged) === before) return false;
    S.reactions = merged;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); } catch (e) { /* cota cheia */ }
    refreshReactionWidgets();
    return true;
  }
  function reactToMember(nick, emojiId) {
    if (!requireLogin('curtir o jogador')) return;
    nick = String(nick || '').trim();
    var type = MEMBER_REACTIONS.filter(function (r) { return r.id === emojiId; })[0];
    if (!nick || !type) return;
    var targetKey = reactionKey(nick), voterKey = reactionKey(S.session && S.session.nick);
    if (!targetKey || !voterKey) return;
    if (!S.reactions || typeof S.reactions !== 'object' || Array.isArray(S.reactions)) S.reactions = {};
    var byVoter = S.reactions[targetKey];
    if (!byVoter || typeof byVoter !== 'object' || Array.isArray(byVoter)) byVoter = S.reactions[targetKey] = {};
    var mine = byVoter[voterKey];
    if (!mine || typeof mine !== 'object' || Array.isArray(mine)) mine = byVoter[voterKey] = {};
    mine[type.id] = Math.min(9999, Math.max(0, Math.round(Number(mine[type.id]) || 0)) + 1);
    save();
    refreshReactionWidgets(nick);
  }

  var celebrationTimer = null;
  function sameStringList(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (String(a[i]) !== String(b[i])) return false;
    return true;
  }
  function checkCelebrations() {
    if (!isLoggedIn()) return;
    try {
      var key = 'fanaticArenaV2.celebrated.' + SELF_NICK;
      var seen = null;
      try { seen = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
      var rank = D.user && D.user.rank ? Number(D.user.rank) : null;
      var pts = D.user ? Number(D.user.points) || 0 : 0;
      var approvedIds = (S.matchPrints || []).filter(function (m) {
        return m && m.status === 'approved' && (((m.awards || []).some(function (a) { return a && a.nick === SELF_NICK; })) || (m.owner || '') === SELF_NICK);
      }).map(function (m) { return m.id; }).filter(Boolean);
      // Lista de prints já comemorados fica na conta (sincroniza entre aparelhos)
      // para o aviso de "Print aprovado" não repetir a cada atualização do site.
      var hadAccountList = Array.isArray(S.celebratedPrints);
      if (!hadAccountList) {
        S.celebratedPrints = (seen && Array.isArray(seen.approved))
          ? seen.approved.filter(Boolean).slice()
          : approvedIds.slice();
      }
      if (!seen && !hadAccountList) {
        try { localStorage.setItem(key, JSON.stringify({ rank: rank, pts: pts, approved: approvedIds })); } catch (e2) {}
        save();
        return;
      }
      var readList = Array.isArray(S.readNotifications) ? S.readNotifications : [];
      var recentCutoff = Date.now() - 10 * 60 * 1000;
      var chosenPrintId = '';
      // Só avisa de aprovação RECENTE e ainda não lida. Aprovações antigas
      // (mesmo que a lista local esteja velha/cheia) nunca repetem o toast.
      var newIds = approvedIds.filter(function (id) {
        if (S.celebratedPrints.indexOf(id) !== -1) return false;
        if (readList.indexOf('n-print-ok-' + id) !== -1) return false;
        try { if (localStorage.getItem('fanaticArenaV2.printToast.' + SELF_NICK + '.' + id)) return false; } catch (eT) {}
        var pmF = (S.matchPrints || []).filter(function (m) { return m && m.id === id; })[0];
        var atF = pmF ? Number(pmF.approvedAt || pmF.reviewedAt || pmF.at) || 0 : 0;
        return atF >= recentCutoff;
      });
      var msg = null;
      if (newIds.length) {
        var newest = null, newestAt = -1;
        newIds.forEach(function (id) {
          var pm0 = (S.matchPrints || []).filter(function (m) { return m && m.id === id; })[0];
          var at0 = pm0 ? Number(pm0.approvedAt || pm0.reviewedAt || pm0.at) || 0 : 0;
          if (at0 > newestAt) { newestAt = at0; newest = pm0; chosenPrintId = id; }
        });
        var pm = newest || (S.matchPrints || []).filter(function (m) { return m.id === newIds[0]; })[0];
        var f = (pm && pm.analysis && pm.analysis.fields) || {};
        var myA = pm ? (pm.awards || []).filter(function (a) { return a && a.nick === SELF_NICK; })[0] : null;
        var fgTxt = myA && Number(myA.fg) > 0 ? ' • +' + fmt(myA.fg) + ' FG' : '';
        msg = { title: 'Print aprovado!', text: (f.map ? f.map + ' • ' : '') + 'Sua partida foi aprovada' + fgTxt + '.', tone: 'gold' };
      } else if (seen && rank && seen.rank && rank < seen.rank) {
        msg = { title: 'Você subiu no ranking!', text: 'Agora você está em #' + rank + ' lugar. Continue assim!', tone: 'gold' };
      } else if (seen && pts > (Number(seen.pts) || 0)) {
        msg = { title: 'Pontos atualizados!', text: '+' + fmt(pts - (Number(seen.pts) || 0)) + ' pontos na temporada.', tone: 'neon' };
      }
      if (!sameStringList(S.celebratedPrints, approvedIds)) {
        S.celebratedPrints = approvedIds.slice(-250);
        save();
      }
      try { localStorage.setItem(key, JSON.stringify({ rank: rank, pts: pts, approved: approvedIds })); } catch (e3) {}
      if (msg) {
        if (chosenPrintId) {
          try { localStorage.setItem('fanaticArenaV2.printToast.' + SELF_NICK + '.' + chosenPrintId, '1'); } catch (eToastKey) {}
        }
        if (celebrationTimer) clearTimeout(celebrationTimer);
        celebrationTimer = setTimeout(function () { celebrationTimer = null; try { toast(msg.title, msg.text, msg.tone); } catch (e4) {} }, 450);
      }
    } catch (e) {}
  }

function openPrintImageModal(id) {
    var m = (S.matchPrints || []).filter(function (x) { return x && x.id === id; })[0];
    var img = m && (m.preview || m.image || m.thumb);
    if (!m) return;
    if (!img && !(m.hasThumb)) return;
    var f = (m.analysis && m.analysis.fields) || {};
    var title = f.map ? f.map : 'Print da partida';
    if (f.scoreFanatic != null && f.scoreEnemy != null) title += ' ' + f.scoreFanatic + 'x' + f.scoreEnemy;
    openModal({
      title: esc(title),
      eyebrow: 'Print enviado',
      icon: 'image',
      size: 'xl',
      body: '<div class="mh-print-view"><img src="' + esc(img || '') + '" alt="Print da partida" style="width:100%;height:auto;border-radius:10px;display:block;image-rendering:auto"' + (img ? '' : ' data-print-thumb="' + esc(m.id) + '"') + '></div>'
    });
    hydratePrintThumbImgs();
  }


  function fmtDateTime(ts) {
    var d = new Date(Number(ts) || Date.now());
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function openMemberHistory(nick) {
    nick = String(nick || '').trim();
    if (!nick) return;
    var member = (D.members || []).filter(function (m) { return m.nick === nick; })[0] || null;
    var dir = (typeof D.findPlayer === 'function' ? D.findPlayer(nick) : null) || {};
    var pet = (D.petsEnabled === false) ? '' : ((member && member.pet) || (D.mascots && D.mascots[accountKey(nick)]) || '');
    var initials = (member && member.initials) || (nick.slice(0,2).toUpperCase());
    var tone = (member && member.tone) || 'green';
    var photo = (member && member.photo) || '';
    var points = member ? (Number(member.points) || 0) : 0;
    var wins = member ? (Number(member.wins) || 0) : 0;
    var losses = member ? (Number(member.losses) || 0) : 0;
    var kills = member ? (Number(member.kills) || 0) : 0;
    var matchesCount = wins + losses;
    var fg = member ? (Number(member.fg) || 0) : 0;
    var rankRow = (D.ranking || []).filter(function (r) { return r.nick === nick; })[0];
    var rank = rankRow ? rankRow.rank : ((member && member.rank) || '-');
    var role = (member && member.role) || dir.tag || 'Membro';

    function printNick(p) { return (p && (p.matchedNick || p.nick || p.name)) || ''; }
    function printPlayers(m) { return (m.analysis && m.analysis.players) || m.players || []; }
    var approved = (S.matchPrints || []).filter(function (m) {
      if (!m || m.status !== 'approved') return false;
      if ((m.owner || '') === nick) return true;
      if (printPlayers(m).some(function (p) { return printNick(p) === nick; })) return true;
      return (m.awards || []).some(function (a) { return a && a.nick === nick; });
    }).sort(function (a,b){ return (b.approvedAt||b.at||0)-(a.approvedAt||a.at||0); });

    var posCounts = {1:0,2:0,3:0,4:0,5:0,6:0,7:0,8:0};
    var mapStats = {};
    var streak = 0, streakRes = '';
    approved.forEach(function (m) {
      var pls = printPlayers(m);
      var me = pls.filter(function (p) { return printNick(p) === nick; })[0];
      if (me && me.order >= 1 && me.order <= 8) posCounts[me.order]++;
      var inMatch = !!me || m.owner === nick || (m.awards || []).some(function (a) { return a && a.nick === nick; });
      if (!inMatch) return;
      var f = (m.analysis && m.analysis.fields) || {};
      var res = f.result === 'win' ? 'win' : (f.result === 'loss' ? 'loss' : '');
      if (f.map) {
        var mo = mapStats[f.map] || (mapStats[f.map] = { map: f.map, matches: 0, wins: 0 });
        mo.matches++;
        if (res === 'win') mo.wins++;
      }
      if (res) {
        if (!streakRes) streakRes = res;
        if (res === streakRes) streak++;
      }
    });
    var winRate = matchesCount ? Math.round((wins / matchesCount) * 100) : 0;
    var memberBadges = [];
    if (/FNTC|FANATIC/i.test(nick)) memberBadges.push({ label: 'Membro FNTC', icon: 'shield-check', tone: 'gold' });
    if (rankRow && rankRow.rank === 1) memberBadges.push({ label: 'Top 1 da temporada', icon: 'crown', tone: 'gold' });
    else if (rankRow && rankRow.rank <= 3) memberBadges.push({ label: 'Top 3 da temporada', icon: 'medal', tone: 'gold' });
    if (wins >= 10) memberBadges.push({ label: '10+ vitórias', icon: 'trophy', tone: '' });
    if (wins >= 50) memberBadges.push({ label: '50+ vitórias', icon: 'trophy', tone: 'gold' });
    if (kills >= 100) memberBadges.push({ label: '100+ abates', icon: 'target', tone: '' });
    if (streak >= 3) memberBadges.push({ label: 'Sequência de ' + streak + (streakRes === 'win' ? ' vitórias' : ' derrotas'), icon: 'flame', tone: 'gold' });
    var bestMap = Object.keys(mapStats).map(function (k) { return mapStats[k]; })
      .sort(function (a, b) { return (b.wins - a.wins) || (b.matches - a.matches) || String(a.map).localeCompare(String(b.map), 'pt-BR'); })[0];
    var aboveRow = (rankRow && rankRow.rank > 1) ? (D.ranking || []).filter(function (r) { return r.rank === rankRow.rank - 1; })[0] : null;
    var gapAbove = (aboveRow && rankRow) ? Math.max(0, (Number(aboveRow.points) || 0) - (Number(rankRow.points) || 0)) : null;

    var posCards = [1,2,3,4,5,6,7,8].map(function (p) {
      return '<div class="mh-pos"><span class="mh-pos__n">' + p + 'º</span><span class="mh-pos__v">' + posCounts[p] + '</span></div>';
    }).join('');

    var rows = approved.slice(0, 30).map(function (m) {
      var f = (m.analysis && m.analysis.fields) || {};
      var map = f.map || m.map || 'Partida';
      var awards = (m.awards || []).filter(function (x) { return x && x.nick === nick; });
      var pts = 0, fgGain = 0, doubled = false, ptsBase = 0;
      awards.forEach(function (x) {
        var p = (x.pts != null ? x.pts : (x.points != null ? x.points : (x.type === 'points' ? x.amount : null)));
        var g = (x.fg != null ? x.fg : (x.fgAmount != null ? x.fgAmount : (x.type === 'fg' ? x.amount : null)));
        if (p != null) pts += Number(p) || 0;
        if (g != null) fgGain += Number(g) || 0;
        if (x.doubled) doubled = true;
        if (x.ptsBase != null) ptsBase += Number(x.ptsBase) || 0;
      });
      if (!awards.length) {
        var isWin = (f.result || m.result) === 'win';
        pts = isWin ? 2 : 1;
        ptsBase = pts;
      }
      var score = (f.scoreFanatic != null && f.scoreEnemy != null) ? (f.scoreFanatic + 'x' + f.scoreEnemy) : (m.scoreFanatic != null && m.scoreEnemy != null ? (m.scoreFanatic + 'x' + m.scoreEnemy) : '-');
      var when = fmtDateTime(m.approvedAt || m.at);
      var isWinRes = (f.result || m.result) === 'win';
      var isLossRes = (f.result || m.result) === 'loss';
      var result = isWinRes ? 'Vitória' : (isLossRes ? 'Derrota' : 'Partida');
      var resCls = isWinRes ? 'is-win' : (isLossRes ? 'is-loss' : '');
      return '<div class="mh-match' + (doubled ? ' mh-match--boost' : '') + '">' +
        '<div class="mh-match__top">' +
          '<div class="mh-match__main">' +
            '<div class="mh-match__title">' + esc(map) + ' <span class="mh-match__score">' + esc(String(score)) + '</span></div>' +
            '<div class="mh-match__meta">' + when + ' <span class="mh-match__dot">•</span> por ' + esc(m.owner || '-') + '</div>' +
          '</div>' +
          '<span class="mh-result ' + resCls + '">' + result + '</span>' +
        '</div>' +
        (doubled ? '<div class="mh-boost"><span class="mh-boost__icon">⚡</span><span class="mh-boost__text"><strong>Pontos e FG em dobro</strong><small>Item em dobro ativo nesta partida' + (ptsBase ? ' • base ' + U.fmt(ptsBase) + ' pts x2' : '') + '</small></span></div>' : '') +
        '<div class="mh-match__bottom">' +
          '<div class="mh-match__rewards">' +
            '<span class="mh-reward mh-reward--pts"><small>Pontos</small><strong>+' + U.fmt(pts) + '</strong></span>' +
            '<span class="mh-reward mh-reward--fg"><small>FG</small><strong>+' + U.fmt(fgGain) + '</strong></span>' +
          '</div>' +
          ((m.thumb || m.hasThumb) ? '<button class="btn btn--secondary btn--sm" type="button" data-action="view-print-image" data-id="' + esc(m.id) + '">' + icon('image') + 'Ver print</button>' : '') +
((isMaster() || canAccessAux()) ? '<button class="btn btn--primary btn--sm" type="button" data-action="correct-print" data-id="' + esc(m.id) + '" title="Reabrir e corrigir esta partida aprovada">' + icon('settings') + 'Corrigir</button>' : '') +
        '</div>' +
      '</div>';
        }).join('');

    var body = '' +
      '<div class="mh-hero">' +
        U.avatar(initials, tone, { size: 62, ring: 'gold', photo: photo }) +
        (pet ? U.petMarkup(pet, { size: 110, owner: nick, cls: 'mh-hero__pet' }) : '') +
        '<div class="mh-hero__meta">' +
          '<div class="mh-hero__name">' + (member ? U.memberPrefixIcons(member, { size: 24 }) : '') + '<span>' + esc(nick) + '</span></div>' +
          '<div class="mh-hero__sub">' + esc(role) + ' • #' + esc(String(rank)) + ' no ranking</div>' +
        '</div>' +
        memberReactionHtml(nick) +
      '</div>' +
      (memberBadges.length ? '<div class="mh-badges">' + memberBadges.map(function (b) {
        return '<span class="mh-badge' + (b.tone === 'gold' ? ' mh-badge--gold' : '') + '">' + icon(b.icon) + esc(b.label) + '</span>';
      }).join('') + '</div>' : '') +
      '<div class="mh-stats">' +
        '<div class="mh-stat"><span class="mh-stat__v gold-value">' + U.fmt(points) + '</span><span class="mh-stat__l">Pontos</span></div>' +
        '<div class="mh-stat"><span class="mh-stat__v">' + U.fmt(fg) + '</span><span class="mh-stat__l">CFs</span></div>' +
        '<div class="mh-stat"><span class="mh-stat__v rank-win">' + U.fmt(wins) + '</span><span class="mh-stat__l">Vitórias</span></div>' +
        '<div class="mh-stat"><span class="mh-stat__v rank-loss">' + U.fmt(losses) + '</span><span class="mh-stat__l">Derrotas</span></div>' +
        '<div class="mh-stat"><span class="mh-stat__v">' + U.fmt(matchesCount) + '</span><span class="mh-stat__l">Partidas</span></div>' +
        '<div class="mh-stat"><span class="mh-stat__v">' + U.fmt(kills) + '</span><span class="mh-stat__l">Abates</span></div>' +
      '</div>' +
      '<div class="mh-summary">' +
        '<span class="mh-pill">' + icon('target') + 'Aproveitamento <strong>' + winRate + '%</strong></span>' +
        (streak > 0 ? '<span class="mh-pill ' + (streakRes === 'win' ? 'is-win' : 'is-loss') + '">' + icon('flame') + 'Sequência de <strong>' + streak + (streakRes === 'win' ? ' vitória' : ' derrota') + (streak > 1 ? 's' : '') + '</strong></span>' : '') +
        (bestMap ? '<span class="mh-pill">' + icon('map-pin') + 'Melhor mapa <strong>' + esc(bestMap.map) + '</strong></span>' : '') +
      '</div>' +
      (rankRow ? (aboveRow && gapAbove != null
        ? '<div class="mh-goal"><div class="progress-head"><span>Distância para o #' + aboveRow.rank + ' (' + esc(aboveRow.nick) + ')</span><strong>' + U.fmt(gapAbove) + ' pts</strong></div>' + U.progress(Math.max(4, Math.min(100, ((Number(rankRow.points) || 0) / Math.max(1, Number(aboveRow.points) || 1)) * 100)), { sm: true }) + '</div>'
        : '<div class="mh-goal mh-goal--top">' + icon('crown') + '<span>Você está no topo do ranking da temporada!</span></div>') : '') +
      '<div class="mh-block"><div class="mh-block__title">' + icon('target') + 'Posições nas partidas</div><div class="mh-pos-grid">' + posCards + '</div></div>' +
      '<div class="mh-block"><div class="mh-block__title">' + icon('swords') + 'Partidas aprovadas</div>' +
        (rows ? '<div class="mh-matches">' + rows + '</div>' : '<div class="empty">' + icon('scan') + '<strong>Nenhuma partida aprovada</strong><span>Quando este membro aparecer em prints aprovados, o histórico aparece aqui.</span></div>') +
      '</div>';

    openModal({
      title: esc(nick),
      eyebrow: 'Histórico do jogador • Temporada',
      icon: 'user',
      size: 'lg',
      body: body
    });
  }
  function openMapModal(name) {
    name = String(name || '').trim();
    if (!name) return;
    var stats = (H.mapSummary ? H.mapSummary(S) : []).filter(function (x) { return x.map === name; })[0];
    if (!stats) stats = { map: name, matches: 0, wins: 0, losses: 0, top: null, rows: [] };
    openModal({
      title: esc(name),
      eyebrow: 'Mapas • ranking individual',
      icon: 'map-pin',
      size: 'lg',
      body: H.mapDetailHtml ? H.mapDetailHtml(stats) : '<div class="empty">Sem dados para este mapa.</div>'
    });
  }

  /* ==========================================================================
     CARTEIRA DO AUXILIAR
     Cada auxiliar recebe 100 FG + 100 giros para distribuir aos membros que
     recrutou. Não pode usar na própria conta. Renova +100 a cada 30 dias.
     Tudo registrado no log do ADM.
     ========================================================================== */
  var AUX_REFRESH_MS = 30 * DAY;
  var AUX_START_FG = 100;
  var AUX_START_SPINS = 100;
  // Limite que cada auxiliar pode enviar a um mesmo membro (total acumulado).
  var AUX_MEMBER_MAX_FG = 10;
  var AUX_MEMBER_MAX_SPINS = 10;

  function auxNickKey(n) { return String(n || '').normalize('NFKC').trim().toLowerCase(); }
  function auxGivenTo(from, to) {
    var mine = (S.auxGiven && S.auxGiven[auxNickKey(from)]) || {};
    var g = mine[auxNickKey(to)] || {};
    return { fg: Math.max(0, Number(g.fg) || 0), spins: Math.max(0, Number(g.spins) || 0) };
  }
  function addAuxGiven(from, to, fg, spins) {
    if (!S.auxGiven || typeof S.auxGiven !== 'object') S.auxGiven = {};
    var f = auxNickKey(from), t = auxNickKey(to);
    if (!S.auxGiven[f] || typeof S.auxGiven[f] !== 'object') S.auxGiven[f] = {};
    var cur = S.auxGiven[f][t] || { fg: 0, spins: 0 };
    cur.fg = Math.max(0, Math.round((Number(cur.fg) || 0) + (Number(fg) || 0)));
    cur.spins = Math.max(0, Math.round((Number(cur.spins) || 0) + (Number(spins) || 0)));
    S.auxGiven[f][t] = cur;
  }

  function refreshAuxWallets() {
    var changed = false;
    var now = Date.now();
    D.members.forEach(function (m) {
      if (m.role !== 'Auxiliar' && m.role !== 'Master') return;
      var w = S.auxWallets[m.nick];
      if (!w) {
        S.auxWallets[m.nick] = { fg: AUX_START_FG, spins: AUX_START_SPINS, at: now };
        changed = true;
      } else if (now - (Number(w.at) || 0) >= AUX_REFRESH_MS) {
        w.fg = Math.max(0, Number(w.fg) || 0) + AUX_START_FG;
        w.spins = Math.max(0, Number(w.spins) || 0) + AUX_START_SPINS;
        w.at = now;
        changed = true;
      }
    });
    if (changed) save();
  }

  function openAuxSendModal(target) {
    var me = getUser().nick;
    if (target === me) { toast('Não permitido', 'O auxiliar não pode usar o saldo de distribuição na própria conta.', 'gold'); return; }
    var wallet = S.auxWallets[me] || { fg: 0, spins: 0 };
    var m = getMember(target);
    // Com a API ligada o servidor valida o nick; sem API precisamos do membro local.
    if (!m && !apiEnabled()) { toast('Membro sem cadastro', 'Esta conta ainda não tem registro de membro para receber.', 'muted'); return; }
    var given = auxGivenTo(me, target);
    var remFg = Math.max(0, AUX_MEMBER_MAX_FG - given.fg);
    var remSpins = Math.max(0, AUX_MEMBER_MAX_SPINS - given.spins);
    var limitNote = '<div class="notice" style="margin-bottom:12px">' + icon('shield-check') + '<span>Limite por membro: até <strong>' + AUX_MEMBER_MAX_FG + ' FG</strong> e <strong>' + AUX_MEMBER_MAX_SPINS + ' giros</strong>. Já enviado para ' + esc(target) + ': ' + fmt(given.fg) + ' FG e ' + fmt(given.spins) + ' giro(s). Restam <strong class="gold-value">' + fmt(remFg) + ' FG</strong> e <strong class="gold-value">' + fmt(remSpins) + ' giro(s)</strong>.</span></div>';
    openModal({
      title: 'Enviar para o membro',
      eyebrow: 'Área do Auxiliar • ' + esc(target),
      icon: 'send',
      body: (remFg || remSpins)
        ? ('<form id="adminAuxSendForm" data-admin-form="auxsend" data-nick="' + esc(target) + '" novalidate>' +
          '<div class="notice" style="margin-bottom:12px">' + icon('info') + '<span>Saldo da sua carteira de auxiliar: <strong class="gold-value">' + fmt(wallet.fg) + ' FG</strong> e <strong class="gold-value">' + fmt(wallet.spins) + ' giros</strong>.</span></div>' +
          limitNote +
          '<div class="form-grid">' +
            adminField('FG para enviar (máx. ' + Math.min(remFg, Math.round(Number(wallet.fg) || 0)) + ')', '<input class="input" id="axFg" name="fg" type="number" min="0" max="' + remFg + '" step="1" inputmode="numeric" value="0" required>', { id: 'axFg' }) +
            adminField('Giros para enviar (máx. ' + Math.min(remSpins, Math.round(Number(wallet.spins) || 0)) + ')', '<input class="input" id="axSpins" name="spins" type="number" min="0" max="' + remSpins + '" step="1" inputmode="numeric" value="0" required>', { id: 'axSpins' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('shield-check') + '<span>A distribuição é registrada no log do ADM (quem enviou, para quem, quanto e quando).</span></div>' +
          adminFormFoot('Enviar ao membro', 'send') +
        '</form>')
        : (limitNote + '<div class="notice">' + icon('lock') + '<span>Limite atingido para este membro: ' + AUX_MEMBER_MAX_FG + ' FG e ' + AUX_MEMBER_MAX_SPINS + ' giros já foram enviados.</span></div>')
    });
  }

  function submitAuxSend(form) {
    if (!requireLogin('distribuir saldo')) return;
    var target = form.dataset.nick;
    var me = getUser().nick;
    if (target === me) { toast('Não permitido', 'Use outro membro: sua própria conta não recebe a distribuição.', 'gold'); return; }
    var wallet = S.auxWallets[me] || (S.auxWallets[me] = { fg: 0, spins: 0, at: Date.now() });
    var fd = new FormData(form);
    var fg = Math.max(0, Math.round(parseFloat(fd.get('fg')) || 0));
    var spins = Math.max(0, Math.round(parseFloat(fd.get('spins')) || 0));
    if (!fg && !spins) { toast('Informe um valor', 'Envie pelo menos FG ou giros.', 'gold'); return; }
    var given = auxGivenTo(me, target);
    var remFg = Math.max(0, AUX_MEMBER_MAX_FG - given.fg);
    var remSpins = Math.max(0, AUX_MEMBER_MAX_SPINS - given.spins);
    if (!remFg && !remSpins) {
      toast('Limite atingido', 'Você já enviou o máximo de ' + AUX_MEMBER_MAX_FG + ' FG e ' + AUX_MEMBER_MAX_SPINS + ' giros para ' + target + '.', 'gold');
      return;
    }
    if (fg > remFg || spins > remSpins) {
      toast('Limite por membro', 'Você ainda pode enviar até ' + fmt(remFg) + ' FG e ' + fmt(remSpins) + ' giro(s) para ' + target + '. O limite é de ' + AUX_MEMBER_MAX_FG + ' FG e ' + AUX_MEMBER_MAX_SPINS + ' giros por membro.', 'gold');
      return;
    }
    if (fg > wallet.fg || spins > wallet.spins) {
      toast('Saldo insuficiente', 'Sua carteira tem ' + fmt(wallet.fg) + ' FG e ' + fmt(wallet.spins) + ' giros.', 'gold');
      return;
    }
    var m = getMember(target);
    if (!m && !apiEnabled()) return;
    if (apiEnabled()) {
      window.FANATIC_API.auxSend(target, fg, spins).then(function (r) {
        if (r && r.wallet) S.auxWallets[me] = r.wallet;
        if (r && r.target) {
          var ovS = Object.assign({}, S.adminData.members[target] || {});
          ovS.fg = r.target.fg;
          ovS.bonusSpins = r.target.spins;
          S.adminData.members[target] = ovS;
        }
        addAuxGiven(me, target, fg, spins);
        S.auxGrants.unshift({ from: me, to: target, fg: fg, spins: spins, at: Date.now() });
        adminLog('Auxiliar ' + me + ' enviou ' + fmt(fg) + ' FG e ' + fmt(spins) + ' giro(s) para ' + target + '.', 'GOLD', 'gold');
        save();
        closeModal();
        applyAdminData();
        refresh();
        toast('Enviado!', (fg ? fmt(fg) + ' FG ' : '') + (spins ? fmt(spins) + ' giro(s) ' : '') + 'para ' + target + '.', 'gold');
      }).catch(function (e) {
        toast('Não foi possível enviar', e.message || 'Tente novamente.', 'gold');
      });
      return;
    }
    wallet.fg = Math.max(0, wallet.fg - fg);
    wallet.spins = Math.max(0, wallet.spins - spins);
    var ov = Object.assign({}, S.adminData.members[target] || {});
    ov.fg = round2((Number(m.fg) || 0) + fg);
    ov.bonusSpins = Math.round((Number(m.bonusSpins) || 0) + spins);
    S.adminData.members[target] = ov;
    addAuxGiven(me, target, fg, spins);
    S.auxGrants.unshift({ from: me, to: target, fg: fg, spins: spins, at: Date.now() });
    if (S.auxGrants.length > 60) S.auxGrants.length = 60;
    adminLog('Auxiliar ' + me + ' enviou ' + fmt(fg) + ' FG e ' + fmt(spins) + ' giro(s) para ' + target + '.', 'GOLD', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Enviado!', (fg ? fmt(fg) + ' FG ' : '') + (spins ? fmt(spins) + ' giro(s) ' : '') + 'para ' + target + '.', 'gold');
  }

  /* ADM: adicionar saldo à carteira de um auxiliar */
  function openAuxWalletModal(nick) {
    if (!requireLogin('gerenciar carteiras')) return;
    var w = S.auxWallets[nick] || { fg: 0, spins: 0 };
    openModal({
      title: 'Adicionar saldo ao auxiliar',
      eyebrow: 'Painel ADM • ' + esc(nick),
      icon: 'wallet',
      body:
        '<form id="adminAuxWalletForm" data-admin-form="auxwallet" data-nick="' + esc(nick) + '" novalidate>' +
          '<div class="notice" style="margin-bottom:12px">' + icon('info') + '<span>Carteira atual de <strong>' + esc(nick) + '</strong>: <strong class="gold-value">' + fmt(w.fg) + ' FG</strong> e <strong class="gold-value">' + fmt(w.spins) + ' giros</strong>.</span></div>' +
          '<div class="form-grid">' +
            adminField('FG a adicionar', '<input class="input" name="fg" type="number" min="0" step="1" inputmode="numeric" value="100" required>') +
            adminField('Giros a adicionar', '<input class="input" name="spins" type="number" min="0" step="1" inputmode="numeric" value="100" required>') +
          '</div>' +
          adminFormFoot('Adicionar à carteira', 'plus') +
        '</form>'
    });
  }

  function submitAuxWallet(form) {
    var nick = form.dataset.nick;
    var fd = new FormData(form);
    var fg = Math.max(0, Math.round(parseFloat(fd.get('fg')) || 0));
    var spins = Math.max(0, Math.round(parseFloat(fd.get('spins')) || 0));
    if (!fg && !spins) { toast('Informe um valor', 'Adicione FG e/ou giros.', 'gold'); return; }
    var w = S.auxWallets[nick] || (S.auxWallets[nick] = { fg: 0, spins: 0, at: Date.now() });
    w.fg = Math.max(0, Number(w.fg) || 0) + fg;
    w.spins = Math.max(0, Number(w.spins) || 0) + spins;
    adminLog('Carteira do auxiliar ' + nick + ' recebeu +' + fmt(fg) + ' FG e +' + fmt(spins) + ' giros pelo ADM.', 'GOLD', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Saldo adicionado!', nick + ' agora tem ' + fmt(w.fg) + ' FG e ' + fmt(w.spins) + ' giros.', 'gold');
  }

  /* ADM • Entregas: adiciona um prêmio à conta de um membro.
     FG/giros/mascotes são aplicados na conta do membro via fila compartilhada;
     REETFPS/PB Cash/outros ficam registrados em Meus prêmios. */
  function submitGrantPrize(form) {
    var fd = new FormData(form);
    var nickRaw = String(fd.get('nick') || '').trim();
    if (!nickRaw) { toast('Selecione o membro', 'Escolha quem receberá o prêmio.', 'gold'); return; }
    var m = getMember(nickRaw);
    if (!m) { toast('Membro não encontrado', 'Selecione um membro da lista.', 'gold'); return; }
    var type = String(fd.get('prizeType') || 'fg');
    var qtyRaw = parseFloat(fd.get('qty'));
    if (!isFinite(qtyRaw)) qtyRaw = 1;
    var qty = type === 'fg' ? round2(Math.max(0, qtyRaw)) : Math.max(0, Math.round(qtyRaw));
    var note = String(fd.get('note') || '').trim().slice(0, 120);
    var petId = cleanPetId(fd.get('petId'));
    var label = '', productId = '';
    if (type === 'fg') {
      if (qty <= 0) { toast('Valor inválido', 'Informe quantos FG serão adicionados.', 'gold'); return; }
      label = '+' + fmt(qty) + ' FG';
    } else if (type === 'spins') {
      if (qty <= 0) { toast('Quantidade inválida', 'Informe quantos giros bônus serão adicionados.', 'gold'); return; }
      label = '+' + fmt(qty) + ' giro' + (qty === 1 ? '' : 's') + ' bônus na Roleta';
    } else if (type === 'mascot') {
      if (D.petsEnabled === false) { toast('Mascotes 3D desativados', 'Os mascotes 3D foram desativados no site e na Loja.', 'gold'); return; }
      if (!petId) { toast('Selecione o mascote', 'Escolha qual mascote 3D será entregue.', 'gold'); return; }
      var prod = mascotProductByPetId(petId);
      if (!prod) { toast('Mascote indisponível', 'Não encontrei o cadastro deste mascote 3D.', 'gold'); return; }
      productId = prod.id;
      label = prod.name + ' (mascote 3D)';
      qty = 1;
    } else if (type === 'reet') {
      if (qty <= 0) qty = 1;
      label = 'REETFPS' + (qty > 1 ? ' (' + fmt(qty) + 'x)' : '');
    } else if (type === 'cash') {
      if (qty <= 0) qty = 1;
      label = 'PB Cash' + (qty > 1 ? ' (' + fmt(qty) + 'x)' : '');
    } else {
      type = 'other';
      if (qty <= 0) qty = 1;
      if (!note) { toast('Descreva o prêmio', 'Informe qual é o outro prêmio ou observação.', 'gold'); return; }
      label = note;
      note = '';
    }
    var grant = {
      id: makePrizeId(),
      type: type,
      qty: qty,
      label: label,
      note: note,
      petId: type === 'mascot' ? petId : '',
      productId: productId,
      source: 'Premiação do ADM',
      by: SELF_NICK,
      at: Date.now()
    };
    var describe = label + (note ? ' (' + note + ')' : '');
    if (m.nick === SELF_NICK) {
      applyPrizeGrantToSelf(grant);
      adminLog('Prêmio do ADM para você: ' + describe + '.', 'GOLD', 'gold');
      save();
      applyAdminData();
      refresh();
      toast('Prêmio adicionado à sua conta!', describe + ' • confira em Meus prêmios.', 'gold');
      return;
    }
    var ovKey = m.nick;
    if (!Object.prototype.hasOwnProperty.call(S.adminData.members, ovKey)) {
      var ovNk = nickKeyOf(m.nick);
      Object.keys(S.adminData.members).forEach(function (k) {
        if (ovKey === m.nick && nickKeyOf(k) === ovNk) ovKey = k;
      });
    }
    var ov = Object.assign({}, S.adminData.members[ovKey] || {});
    ov.nick = ov.nick || m.nick;
    ov.prizeQueue = Array.isArray(ov.prizeQueue) ? ov.prizeQueue.slice() : [];
    ov.prizeQueue.push(grant);
    if (ov.prizeQueue.length > 60) ov.prizeQueue = ov.prizeQueue.slice(-60);
    if (type === 'fg') ov.fg = round2((Number(m.fg) || 0) + qty);
    if (type === 'spins') ov.bonusSpins = Math.max(0, Math.round((Number(m.bonusSpins) || 0) + qty));
    S.adminData.members[ovKey] = ov;
    adminLog('Prêmio do ADM para ' + m.nick + ': ' + describe + '.', 'GOLD', 'gold');
    save();
    applyAdminData();
    refresh();
    toast('Prêmio adicionado!', m.nick + ' receberá: ' + describe + '. O crédito entra na conta quando o membro abrir o site ou no próximo poll.', 'gold');
  }

  /* ADM: premiar um ou vários membros com FG, giros ou outro item */
  function submitPrizeDist(form) {
    var fd = new FormData(form);
    var nicks = fd.getAll('target').map(String);
    if (!nicks.length) { toast('Selecione os membros', 'Marque pelo menos um membro.', 'gold'); return; }
    var fg = Math.max(0, round2(parseFloat(fd.get('fg')) || 0));
    var spins = Math.max(0, Math.round(parseFloat(fd.get('spins')) || 0));
    var item = String(fd.get('item') || '').trim().slice(0, 60);
    if (!fg && !spins && !item) { toast('Informe a premiação', 'Adicione FG, giros ou descreva o item.', 'gold'); return; }
    nicks.forEach(function (nick) {
      var m = getMember(nick);
      if (!m) return;
      if (nick === SELF_NICK) {
        S.fg = round2(S.fg + fg);
        S.bonusSpins = Math.round(Number(S.bonusSpins) || 0) + spins;
        if (item) {
          S.myPrizes = S.myPrizes || [];
          S.myPrizes.unshift({ id: 'pr' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10), type: 'other', label: item, source: 'Premiação do ADM', delivered: false, at: Date.now() });
        }
      } else {
        var ov = Object.assign({}, S.adminData.members[nick] || {});
        ov.fg = round2((Number(m.fg) || 0) + fg);
        ov.bonusSpins = Math.round((Number(m.bonusSpins) || 0) + spins);
        if (item) ov.prizeNote = item;
        ov.prizeQueue = Array.isArray(ov.prizeQueue) ? ov.prizeQueue.slice() : [];
        var atDist = Date.now();
        if (fg > 0) {
          ov.prizeQueue.push({ id: makePrizeId(), type: 'fg', qty: fg, label: '+' + fmt(fg) + ' FG', source: 'Premiação do ADM', by: SELF_NICK, at: atDist });
        }
        if (spins > 0) {
          ov.prizeQueue.push({ id: makePrizeId(), type: 'spins', qty: spins, label: '+' + fmt(spins) + ' giro' + (spins === 1 ? '' : 's') + ' bônus na Roleta', source: 'Premiação do ADM', by: SELF_NICK, at: atDist });
        }
        if (item) {
          ov.prizeQueue.push({ id: makePrizeId(), type: 'other', qty: 1, label: item, source: 'Premiação do ADM', by: SELF_NICK, at: atDist });
        }
        if (ov.prizeQueue.length > 60) ov.prizeQueue = ov.prizeQueue.slice(-60);
        S.adminData.members[nick] = ov;
      }
    });
    adminLog('Premiação do ADM: ' + (fg ? fmt(fg) + ' FG ' : '') + (spins ? fmt(spins) + ' giros ' : '') + (item ? '[' + item + '] ' : '') + 'para ' + nicks.join(', ') + '.', 'GOLD', 'gold');
    save();
    applyAdminData();
    refresh();
    toast('Premiação distribuída!', nicks.length + ' membro(s) receberam ' + (fg ? fmt(fg) + ' FG ' : '') + (spins ? fmt(spins) + ' giros ' : '') + (item || '') + '.', 'gold');
  }

  /* ==========================================================================
     AÇÕES — AUXILIAR
     ========================================================================== */
  function openReport(id) {
    var r = D.auxReports.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var st = S.auxReports[id] || r.status;
    if (st !== 'open') return;
    openModal({
      title: 'Analisar denúncia',
      eyebrow: 'Área do Auxiliar • ' + r.id,
      icon: 'shield',
      body:
        '<div class="kv-list">' +
          '<div class="kv-row"><span>Denunciado</span><span>' + esc(r.target) + '</span></div>' +
          '<div class="kv-row"><span>Denunciante</span><span>' + esc(r.reporter) + '</span></div>' +
          '<div class="kv-row"><span>Quando</span><span>' + esc(r.time) + '</span></div>' +
        '</div>' +
        '<div class="notice notice--gold" style="margin-top:12px">' + icon('alert') + '<span><strong>Motivo:</strong> ' + esc(r.reason) + '</span></div>' +
        '<p class="txt-sm muted" style="margin-top:10px">Avalie as evidências antes de decidir. Advertências ficam registradas no histórico do membro.</p>',
      foot:
        '<button class="btn btn--secondary" type="button" data-action="close-modal">Cancelar</button>' +
        '<button class="btn btn--ghost" type="button" data-action="archive-report" data-id="' + r.id + '">' + icon('ban') + 'Arquivar</button>' +
        '<button class="btn btn--gold" type="button" data-action="warn-report" data-id="' + r.id + '">' + icon('shield-check') + 'Aplicar advertência</button>'
    });
  }

  function resolveReport(id, action) {
    var r = D.auxReports.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    S.auxReports[id] = action === 'warn' ? 'warned' : 'archived';
    save();
    closeModal();
    refresh();
    if (action === 'warn') toast('Advertência aplicada', r.target + ' recebeu uma advertência por: ' + r.reason, 'gold');
    else toast('Denúncia arquivada', 'A denúncia ' + r.id + ' foi arquivada sem punições.', 'muted');
  }

  /* ==========================================================================
     AÇÕES — ADM
     ========================================================================== */
  function openUserModal(u) {
    var rows = [
      ['Cargo', esc(u.role)],
      ['Status da conta', esc(u.status)],
      ['Patente PB', u.patente ? '<strong title="' + esc(String(u.patente).toUpperCase()) + '">' + esc(U.patenteName(u.patente)) + '</strong> <span class="muted">(' + esc(String(u.patente).toUpperCase()) + ')</span>' : '—'],
      ['Saldo FG', '<strong class="gold-value">' + fmt(u.fg) + ' FG</strong>'],
      ['Pontos', fmt(u.points)],
      ['Partidas (CFs)', fmt(u.matches) + ' <span class="muted">(' + fmt(u.wins) + 'V • ' + fmt(u.losses) + 'D)</span>'],
      ['Kills / Mortes / Assist.', fmt(u.kills) + ' / ' + fmt(u.deaths) + ' / ' + fmt(u.assists)],
      ['Giros realizados', fmt(u.spinsTotal) + ' <span class="muted">(' + fmt(u.results) + ' resultados registrados)</span>'],
      ['Giros bônus disponíveis', fmt(u.bonusSpins)],
      ['Criada em (UTC)', U.dateTime(u.createdAt)],
      ['Aprovada em (UTC)', U.dateTime(u.approvedAt)],
      ['Último login (UTC)', U.dateTime(u.lastLogin)]
    ];
    openModal({
      title: esc(u.nick),
      eyebrow: 'Conta • ' + esc(u.role),
      icon: 'user',
      body:
        '<div class="row" style="margin-bottom:12px;gap:12px">' +
          U.avatar(u.initials, u.tone, { size: 56, ring: 'gold', photo: u.photo || null }) +
          '<div><div class="fw-700" style="font-size:15px">' + esc(u.nick) + '</div><div class="txt-sm muted">' + esc(u.role) + (u.patente ? ' • Patente ' + esc(U.patenteFull(u.patente)) : '') + '</div></div>' +
        '</div>' +
        '<div class="kv-list">' + rows.map(function (r) {
          return '<div class="kv-row"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>';
        }).join('') + '</div>' +
        '<p class="txt-sm muted" style="margin-top:10px">Dados da exportação de contas de 21/12/2026 (horários em UTC). Para alterar esta conta, feche esta janela e use <strong>Editar</strong> ou <strong>+ FG</strong> / <strong>+ Giros</strong> na lista de usuários.</p>',
      foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Fechar</button>' +
            '<button class="btn btn--primary" type="button" data-action="edit-member" data-nick="' + esc(u.nick) + '">' + icon('settings') + 'Editar conta</button>'
    });
  }

  /* ==========================================================================
     EDITOR ADM — MODAIS E FORMULÁRIOS
     ========================================================================== */
  function getMember(nick) {
    var canon = D.canonicalNick(nick);
    // 1) match por nickKey
    var k = D.nickKey ? D.nickKey(nick) : String(nick == null ? '' : nick).toLowerCase();
    var matched = D.members.filter(function (m) {
      return (D.nickKey ? D.nickKey(m.nick) : String(m.nick).toLowerCase()) === k;
    })[0];
    if (matched) return matched;
    // 2) match por canonicalNick (deeppfntc → DéeppFNTC, HiggsFANATIC → HiggSFANATIC, etc.)
    return D.members.filter(function (m) { return D.canonicalNick(m.nick) === canon; })[0] || null;
  }

  function adminField(label, control, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.full ? ' field--full' : '') + '">' +
      '<label class="field__label"' + (opts.id ? ' for="' + opts.id + '"' : '') + '>' + esc(label) + '</label>' + control + '</div>';
  }

  function adminFormFoot(submitLabel, iconName) {
    return '<div class="modal__foot" style="padding:16px 0 0;margin-top:14px">' +
      '<button class="btn btn--secondary" type="button" data-action="close-modal">Cancelar</button>' +
      '<button class="btn btn--primary" type="submit">' + icon(iconName || 'check') + submitLabel + '</button>' +
    '</div>';
  }

  /* ---------- Editor de selo (modelo + cores personalizadas + pré-visualização) ---------- */
  function seloColorField(label, prefix, name, value) {
    var hex = /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : (name === 'badgeBg' ? '#101010' : (name === 'badgeText' ? '#16C900' : '#16C900'));
    return '<div class="field"><label class="field__label" for="' + prefix + name + '">' + esc(label) + '</label>' +
      '<input class="input input--color" type="color" id="' + prefix + name + '" name="' + name + '" value="' + hex + '" data-selo-color="' + prefix + '"></div>';
  }

  function seloFields(prefix, obj, opts) {
    obj = obj || {};
    opts = opts || {};
    var badgeName = opts.badgeName || 'badge';
    var style = obj.badgeStyle || '';
    var custom = !!(obj.badgeBg || obj.badgeText || obj.badgeBorder);
    var styleOpts = [
      { v: 'gold', l: 'Dourado' }, { v: 'neon', l: 'Neon' }, { v: 'online', l: 'Verde' },
      { v: 'live', l: 'Suave' }, { v: 'muted', l: 'Cinza' }, { v: 'outline-gold', l: 'Contorno dourado' }
    ].map(function (o) {
      return '<option value="' + o.v + '"' + (style === o.v ? ' selected' : '') + '>' + o.l + '</option>';
    }).join('');
    return '<div class="field field--full">' +
      '<label class="field__label" for="' + prefix + 'Badge">' + esc(opts.label || 'Selo / badge') + '</label>' +
      '<div class="selo-row" style="border-bottom:0;padding-bottom:0">' +
        '<div style="flex:1;min-width:150px"><input class="input" id="' + prefix + 'Badge" name="' + badgeName + '" type="text" maxlength="24" value="' + esc(obj.badge || obj.tag || '') + '" placeholder="Ex.: Novo, Destaque, 2x" data-selo-text="' + prefix + '"></div>' +
        '<div style="flex:1;min-width:150px"><select class="select" id="' + prefix + 'BadgeStyle" name="badgeStyle" data-selo-style="' + prefix + '" aria-label="Modelo do selo">' +
          '<option value=""' + (!style ? ' selected' : '') + '>Padrão dourado</option>' + styleOpts + '</select></div>' +
        '<div style="flex:1;min-width:150px"><select class="select" id="' + prefix + 'BadgeColors" name="badgeColors" data-selo-colors="' + prefix + '" aria-label="Cores do selo">' +
          '<option value="default"' + (custom ? '' : ' selected') + '>Cores do modelo</option>' +
          '<option value="custom"' + (custom ? ' selected' : '') + '>Cores personalizadas</option>' +
        '</select></div>' +
      '</div>' +
      '<div class="selo-colors" data-selo-colors-box="' + prefix + '"' + (custom ? '' : ' hidden') + '>' +
        seloColorField('Fundo', prefix, 'badgeBg', obj.badgeBg) +
        seloColorField('Texto', prefix, 'badgeText', obj.badgeText) +
        seloColorField('Borda', prefix, 'badgeBorder', obj.badgeBorder) +
      '</div>' +
      '<div class="selo-preview">' +
        '<span class="selo-preview__hint">Pré-visualização:</span>' +
        '<span data-selo-preview="' + prefix + '" data-selo-default="' + esc(obj.badge || obj.tag || '') + '" data-selo-variant="' + esc(style || 'gold') + '"></span>' +
      '</div>' +
    '</div>';
  }

  function updateSeloPreview(prefix) {
    var root = document.querySelector('#modalRoot');
    if (!root) return;
    var textEl = root.querySelector('[data-selo-text="' + prefix + '"]');
    var styleEl = root.querySelector('[data-selo-style="' + prefix + '"]');
    var colorsSel = root.querySelector('[data-selo-colors="' + prefix + '"]');
    var box = root.querySelector('[data-selo-colors-box="' + prefix + '"]');
    var preview = root.querySelector('[data-selo-preview="' + prefix + '"]');
    if (!preview) return;
    var text = textEl ? String(textEl.value || '').trim() : '';
    var style = styleEl ? String(styleEl.value || '') : '';
    var custom = colorsSel ? colorsSel.value === 'custom' : false;
    if (box) box.hidden = !custom;
    var colorStyle = {};
    if (custom) {
      ['badgeBg', 'badgeText', 'badgeBorder'].forEach(function (n) {
        var el = root.querySelector('input[name="' + n + '"]');
        if (el && /^#[0-9a-f]{6}$/i.test(el.value)) colorStyle[n] = el.value;
      });
    }
    var variant = style || (preview.dataset.seloVariant || 'gold');
    preview.innerHTML = text
      ? U.badge(text, variant, null, custom ? colorStyle : {})
      : '<span class="txt-sm muted">Digite o texto do selo acima</span>';
  }

  function initSeloPreview(prefix) { updateSeloPreview(prefix); }

  /* Extrai os campos de selo do FormData: badgeStyle + cores (vazias quando usa o modelo). */
  function readSeloForm(fd, badgeFieldName) {
    var out = { badgeStyle: String(fd.get('badgeStyle') || '') };
    out[badgeFieldName] = String(fd.get(badgeFieldName) || '').trim().slice(0, 24);
    if (String(fd.get('badgeColors') || 'default') === 'custom') {
      out.badgeBg = String(fd.get('badgeBg') || '');
      out.badgeText = String(fd.get('badgeText') || '');
      out.badgeBorder = String(fd.get('badgeBorder') || '');
    } else {
      out.badgeBg = '';
      out.badgeText = '';
      out.badgeBorder = '';
    }
    return out;
  }

  function patenteOptions(current) {
    var ranks = D.pbRanks || {};
    var keys = Object.keys(ranks).map(Number).sort(function (a, b) { return a - b; });
    var cur = current ? String(current).toLowerCase() : '';
    var html = '<option value=""' + (!cur ? ' selected' : '') + '>Sem patente</option>';
    keys.forEach(function (n) {
      var val = 'pb-' + n;
      html += '<option value="' + val + '"' + (cur === val ? ' selected' : '') + '>' + esc(ranks[n]) + ' • PB-' + n + '</option>';
    });
    if (cur && keys.indexOf(parseInt(cur.replace(/^pb-/, ''), 10)) === -1) {
      html += '<option value="' + esc(cur) + '" selected>' + esc(cur.toUpperCase()) + '</option>';
    }
    return html;
  }

  function openEditMemberModal(nick) {
    var m = getMember(nick);
    if (!m) return;
    var isSelf = nick === SELF_NICK;
    var roles = ['Membro', 'Auxiliar', 'Master', 'Banido'];
    var statuses = ['Aprovada', 'Pendente', 'Suspensa', 'Bloqueada'];
    var roleOpts = roles.map(function (r) {
      return '<option value="' + r + '"' + (m.role === r ? ' selected' : '') + '>' + r + '</option>';
    }).join('');
    var statusOpts = statuses.map(function (s) {
      return '<option value="' + s + '"' + (m.status === s ? ' selected' : '') + '>' + s + '</option>';
    }).join('');
    var pbOvEdit = adminMemberOv(nick) || {};
    var curPbRankEdit = String(pbOvEdit.pbRank || m.pbRank || pbKeyFromLegacyPatente(m.patente) || '').trim().toLowerCase();
    var pbRankOpts = '<option value="">Sem patente exibida no ranking</option>' + (D.pbPatents || []).map(function (p) {
      if (!p || !p.key) return '';
      return '<option value="' + esc(p.key) + '"' + (String(p.key).toLowerCase() === curPbRankEdit ? ' selected' : '') + '>' + esc(p.name || p.key) + '</option>';
    }).join('');
    function numField(label, id, name, value, step) {
      return adminField(label, '<input class="input" id="' + id + '" name="' + name + '" type="number" min="0" step="' + (step || '1') + '" inputmode="decimal" value="' + esc(String(value)) + '" required>', { id: id });
    }
    openModal({
      title: 'Editar conta',
      eyebrow: 'Painel ADM • ' + esc(nick),
      icon: 'settings',
      size: 'lg',
      body:
        '<form id="adminMemberForm" data-admin-form="member" data-nick="' + esc(nick) + '" novalidate>' +
          '<div class="row" style="margin-bottom:12px;gap:12px">' +
            U.avatar(m.initials, m.tone, { size: 48, ring: 'gold', photo: validPhoto(m.photo) }) +
            '<div><div class="fw-700" style="font-size:15px">' + esc(m.nick) + (isSelf ? ' <span class="badge badge--gold">Você</span>' : '') + '</div>' +
            '<div class="txt-sm muted">Entrada ' + esc(U.dateTime(m.createdAt)) + ' • Aprovada ' + esc(U.dateTime(m.approvedAt)) + ' • Último login ' + esc(U.dateTime(m.lastLogin)) + '</div></div>' +
          '</div>' +
          photoField('am', m.initials, m.tone, validPhoto(m.photo), 'Foto exibida no pódio, no ranking, nas listas do ADM e no perfil. PNG, JPG ou WEBP até 8 MB.') +
          '<div class="form-grid" style="margin-top:12px">' +
            adminField('Novo nick / ID (login)', '<input class="input" id="amNick" name="newNick" type="text" minlength="2" maxlength="32" value="' + esc(m.nick) + '" autocomplete="off" spellcheck="false" required>', { full: true, id: 'amNick' }) +
            adminField('Cargo', '<select class="select" id="amRole" name="role"' + (isSelf ? ' disabled' : '') + '>' + roleOpts + '</select>', { id: 'amRole' }) +
            adminField('Status da conta', '<select class="select" id="amStatus" name="status">' + statusOpts + '</select>', { id: 'amStatus' }) +
            adminField('Patente PB (ícone exibido no ranking ao lado do nick)', '<select class="select" id="amPbRank" name="pbRank">' + pbRankOpts + '</select>', { full: true, id: 'amPbRank' }) +
            numField('Saldo FG', 'amFg', 'fg', m.fg, '0.01') +
            numField('Pontos', 'amPoints', 'points', m.points) +
            numField('Vitórias', 'amWins', 'wins', m.wins) +
            numField('Derrotas', 'amLosses', 'losses', m.losses) +
            numField('Kills', 'amKills', 'kills', m.kills) +
            numField('Mortes', 'amDeaths', 'deaths', m.deaths) +
            numField('Assistências', 'amAssists', 'assists', m.assists) +
            numField('Giros realizados', 'amSpinsTotal', 'spinsTotal', m.spinsTotal) +
            numField('Giros bônus disponíveis', 'amBonusSpins', 'bonusSpins', m.bonusSpins) +
            adminField('Nova senha (opcional)', '<input class="input" id="amNewPass" name="newPassword" type="password" minlength="6" autocomplete="new-password" placeholder="Deixe vazio para não alterar">', { id: 'amNewPass' }) +
            adminField('Confirmar nova senha', '<input class="input" id="amNewPass2" name="newPassword2" type="password" minlength="6" autocomplete="new-password" placeholder="Repita a nova senha">', { id: 'amNewPass2' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>' +
            (isSelf ? 'Esta é a sua conta logada: saldo FG e giros bônus alteram diretamente o seu saldo. O cargo do Master logado não pode ser alterado. ' : 'As alterações ficam salvas como ajustes do ADM para esta conta. ') +
            'Ao mudar o campo <strong>Novo nick / ID</strong>, o nick vira o novo login e todas as referências (histórico, prints, ranking, bônus, mascote, bingo e carteiras) passam para o novo nick; o antigo fica como alias. ' +
            'A <strong>Patente PB</strong> usa a mesma lista de <strong>Minha Patente PB</strong> (com as novas Tenente-Coronel e Coronel), sincroniza o ícone exibido antes do nick no ranking e atualiza o perfil do membro. ' +
            'Partidas (CFs) = vitórias + derrotas e resultados = giros realizados são recalculados automaticamente.' +
          '</span></div>' +
          adminFormFoot('Salvar conta', 'check') +
        '</form>'
    });
  }

  function openAddFgModal(nick) {
    var m = getMember(nick);
    if (!m) return;
    openModal({
      title: 'Adicionar FG',
      eyebrow: 'Painel ADM • ' + esc(nick),
      icon: 'coins',
      tone: 'gold',
      body:
        '<form id="adminFgForm" data-admin-form="add-fg" data-nick="' + esc(nick) + '" novalidate>' +
          '<div class="notice" style="margin-bottom:12px">' + icon('info') + '<span>Saldo atual de <strong>' + esc(nick) + '</strong>: <strong class="gold-value">' + fmt(m.fg) + ' FG</strong>. ' +
            (nick === SELF_NICK ? 'O valor entra no seu saldo logado e no extrato.' : 'O valor será somado ao saldo exibido desta conta.') + '</span></div>' +
          '<div class="form-grid">' +
            adminField('Valor a adicionar (FG)', '<input class="input" id="afAmount" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="Ex.: 50" required>', { id: 'afAmount' }) +
            adminField('Motivo (opcional)', '<input class="input" id="afReason" name="reason" type="text" maxlength="80" placeholder="Ex.: prêmio, correção, bônus">', { id: 'afReason' }) +
          '</div>' +
          adminFormFoot('Adicionar FG', 'plus') +
        '</form>'
    });
  }

  function openAddSpinsModal(nick) {
    var m = getMember(nick);
    if (!m) return;
    openModal({
      title: 'Adicionar giros bônus',
      eyebrow: 'Painel ADM • ' + esc(nick),
      icon: 'wheel',
      body:
        '<form id="adminSpinsForm" data-admin-form="add-spins" data-nick="' + esc(nick) + '" novalidate>' +
          '<div class="notice" style="margin-bottom:12px">' + icon('info') + '<span>Giros bônus atuais de <strong>' + esc(nick) + '</strong>: <strong class="gold-value">' + fmt(m.bonusSpins) + '</strong>. ' +
            (nick === SELF_NICK ? 'Os giros entram direto no seu saldo e têm prioridade sobre o custo em FG.' : 'Os giros serão somados aos giros bônus exibidos desta conta.') + '</span></div>' +
          '<div class="form-grid">' +
            adminField('Giros a adicionar', '<input class="input" id="asAmount" name="amount" type="number" min="1" step="1" inputmode="numeric" placeholder="Ex.: 5" required>', { id: 'asAmount' }) +
            adminField('Motivo (opcional)', '<input class="input" id="asReason" name="reason" type="text" maxlength="80" placeholder="Ex.: bônus, evento, correção">', { id: 'asReason' }) +
          '</div>' +
          adminFormFoot('Adicionar giros', 'plus') +
        '</form>'
    });
  }

  function productIconOptions(current) {
    var icons = ['zap', 'flame', 'rocket', 'coins', 'wheel', 'sparkles', 'trending-up', 'crown', 'gem', 'gift', 'cart', 'shirt', 'headset', 'bag', 'star', 'medal'];
    return icons.map(function (ic) {
      return '<option value="' + ic + '"' + (current === ic ? ' selected' : '') + '>' + ic + '</option>';
    }).join('');
  }

  function productEffectOptions(current) {
    var effects = [
      { v: '', l: 'Sem efeito automático' },
      { v: 'spin', l: '+1 giro na roleta' },
      { v: 'fg-double', l: 'FG em dobro por 24h' },
      { v: 'points-double', l: 'Pontos da temporada em dobro por 24h' }
    ];
    return effects.map(function (o) {
      return '<option value="' + o.v + '"' + (current === o.v ? ' selected' : '') + '>' + o.l + '</option>';
    }).join('');
  }

  function openRenamePlayerModal(playerId) {
    var p = (D.players || []).filter(function (x) { return x.id === playerId; })[0];
    if (!p) return;
    if (p.account) {
      openEditMemberModal(p.account);
      return;
    }
    openModal({
      title: 'Trocar nick do jogador',
      eyebrow: 'Painel ADM • ' + esc(String(p.id).toUpperCase()),
      icon: 'user',
      body:
        '<form id="adminRenamePlayerForm" data-admin-form="renameplayer" data-id="' + esc(p.id) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Nick atual', '<input class="input" type="text" value="' + esc(p.nick) + '" disabled>') +
            adminField('Chave interna (busca)', '<input class="input" type="text" value="' + esc(p.key) + '" disabled>') +
            adminField('Novo nick', '<input class="input" id="rpNick" name="nick" type="text" minlength="2" maxlength="32" required autocomplete="off" placeholder="Digite o novo nick">', { full: true, id: 'rpNick' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>O identificador permanente <strong>' + esc(p.id) + '</strong> e todo o histórico são mantidos. O nick antigo passa a ser um <strong>alias</strong>. Se o novo nick já pertencer a outro jogador, a troca é bloqueada.</span></div>' +
          adminFormFoot('Trocar nick', 'check') +
        '</form>'
    });
  }

  function submitAdminRenamePlayer(form) {
    var id = form.dataset.id;
    var p = (D.players || []).filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (p.account) {
      toast('Jogador com conta de acesso', 'Altere o nick pela conta vinculada.', 'muted');
      return;
    }
    var newNick = String(new FormData(form).get('nick') || '').trim();
    if (newNick.length < 2 || newNick.length > 32) {
      toast('Nick inválido', 'Use entre 2 e 32 caracteres.', 'gold');
      return;
    }
    var key = D.nickKey ? D.nickKey(newNick) : newNick.toLowerCase();
    var conflict = (D.players || []).some(function (x) {
      if (x.id === id) return false;
      var otherKey = D.nickKey ? D.nickKey(x.nick) : String(x.nick).toLowerCase();
      return otherKey === key || x.key === key;
    });
    if (conflict) {
      toast('Nick já pertence a outro jogador', 'A troca foi interrompida para conferência. Nada foi alterado.', 'gold');
      return;
    }
    var ov = Object.assign({}, S.adminData.playerNicks[id] || {});
    var oldNick = p.nick;
    ov.nick = newNick;
    ov.aliases = (ov.aliases || []).concat([oldNick]).filter(function (a, i, arr) {
      return a && a !== newNick && arr.indexOf(a) === i;
    });
    S.adminData.playerNicks[id] = ov;
    adminLog('Nick do jogador "' + oldNick + '" alterado para "' + newNick + '" (id ' + id + ').', 'INFO', 'neon');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Nick alterado!', oldNick + ' agora é ' + newNick + '. O nick antigo ficou salvo como alias.', 'neon');
  }

  function toDateTimeLocalValue(ms) {
    var d = new Date(Number(ms) || 0);
    if (!ms || isNaN(d.getTime())) return '';
    function p(v) { return (v < 10 ? '0' : '') + v; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function syncProductPromoForm(form) {
    if (!form) return;
    var act = form.querySelector('[name="promoActive"]');
    var modeEl = form.querySelector('[name="promoMode"]');
    var wrap = form.querySelector('#apPromoFields');
    var on = !!(act && act.value === 'true');
    if (wrap) wrap.style.display = on ? '' : 'none';
    var mode = (modeEl && modeEl.value === 'units') ? 'units' : 'time';
    var fields = form.querySelectorAll('[data-promo-field]');
    for (var i = 0; i < fields.length; i++) {
      fields[i].style.display = (on && fields[i].getAttribute('data-promo-field') === mode) ? '' : 'none';
    }
  }

  function openEditProductModal(id) {
    var isAdd = !id;
    var p = isAdd
      ? { name: '', desc: '', price: 100, oldPrice: 0, category: 'reetfps', catLabel: 'REETFPS', icon: 'zap', media: 'neon', consumable: true, effect: '', badge: '', active: true, promoActive: false, promoMode: 'time', promoEndsAt: 0, promoUnits: 10 }
      : D.products.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var promoOn = p.promoActive === true;
    var pMode = p.promoMode === 'units' ? 'units' : 'time';
    var promoEndVal = toDateTimeLocalValue(p.promoEndsAt && p.promoEndsAt > Date.now() ? p.promoEndsAt : (Date.now() + 24 * HOUR));
    var catOpts = D.storeCategories.filter(function (c) { return c.id !== 'all' && (D.petsEnabled !== false || c.id !== 'mascotes'); }).map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (p.category === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>';
    }).join('');
    openModal({
      title: isAdd ? 'Adicionar item na Loja' : 'Editar item da Loja',
      eyebrow: 'Painel ADM • ' + (isAdd ? 'Novo item' : esc(p.id.toUpperCase())),
      icon: 'bag',
      size: 'lg',
      body:
        '<form id="adminProductForm" data-admin-form="product" data-id="' + esc(isAdd ? '' : p.id) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Nome', '<input class="input" id="apName" name="name" type="text" maxlength="60" value="' + esc(p.name) + '" placeholder="Ex.: PB CASH X 10.000" required>', { full: true, id: 'apName' }) +
            adminField('Descrição', '<textarea class="textarea" id="apDesc" name="desc" maxlength="240" required>' + esc(p.desc) + '</textarea>', { full: true, id: 'apDesc' }) +
            adminField('Preço (FG)', '<input class="input" id="apPrice" name="price" type="number" min="0" step="1" inputmode="numeric" value="' + p.price + '" required>', { id: 'apPrice' }) +
            adminField('Preço antigo (opcional)', '<input class="input" id="apOldPrice" name="oldPrice" type="number" min="0" step="1" inputmode="numeric" value="' + (p.oldPrice || 0) + '">', { id: 'apOldPrice' }) +
            adminField('Categoria', '<select class="select" id="apCategory" name="category">' + catOpts + '</select>', { id: 'apCategory' }) +
            adminField('Efeito ao comprar', '<select class="select" id="apEffect" name="effect">' + productEffectOptions(p.effect || '') + '</select>', { id: 'apEffect' }) +
            adminField('Ícone', '<select class="select" id="apIcon" name="icon">' + productIconOptions(p.icon) + '</select>', { id: 'apIcon' }) +
            adminField('Estilo do cartão', '<select class="select" id="apMedia" name="media"><option value="neon"' + (p.media !== 'gold' ? ' selected' : '') + '>Verde (neon)</option><option value="gold"' + (p.media === 'gold' ? ' selected' : '') + '>Dourado</option></select>', { id: 'apMedia' }) +
            adminField('Tipo de item', '<select class="select" id="apConsumable" name="consumable"><option value="true"' + (p.consumable !== false ? ' selected' : '') + '>Consumível (pode comprar de novo)</option><option value="false"' + (p.consumable === false ? ' selected' : '') + '>Permanente (vai para "Meus itens")</option></select>', { id: 'apConsumable' }) +
            adminField('Situação', '<select class="select" id="apActive" name="active"><option value="true"' + (p.active !== false ? ' selected' : '') + '>Ativo (aparece na Loja)</option><option value="false"' + (p.active === false ? ' selected' : '') + '>Inativo (oculto)</option></select>', { id: 'apActive' }) +
            '<div class="field field--full ap-promo-box">' +
              '<label class="field__label" for="apPromoActive">Promoção</label>' +
              '<select class="select" id="apPromoActive" name="promoActive" data-promo-toggle>' +
                '<option value="false"' + (!promoOn ? ' selected' : '') + '>Não • item normal</option>' +
                '<option value="true"' + (promoOn ? ' selected' : '') + '>Sim • colocar em promoção</option>' +
              '</select>' +
              '<div class="ap-promo-fields" id="apPromoFields"' + (promoOn ? '' : ' style="display:none"') + '>' +
                '<div class="form-grid" style="margin-top:10px">' +
                  adminField('Modo da promoção', '<select class="select" id="apPromoMode" name="promoMode" data-promo-mode>' +
                    '<option value="time"' + (pMode !== 'units' ? ' selected' : '') + '>Por tempo (cronômetro)</option>' +
                    '<option value="units"' + (pMode === 'units' ? ' selected' : '') + '>Por unidades vendidas</option>' +
                  '</select>', { id: 'apPromoMode' }) +
                  '<div data-promo-field="time"' + (pMode === 'time' ? '' : ' style="display:none"') + '>' +
                    adminField('Termina em (data e hora)', '<div class="row" style="gap:8px;flex-wrap:wrap">' +
                      '<input class="input" id="apPromoEndsAt" name="promoEndsAt" type="datetime-local" value="' + esc(promoEndVal) + '" style="flex:1;min-width:160px">' +
                      '<select class="select" id="apPromoPreset" data-promo-preset="apPromoEndsAt" style="max-width:150px" aria-label="Atalho de duração">' +
                        '<option value="">Duração...</option>' +
                        [['60', '1 hora'], ['360', '6 horas'], ['720', '12 horas'], ['1440', '1 dia'], ['4320', '3 dias'], ['10080', '7 dias'], ['21600', '15 dias'], ['43200', '30 dias']].map(function (o) {
                          return '<option value="' + o[0] + '">' + o[1] + '</option>';
                        }).join('') +
                      '</select>' +
                    '</div>', { id: 'apPromoEndsAt' }) +
                  '</div>' +
                  '<div data-promo-field="units"' + (pMode === 'units' ? '' : ' style="display:none"') + '>' +
                    adminField('Unidades limite da promoção', '<input class="input" id="apPromoUnits" name="promoUnits" type="number" min="1" step="1" inputmode="numeric" value="' + (p.promoUnits || 10) + '">', { id: 'apPromoUnits' }) +
                  '</div>' +
                '</div>' +
                '<div class="notice notice--gold" style="margin-top:10px">' + icon('flame') + '<span><strong>Como funciona:</strong> com a promoção ativa, o campo <strong>Preço (FG)</strong> vira o preço promocional e o <strong>Preço antigo</strong> aparece riscado no cartão. No modo <strong>por tempo</strong>, a Loja mostra um cronômetro até a data/hora escolhida. No modo <strong>por unidades</strong>, a promoção termina sozinha quando o limite de compras for atingido. Depois disso, o item volta a custar o preço antigo. Ative com Preço antigo maior que o preço promocional.</span></div>' +
              '</div>' +
            '</div>' +
            seloFields('ap', p, { label: 'Selo do item (modelo e cores)' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Itens com <strong>efeito</strong> entregam o benefício na hora: +1 giro entra como giro bônus e os itens em dobro ativam o multiplicador por 24 horas. O selo aparece no cartão da Loja com o modelo e as cores escolhidos.</span></div>' +
          adminFormFoot(isAdd ? 'Adicionar item' : 'Salvar item', isAdd ? 'plus' : 'check') +
        '</form>'
    });
    initSeloPreview('ap');
    syncProductPromoForm(document.getElementById('adminProductForm'));
  }

  function openEditDrawModal(id) {
    var isAdd = !id;
    var d = isAdd
      ? { title: '', prizeLabel: '', desc: '', ticketFg: 0, freeTickets: 1, participants: 0, badge: '', icon: 'ticket', tone: 'gold', endsInMin: 60 }
      : D.draws.filter(function (x) { return x.id === id; })[0];
    if (!d) return;
    var dl = isAdd ? 0 : S.deadlines['draw-' + d.id];
    var mins = isAdd ? d.endsInMin : Math.max(1, Math.ceil(((dl || Date.now()) - Date.now()) / 60000));
    openModal({
      title: isAdd ? 'Criar sorteio' : 'Editar sorteio',
      eyebrow: 'Painel ADM • ' + (isAdd ? 'Novo sorteio' : esc(String(d.id).toUpperCase())),
      icon: 'ticket',
      size: 'lg',
      body:
        '<form id="adminDrawForm" data-admin-form="draw" data-id="' + esc(isAdd ? '' : d.id) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Título', '<input class="input" id="adTitle" name="title" type="text" maxlength="60" value="' + esc(d.title) + '" placeholder="Ex.: Skin Gold Champion" required>', { full: true, id: 'adTitle' }) +
            adminField('Prêmio (rótulo)', '<input class="input" id="adPrize" name="prizeLabel" type="text" maxlength="70" value="' + esc(d.prizeLabel) + '" placeholder="Ex.: 5.000 FG" required>', { full: true, id: 'adPrize' }) +
            adminField('Descrição', '<textarea class="textarea" id="adDesc" name="desc" maxlength="240" required>' + esc(d.desc) + '</textarea>', { full: true, id: 'adDesc' }) +
            adminField('Custo do bilhete (FG)', '<input class="input" id="adTicket" name="ticketFg" type="number" min="0" step="1" inputmode="numeric" value="' + d.ticketFg + '" required>', { id: 'adTicket' }) +
            adminField('Bilhetes grátis por membro', '<input class="input" id="adFree" name="freeTickets" type="number" min="0" step="1" inputmode="numeric" value="' + (d.freeTickets != null ? d.freeTickets : 1) + '" required>', { id: 'adFree' }) +
            adminField('Participantes (base)', '<input class="input" id="adPart" name="participants" type="number" min="0" step="1" inputmode="numeric" value="' + d.participants + '" required>', { id: 'adPart' }) +
            seloFields('ad', d, { label: 'Selo do sorteio (modelo e cores)' }) +
            adminField('Encerra em (minutos a partir de agora)',
              '<div class="row" style="gap:8px;flex-wrap:wrap">' +
                '<input class="input" id="adMins" name="endsInMin" type="number" min="1" step="1" inputmode="numeric" value="' + mins + '" style="flex:1;min-width:140px" required>' +
                '<select class="select" id="adPreset" data-draw-preset="adMins" style="max-width:210px" aria-label="Atalhos de duração">' +
                  '<option value="">Atalho de duração...</option>' +
                  [['60', '1 hora'], ['360', '6 horas'], ['720', '12 horas'], ['1440', '1 dia'], ['10080', '7 dias'], ['43200', '30 dias'], ['86400', '60 dias'], ['129600', '90 dias'], ['259200', '180 dias'], ['525600', '365 dias']].map(function (o) {
                    return '<option value="' + o[0] + '">' + o[1] + '</option>';
                  }).join('') +
                '</select>' +
              '</div>', { full: true, id: 'adMins' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Com custo <strong>0 FG</strong>, o sorteio distribui até o limite de bilhetes grátis por membro. Acima de 0, cada bilhete custa o valor definido. Salvar recalcula o contador a partir de agora.</span></div>' +
          adminFormFoot(isAdd ? 'Criar sorteio' : 'Salvar sorteio', isAdd ? 'plus' : 'check') +
        '</form>'
    });
    initSeloPreview('ad');
  }

  function openEditTierModal(key) {
    var isAdd = !key;
    var t = isAdd
      ? { rank: 'Novo', title: 'Nova faixa de premiação', text: 'Descreva o que o membro recebe nesta colocação.', value: 0, active: true }
      : D.seasonTiers.filter(function (x) { return x.key === key; })[0];
    if (!t) return;
    openModal({
      title: isAdd ? 'Adicionar faixa de premiação' : 'Editar premiação por colocação',
      eyebrow: 'Painel ADM • ' + esc(t.rank) + ' lugar(es)',
      icon: 'coins',
      body:
        '<form id="adminTierForm" data-admin-form="tier" data-key="' + esc(isAdd ? '' : t.key) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Colocação (rótulo)', '<input class="input" id="atRank" name="rank" type="text" maxlength="14" value="' + esc(t.rank) + '" placeholder="Ex.: 1º, 4º–10º" required>', { id: 'atRank' }) +
            adminField('Tipo de prêmio', '<select class="select" id="atRewardType" name="rewardType">' +
              '<option value="fg"' + ((t.rewardType || 'fg') === 'fg' ? ' selected' : '') + '>FG (FANATIC Gold)</option>' +
              '<option value="reet"' + (t.rewardType === 'reet' ? ' selected' : '') + '>REET (REETFPS)</option>' +
              '<option value="cash"' + (t.rewardType === 'cash' ? ' selected' : '') + '>PB Cash</option>' +
            '</select>', { id: 'atRewardType' }) +
            adminField('Valor do prêmio', '<input class="input" id="atValue" name="value" type="number" min="0" step="1" inputmode="numeric" value="' + t.value + '" required>', { id: 'atValue' }) +
            adminField('Título', '<input class="input" id="atTitle" name="title" type="text" maxlength="60" value="' + esc(t.title) + '" required>', { full: true, id: 'atTitle' }) +
            adminField('Descrição', '<textarea class="textarea" id="atText" name="text" maxlength="240" required>' + esc(t.text) + '</textarea>', { full: true, id: 'atText' }) +
            adminField('Situação', '<select class="select" id="atActive" name="active"><option value="true"' + (t.active !== false ? ' selected' : '') + '>Ativa</option><option value="false"' + (t.active === false ? ' selected' : '') + '>Inativa</option></select>', { id: 'atActive' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>A colocação define o pagamento automático no fim da temporada: use <strong>"1º"</strong>, <strong>"2º"</strong>, <strong>"3º"</strong> ou intervalos como <strong>"4º–10º"</strong> e <strong>"11º–50º"</strong>.</span></div>' +
          adminFormFoot(isAdd ? 'Adicionar faixa' : 'Salvar premiação', isAdd ? 'plus' : 'check') +
        '</form>'
    });
  }

  function openEditPremiumModal(key) {
    var isAdd = !key;
    var p = isAdd
      ? { icon: 'crown', title: 'Novo prêmio em destaque', text: 'Descreva o prêmio e quem pode recebê-lo.', tag: 'Novo selo', active: true }
      : D.premiumPrizes.filter(function (x) { return x.key === key; })[0];
    if (!p) return;
    openModal({
      title: isAdd ? 'Adicionar prêmio em destaque' : 'Editar prêmio em destaque',
      eyebrow: 'Painel ADM • Prêmios da Temporada',
      icon: 'crown',
      tone: 'gold',
      body:
        '<form id="adminPremiumForm" data-admin-form="premium" data-key="' + esc(isAdd ? '' : p.key) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Título', '<input class="input" id="appTitle" name="title" type="text" maxlength="60" value="' + esc(p.title) + '" required>', { full: true, id: 'appTitle' }) +
            adminField('Descrição', '<textarea class="textarea" id="appText" name="text" maxlength="240" required>' + esc(p.text) + '</textarea>', { full: true, id: 'appText' }) +
            adminField('Colocação do prêmio', '<select class="select" id="appPlace" name="place">' +
              [['top1', 'TOP 1'], ['top2', 'TOP 2'], ['top3', 'TOP 3'], ['top4-10', 'TOP 4 A TOP 10']].map(function (o) {
                return '<option value="' + o[0] + '"' + ((p.place || 'top1') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
              }).join('') + '</select>', { id: 'appPlace' }) +
            seloFields('app', p, { label: 'Selo do prêmio (ex.: 1º lugar, Top 3)', badgeName: 'tag' }) +
            adminField('Situação', '<select class="select" id="appActive" name="active"><option value="true"' + (p.active !== false ? ' selected' : '') + '>Ativo</option><option value="false"' + (p.active === false ? ' selected' : '') + '>Inativo</option></select>', { id: 'appActive' }) +
          '</div>' +
          adminFormFoot(isAdd ? 'Adicionar prêmio' : 'Salvar prêmio', isAdd ? 'plus' : 'check') +
        '</form>'
    });
    initSeloPreview('app');
  }

  function achievementKindOptions(current) {
    var kinds = [
      { v: '', l: 'Progresso manual (editável)' },
      { v: 'spins', l: 'Automático: giros na roleta' },
      { v: 'items', l: 'Automático: compras na Loja' },
      { v: 'draws', l: 'Automático: sorteios participados' }
    ];
    return kinds.map(function (o) {
      return '<option value="' + o.v + '"' + (current === o.v ? ' selected' : '') + '>' + o.l + '</option>';
    }).join('');
  }

  function openEditAchievementModal(id) {
    var isAdd = !id;
    var a = isAdd
      ? { name: 'Nova conquista', desc: 'Descreva o desafio para desbloquear esta conquista.', reward: 100, goal: 10, progress: 0, icon: 'medal', active: true }
      : D.achievements.filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    var dyn = !!a.dynamic;
    openModal({
      title: isAdd ? 'Adicionar conquista' : 'Editar conquista',
      eyebrow: 'Painel ADM • Conquistas',
      icon: 'medal',
      size: 'lg',
      body:
        '<form id="adminAchForm" data-admin-form="achievement" data-id="' + esc(isAdd ? '' : a.id) + '" novalidate>' +
          '<div class="form-grid">' +
            adminField('Nome', '<input class="input" id="aaName" name="name" type="text" maxlength="60" value="' + esc(a.name) + '" required>', { full: true, id: 'aaName' }) +
            adminField('Descrição', '<textarea class="textarea" id="aaDesc" name="desc" maxlength="240" required>' + esc(a.desc) + '</textarea>', { full: true, id: 'aaDesc' }) +
            adminField('Recompensa (FG)', '<input class="input" id="aaReward" name="reward" type="number" min="0" step="1" inputmode="numeric" value="' + a.reward + '" required>', { id: 'aaReward' }) +
            adminField('Meta', '<input class="input" id="aaGoal" name="goal" type="number" min="1" step="1" inputmode="numeric" value="' + a.goal + '" required>', { id: 'aaGoal' }) +
            adminField('Ícone', '<select class="select" id="aaIcon" name="icon">' + productIconOptions(a.icon) + '</select>', { id: 'aaIcon' }) +
            adminField('Tipo de progresso', '<select class="select" id="aaKind" name="kind"' + (!isAdd ? ' disabled' : '') + '>' + achievementKindOptions(isAdd ? '' : (a.dynamic || '')) + '</select>', { id: 'aaKind' }) +
            (dyn || isAdd ? '' : adminField('Progresso atual', '<input class="input" id="aaProgress" name="progress" type="number" min="0" step="1" inputmode="numeric" value="' + a.progress + '" required>', { id: 'aaProgress' })) +
            adminField('Situação', '<select class="select" id="aaActive" name="active"><option value="true"' + (a.active !== false ? ' selected' : '') + '>Ativa</option><option value="false"' + (a.active === false ? ' selected' : '') + '>Inativa</option></select>', { id: 'aaActive' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Conquistas com <strong>progresso automático</strong> (giros, compras ou sorteios) calculam o avanço pela própria conta do membro. O botão de resgate só aparece quando a meta é alcançada.</span></div>' +
          adminFormFoot(isAdd ? 'Adicionar conquista' : 'Salvar conquista', isAdd ? 'plus' : 'check') +
        '</form>'
    });
  }

  function validNewNickInput(v) {
    var s = String(v == null ? '' : v).trim();
    if (s.length < 2 || s.length > 32) return '';
    if (/[;\u0000-\u001f\u007f]/.test(s)) return '';
    return s;
  }

  function escapeRegexLocal(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function replaceNickInTextLocal(text, variants, newNick) {
    var out = String(text == null ? '' : text);
    (variants || []).forEach(function (v) {
      if (!v || v === newNick) return;
      try {
        var re = new RegExp('(?<![\\p{L}\\p{N}_])' + escapeRegexLocal(v) + '(?![\\p{L}\\p{N}_])', 'gu');
        out = out.replace(re, function () { return newNick; });
      } catch (err) {
        var re2 = new RegExp('(^|[^A-Za-z0-9_])' + escapeRegexLocal(v) + '(?![A-Za-z0-9_])', 'g');
        out = out.replace(re2, function (mt, pre) { return pre + newNick; });
      }
    });
    return out;
  }

  /* Modo local (sem API): reescreve as referências ao nick nas estruturas do site. */
  function applyLocalNickRename(oldNick, newNick) {
    var oldKey = nickKeyOf(oldNick), newKey = nickKeyOf(newNick);
    if (!oldKey || !newKey) return;
    var A = S.adminData = normalizeAdminData(S.adminData);
    var variants = [];
    function addVar(v) { v = String(v == null ? '' : v).trim(); if (v && variants.indexOf(v) === -1) variants.push(v); }
    addVar(oldNick);
    var oldRow = getMember(oldNick);
    if (oldRow) addVar(oldRow.nick);
    Object.keys(A.members).forEach(function (k) {
      if (nickKeyOf(k) === oldKey) addVar(k);
      var ov = A.members[k];
      if (ov && nickKeyOf(ov.nick) === oldKey) addVar(ov.nick);
    });
    Object.keys(A.playerNicks || {}).forEach(function (id) {
      var ov = A.playerNicks[id];
      if (ov && nickKeyOf(ov.nick) === oldKey) addVar(ov.nick);
    });
    if (S.learning && S.learning.nickAliases) {
      Object.keys(S.learning.nickAliases).forEach(function (k) {
        if (nickKeyOf(S.learning.nickAliases[k]) === oldKey) addVar(S.learning.nickAliases[k]);
      });
    }
    if (S.session && nickKeyOf(S.session.nick) === oldKey) addVar(S.session.nick);
    if (S.accounts) Object.keys(S.accounts).forEach(function (k) {
      var acc = S.accounts[k];
      if (acc && nickKeyOf(acc.nick) === oldKey) addVar(acc.nick);
    });
    function isOld(v) { return v != null && nickKeyOf(v) === oldKey; }
    function moveKeys(obj, to, mergeFn) {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
      Object.keys(obj).forEach(function (k) {
        if (nickKeyOf(k) !== oldKey) return;
        var val = obj[k];
        delete obj[k];
        if (Object.prototype.hasOwnProperty.call(obj, to)) {
          if (mergeFn) obj[to] = mergeFn(obj[to], val);
        } else {
          obj[to] = val;
        }
      });
    }
    var movedMember = null;
    Object.keys(A.members).forEach(function (k) {
      if (nickKeyOf(k) !== oldKey) return;
      movedMember = movedMember ? Object.assign({}, movedMember, A.members[k]) : A.members[k];
      delete A.members[k];
    });
    if (movedMember) {
      A.members[newNick] = Object.assign({}, movedMember, A.members[newNick] && typeof A.members[newNick] === 'object' ? A.members[newNick] : {}, { nick: newNick });
    } else if (A.members[newNick] && typeof A.members[newNick] === 'object') {
      A.members[newNick].nick = newNick;
    }
    Object.keys(A.playerNicks || {}).forEach(function (id) {
      var ov = A.playerNicks[id];
      if (!ov || typeof ov !== 'object' || !isOld(ov.nick)) return;
      var aliases = Array.isArray(ov.aliases) ? ov.aliases.slice() : [];
      variants.forEach(function (v) { if (v && v !== newNick && aliases.indexOf(v) === -1) aliases.push(v); });
      ov.nick = newNick;
      ov.aliases = aliases;
    });
    if (A.rankMove && typeof A.rankMove === 'object') {
      ['seen', 'prev'].forEach(function (k) { moveKeys(A.rankMove[k], newNick); });
    }
    A.renames = (A.renames && typeof A.renames === 'object' && !Array.isArray(A.renames)) ? A.renames : {};
    Object.keys(A.renames).forEach(function (k) { if (isOld(A.renames[k])) A.renames[k] = newNick; });
    A.renames[oldKey] = newNick;
    if (Array.isArray(A.logs)) A.logs.forEach(function (e) { if (e && typeof e.text === 'string') e.text = replaceNickInTextLocal(e.text, variants, newNick); });
    if (Array.isArray(S.siteLogs)) S.siteLogs.forEach(function (e) { if (e && typeof e.text === 'string') e.text = replaceNickInTextLocal(e.text, variants, newNick); });
    S.learning = (S.learning && typeof S.learning === 'object') ? S.learning : { nickAliases: {} };
    S.learning.nickAliases = (S.learning.nickAliases && typeof S.learning.nickAliases === 'object' && !Array.isArray(S.learning.nickAliases)) ? S.learning.nickAliases : {};
    Object.keys(S.learning.nickAliases).forEach(function (k) { if (isOld(S.learning.nickAliases[k])) S.learning.nickAliases[k] = newNick; });
    variants.forEach(function (v) { if (v && v !== newNick) S.learning.nickAliases[v] = newNick; });
    if (S.reactions && typeof S.reactions === 'object' && !Array.isArray(S.reactions)) {
      var rx = S.reactions;
      Object.keys(rx).forEach(function (tKey) {
        var voters = rx[tKey];
        if (!voters || typeof voters !== 'object' || Array.isArray(voters)) {
          if (nickKeyOf(tKey) === oldKey) { delete rx[tKey]; rx[newKey] = voters; }
          return;
        }
        Object.keys(voters).forEach(function (vKey) {
          if (nickKeyOf(vKey) !== oldKey) return;
          var counts = voters[vKey] || {};
          delete voters[vKey];
          var destV = voters[newKey] && typeof voters[newKey] === 'object' ? voters[newKey] : (voters[newKey] = {});
          Object.keys(counts).forEach(function (r) {
            var n = Math.max(Number(destV[r]) || 0, Number(counts[r]) || 0);
            if (n > 0) destV[r] = n;
          });
        });
        if (nickKeyOf(tKey) === oldKey) {
          delete rx[tKey];
          var destT = rx[newKey] && typeof rx[newKey] === 'object' ? rx[newKey] : (rx[newKey] = {});
          Object.keys(voters).forEach(function (vKey) {
            var counts = voters[vKey] || {};
            var curV = destT[vKey] && typeof destT[vKey] === 'object' ? destT[vKey] : (destT[vKey] = {});
            Object.keys(counts).forEach(function (r) {
              var n = Math.max(Number(curV[r]) || 0, Number(counts[r]) || 0);
              if (n > 0) curV[r] = n;
            });
          });
        }
      });
    }
    if (S.mascots && typeof S.mascots === 'object' && !Array.isArray(S.mascots)) moveKeys(S.mascots, newKey);
    function mergeWallet(a, b) {
      a = a && typeof a === 'object' ? a : {}; b = b && typeof b === 'object' ? b : {};
      return { fg: (Number(a.fg) || 0) + (Number(b.fg) || 0), spins: (Number(a.spins) || 0) + (Number(b.spins) || 0), at: Math.max(Number(a.at) || 0, Number(b.at) || 0) };
    }
    moveKeys(S.auxWallets, newNick, mergeWallet);
    if (S.auxGiven && typeof S.auxGiven === 'object' && !Array.isArray(S.auxGiven)) {
      function mergeEntry(a, b) {
        a = a && typeof a === 'object' ? a : {}; b = b && typeof b === 'object' ? b : {};
        return { fg: (Number(a.fg) || 0) + (Number(b.fg) || 0), spins: (Number(a.spins) || 0) + (Number(b.spins) || 0) };
      }
      function mergeMaps(a, b) {
        var out = Object.assign({}, a && typeof a === 'object' ? a : {});
        Object.keys(b && typeof b === 'object' ? b : {}).forEach(function (k) {
          out[k] = out[k] ? mergeEntry(out[k], b[k]) : b[k];
        });
        return out;
      }
      moveKeys(S.auxGiven, newKey, mergeMaps);
      Object.keys(S.auxGiven).forEach(function (fromKey) {
        var inner = S.auxGiven[fromKey];
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) moveKeys(inner, newKey, mergeEntry);
      });
    }
    if (Array.isArray(S.auxGrants)) S.auxGrants.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      if (isOld(g.from)) g.from = newNick;
      if (isOld(g.to)) g.to = newNick;
    });
    if (Array.isArray(S.newPlayers)) S.newPlayers.forEach(function (p) { if (p && isOld(p.nick)) p.nick = newNick; });
    if (Array.isArray(S.storeOrders)) S.storeOrders.forEach(function (o) { if (o && isOld(o.buyer)) o.buyer = newNick; });
    if (S.drawResults && typeof S.drawResults === 'object' && !Array.isArray(S.drawResults)) {
      Object.keys(S.drawResults).forEach(function (id) {
        var r = S.drawResults[id];
        if (r && typeof r === 'object' && isOld(r.winner)) r.winner = newNick;
      });
    }
    if (S.bingo && typeof S.bingo === 'object' && !Array.isArray(S.bingo)) {
      var b = S.bingo;
      if (Array.isArray(b.allowed)) b.allowed = b.allowed.map(function (n) { return isOld(n) ? newNick : n; });
      moveKeys(b.cards, newNick);
      moveKeys(b.checksUsed, newNick, function (a, c) { return Math.max(Number(a) || 0, Number(c) || 0); });
      if (isOld(b.winner)) b.winner = newNick;
      if (b.pendingCheck && typeof b.pendingCheck === 'object' && isOld(b.pendingCheck.nick)) b.pendingCheck.nick = newNick;
      if (b.lastCheck && typeof b.lastCheck === 'object' && isOld(b.lastCheck.nick)) b.lastCheck.nick = newNick;
      if (Array.isArray(b.history)) b.history.forEach(function (h) { if (h && isOld(h.winner)) h.winner = newNick; });
    }
    if (Array.isArray(S.matchPrints)) S.matchPrints.forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      if (isOld(p.owner)) p.owner = newNick;
      if (Array.isArray(p.awards)) p.awards.forEach(function (a) { if (a && isOld(a.nick)) a.nick = newNick; });
      if (p.credited && typeof p.credited === 'object' && !Array.isArray(p.credited)) {
        Object.keys(p.credited).forEach(function (k) {
          if (!isOld(k)) return;
          var v = p.credited[k]; delete p.credited[k];
          p.credited[newNick] = !!(p.credited[newNick] || v);
        });
      }
      var an = p.analysis;
      if (an && typeof an === 'object') {
        if (Array.isArray(an.players)) an.players.forEach(function (pl) {
          if (!pl || typeof pl !== 'object') return;
          if (isOld(pl.matchedNick)) pl.matchedNick = newNick;
          if (isOld(pl.readNick)) pl.readNick = newNick;
        });
        if (Array.isArray(an.issues)) an.issues = an.issues.map(function (s) { return typeof s === 'string' ? replaceNickInTextLocal(s, variants, newNick) : s; });
        if (typeof an.signature === 'string') an.signature = replaceNickInTextLocal(an.signature, variants, newNick);
        if (typeof an.note === 'string') an.note = replaceNickInTextLocal(an.note, variants, newNick);
      }
      ['statusNote', 'rejectNote', 'stage'].forEach(function (k) {
        if (typeof p[k] === 'string') p[k] = replaceNickInTextLocal(p[k], variants, newNick);
      });
    });
    if (S.accounts && typeof S.accounts === 'object') {
      Object.keys(S.accounts).forEach(function (k) {
        var acc = S.accounts[k];
        if (!acc || typeof acc !== 'object') return;
        if (nickKeyOf(acc.nick) === oldKey || nickKeyOf(k) === oldKey) {
          delete S.accounts[k];
          acc.nick = newNick; acc.key = newKey;
          if (isOld(acc.aux)) acc.aux = newNick;
          S.accounts[newKey] = acc;
        } else if (isOld(acc.aux)) {
          acc.aux = newNick;
        }
      });
    }
    if (S.profiles && typeof S.profiles === 'object' && oldKey !== newKey && S.profiles[oldKey]) {
      S.profiles[newKey] = S.profiles[newKey] || S.profiles[oldKey];
      delete S.profiles[oldKey];
    }
    if (S.session && isOld(S.session.nick)) S.session.nick = newNick;
    if (nickKeyOf(SELF_NICK) === oldKey) SELF_NICK = newNick;
    if (isOld(S.savedLoginId)) S.savedLoginId = newNick;
    if (S.profile && typeof S.profile === 'object' && isOld(S.profile.nick)) {
      S.profile.nick = newNick;
      S.profile.initials = newNick.slice(0, 2).toUpperCase();
      S.profile.tag = '@' + newNick.toLowerCase().replace(/[^a-z0-9._]/g, '');
    }
    if (Array.isArray(S.auxRecruited)) S.auxRecruited.forEach(function (r) { if (r && isOld(r.nick)) r.nick = newNick; });
  }

  /* Depois que o servidor renomeia, a sessão local passa a usar o novo ID. */
  function syncSessionAfterServerRename(oldNick, newNick) {
    var oldKey = nickKeyOf(oldNick), newKey = nickKeyOf(newNick);
    if (S.session && nickKeyOf(S.session.nick) === oldKey) S.session.nick = newNick;
    if (nickKeyOf(SELF_NICK) === oldKey) SELF_NICK = newNick;
    if (S.savedLoginId && nickKeyOf(S.savedLoginId) === oldKey) S.savedLoginId = newNick;
    if (S.profiles && typeof S.profiles === 'object' && oldKey !== newKey && S.profiles[oldKey]) {
      S.profiles[newKey] = S.profiles[newKey] || S.profiles[oldKey];
      delete S.profiles[oldKey];
    }
    if (S.profile && typeof S.profile === 'object' && S.profile.nick && nickKeyOf(S.profile.nick) === oldKey) {
      S.profile.nick = newNick;
      S.profile.initials = newNick.slice(0, 2).toUpperCase();
      S.profile.tag = '@' + newNick.toLowerCase().replace(/[^a-z0-9._]/g, '');
    }
  }

  function submitAdminMember(form) {
    var nick = form.dataset.nick;
    var m = getMember(nick);
    if (!m) return;
    if (form.dataset.busy === '1') return;
    var fd = new FormData(form);
    function numVal(name, min, intOnly) {
      var v = parseFloat(fd.get(name));
      if (!isFinite(v)) v = 0;
      v = Math.max(min, v);
      return intOnly ? Math.round(v) : round2(v);
    }
    var isSelf = nick === SELF_NICK;
    var role = isSelf ? m.role : String(fd.get('role') || m.role);
    if (['Membro', 'Auxiliar', 'Master', 'Banido'].indexOf(role) === -1) role = m.role;
    var status = String(fd.get('status') || m.status);
    if (['Aprovada', 'Pendente', 'Suspensa', 'Bloqueada'].indexOf(status) === -1) status = 'Aprovada';
    var hasPbRankField = fd.get('pbRank') != null;
    var pbRankRaw = String(fd.get('pbRank') || '').trim().toLowerCase();
    var validPbRank = '';
    if (hasPbRankField) {
      (D.pbPatents || []).forEach(function (p) { if (p && String(p.key || '').toLowerCase() === pbRankRaw) validPbRank = p.key; });
    }
    var patente = null;
    if (hasPbRankField) {
      patente = validPbRank ? (pbPatenteCodeForKey(validPbRank) || null) : null;
    } else {
      var patenteRaw = String(fd.get('patente') || '').trim().toLowerCase();
      patente = patenteRaw || null;
    }
    var patch = {
      status: status, patente: patente,
      points: numVal('points', 0, true), wins: numVal('wins', 0, true), losses: numVal('losses', 0, true),
      kills: numVal('kills', 0, true), deaths: numVal('deaths', 0, true), assists: numVal('assists', 0, true),
      spinsTotal: numVal('spinsTotal', 0, true),
      photo: validPhoto(fd.get('photo'))
    };
    if (hasPbRankField) { patch.pbRank = validPbRank || ''; patch.pbRankAt = Date.now(); }
    var fg = numVal('fg', 0, false);
    var bonusSpins = numVal('bonusSpins', 0, true);
    var newPass = String(fd.get('newPassword') || '');
    var newPass2 = String(fd.get('newPassword2') || '');
    if (newPass || newPass2) {
      if (newPass.length < 6) { toast('Senha curta', 'Use pelo menos 6 caracteres.', 'gold'); return; }
      if (newPass !== newPass2) { toast('Senhas diferentes', 'Confirme a mesma senha nos dois campos.', 'gold'); return; }
    }

    var oldNick = m.nick;
    var rawNewNick = String(fd.get('newNick') == null ? oldNick : fd.get('newNick')).trim();
    if (!rawNewNick) { toast('Informe o nick/ID', 'O campo Novo nick / ID não pode ficar vazio.', 'gold'); return; }
    var newNick = validNewNickInput(rawNewNick);
    if (!newNick) { toast('Nick inválido', 'Use de 2 a 32 caracteres, sem ";" ou caracteres de controle.', 'gold'); return; }
    var oldKey = nickKeyOf(oldNick), newKey = nickKeyOf(newNick);
    var willRename = newNick !== oldNick || newKey !== oldKey;
    if (willRename) {
      var conflictMember = (D.members || []).some(function (x) {
        if (!x || nickKeyOf(x.nick) === oldKey) return false;
        return nickKeyOf(x.nick) === newKey;
      });
      var conflictPlayer = (D.players || []).some(function (x) {
        if (!x) return false;
        if (x.key === oldKey || (x.account && nickKeyOf(x.account) === oldKey)) return false;
        return x.key === newKey || nickKeyOf(x.nick) === newKey;
      });
      var conflictAdmin = Object.keys((S.adminData && S.adminData.members) || {}).some(function (k) {
        var kk = nickKeyOf(k);
        return kk === newKey && kk !== oldKey;
      });
      var conflictAlias = newKey !== oldKey && Object.keys((S.adminData && S.adminData.renames) || {}).some(function (k) {
        return nickKeyOf(k) === newKey;
      });
      if (conflictMember || conflictPlayer || conflictAdmin || conflictAlias) {
        toast('Nick já pertence a outro jogador', conflictAlias ? 'Este nick/ID foi usado por outro membro e está reservado como alias.' : 'A troca foi interrompida para conferência. Nada foi alterado.', 'gold');
        return;
      }
    }

    function applyEdits(targetNick) {
      var A = S.adminData = normalizeAdminData(S.adminData);
      var targetIsSelf = nickKeyOf(targetNick) === nickKeyOf(SELF_NICK);
      if (targetIsSelf) {
        S.fg = fg;
        S.bonusSpins = bonusSpins;
        if (hasPbRankField) S.pbRank = validPbRank || '';
        if (S.profile) {
          if (patch.photo) S.profile.photo = patch.photo;
          else delete S.profile.photo;
        }
        A.members[targetNick] = Object.assign({}, A.members[targetNick] || {}, patch);
        delete A.members[targetNick].fg;
        delete A.members[targetNick].bonusSpins;
        delete A.members[targetNick].role;
      } else {
        A.members[targetNick] = Object.assign({}, A.members[targetNick] || {}, patch, { role: role, fg: fg, bonusSpins: bonusSpins });
      }
      if (hasPbRankField && !validPbRank) delete A.members[targetNick].pbRank;
      Object.keys(A.members).forEach(function (k) {
        if (k !== targetNick && nickKeyOf(k) === oldKey) delete A.members[k];
      });
      if (newPass || newPass2) {
        if (apiEnabled()) {
          window.FANATIC_API.changePassword(targetNick, newPass)
            .then(function () { toast('Senha alterada!', 'A nova senha vale para ' + targetNick + '.', 'gold'); })
            .catch(function (e) { toast('Não foi possível alterar a senha', e.message || 'Tente novamente.', 'gold'); });
        } else {
          hashPassword(newPass, null, function (h) {
            var k = accountKey(targetNick);
            S.accounts[k] = Object.assign({ key: k, nick: targetNick }, S.accounts[k] || {}, h);
            save();
          });
        }
        adminLog('Senha da conta ' + targetNick + ' alterada pelo ADM.', 'WARN', 'gold');
      }
      if (role === 'Auxiliar' && !S.auxWallets[targetNick]) {
        // Novo auxiliar já recebe a carteira de distribuição.
        S.auxWallets[targetNick] = { fg: 100, spins: 100, at: Date.now() };
        adminLog('Carteira de distribuição criada para o novo auxiliar ' + targetNick + ' (100 FG + 100 giros).', 'GOLD', 'gold');
      }
      adminLog('Conta editada: ' + targetNick + ' • ' + role + ' • ' + status + ' • ' + fmt(fg) + ' FG • ' + bonusSpins + ' giros bônus.', 'INFO', 'neon');
      save();
      closeModal();
      applyAdminData();
      refresh();
      toast('Conta atualizada!', 'As alterações de ' + targetNick + ' já valem em todo o protótipo.', 'neon');
    }

    if (!willRename) {
      applyEdits(oldNick);
      return;
    }

    function proceedRename() {
      form.dataset.busy = '1';
      if (!apiEnabled() || !window.FANATIC_API.renamePlayer) {
        applyLocalNickRename(oldNick, newNick);
        syncSessionAfterServerRename(oldNick, newNick);
        adminLog('Nick/ID alterado pelo ADM: ' + oldNick + ' → ' + newNick + '.', 'GOLD', 'gold');
        applyEdits(newNick);
        try { refreshTeamPresence(); } catch (ePresence) {}
        return;
      }
      window.FANATIC_API.renamePlayer(oldNick, newNick).then(function (res) {
        return fetch('/api/site', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(function (out) {
            if (out && out.ok && out.data) {
              sharedVersion = out.updatedAt || null;
              applySharedSite(out.data);
            } else {
              applyLocalNickRename(oldNick, newNick);
            }
            syncSessionAfterServerRename(oldNick, newNick);
            applyEdits(newNick);
            try { refreshTeamPresence(); } catch (ePresence2) {}
          });
      }).catch(function (err) {
        form.dataset.busy = '';
        toast('Não foi possível alterar o nick/ID', (err && err.message) || 'Tente novamente.', 'gold');
      });
    }

    var selfWarning = nickKeyOf(oldNick) === nickKeyOf(SELF_NICK)
      ? ' Você está alterando o seu próprio ID: use o novo nick para entrar da próxima vez.'
      : '';
    confirmModal({
      tone: 'gold',
      icon: 'user',
      eyebrow: 'Trocar nick / ID',
      title: 'Alterar nick de ' + oldNick + '?',
      confirmLabel: 'Alterar para ' + newNick,
      body: '<p>O nick/ID <strong>' + esc(oldNick) + '</strong> será alterado para <strong>' + esc(newNick) + '</strong>.</p>' +
        '<p class="txt-sm muted">A conta, o login e todas as referências (histórico, prints, ranking, bônus, mascote, bingo e carteiras) passam para o novo nick. O nick antigo fica salvo como alias.' + selfWarning + '</p>',
      onConfirm: proceedRename
    });
  }

  function submitAdminAddFg(form) {
    var nick = form.dataset.nick;
    var m = getMember(nick);
    if (!m) return;
    var fd = new FormData(form);
    var amount = round2(parseFloat(fd.get('amount')));
    if (!isFinite(amount) || amount <= 0) {
      toast('Valor inválido', 'Informe um valor de FG maior que zero.', 'gold');
      return;
    }
    var reason = String(fd.get('reason') || '').trim().slice(0, 80) || 'Crédito ADM';
    if (nick === SELF_NICK) {
      S.fg = round2(S.fg + amount);
      addLedger('admin', 'Crédito ADM: ' + reason, amount, 'fg');
    } else {
      var ov = Object.assign({}, S.adminData.members[nick] || {});
      ov.fg = round2(m.fg + amount);
      ov.prizeQueue = Array.isArray(ov.prizeQueue) ? ov.prizeQueue.slice() : [];
      ov.prizeQueue.push({ id: makePrizeId(), type: 'fg', qty: amount, label: '+' + fmt(amount) + ' FG', note: reason, source: 'Crédito ADM', by: SELF_NICK, at: Date.now() });
      if (ov.prizeQueue.length > 60) ov.prizeQueue = ov.prizeQueue.slice(-60);
      S.adminData.members[nick] = ov;
    }
    adminLog('+' + fmt(amount) + ' FG para ' + nick + ' (' + reason + ').', 'GOLD', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('FG adicionados!', '+' + fmt(amount) + ' FG creditados em ' + nick + '.', 'gold');
  }

  function submitAdminAddSpins(form) {
    var nick = form.dataset.nick;
    var m = getMember(nick);
    if (!m) return;
    var fd = new FormData(form);
    var amount = Math.round(parseFloat(fd.get('amount')));
    if (!isFinite(amount) || amount <= 0) {
      toast('Quantidade inválida', 'Informe um número inteiro de giros maior que zero.', 'gold');
      return;
    }
    var reason = String(fd.get('reason') || '').trim().slice(0, 80) || 'Bônus ADM';
    if (nick === SELF_NICK) {
      S.bonusSpins = Math.round(Number(S.bonusSpins) || 0) + amount;
    } else {
      var ov = Object.assign({}, S.adminData.members[nick] || {});
      ov.bonusSpins = Math.round(Number(m.bonusSpins) || 0) + amount;
      ov.prizeQueue = Array.isArray(ov.prizeQueue) ? ov.prizeQueue.slice() : [];
      ov.prizeQueue.push({ id: makePrizeId(), type: 'spins', qty: amount, label: '+' + fmt(amount) + ' giro' + (amount === 1 ? '' : 's') + ' bônus na Roleta', note: reason, source: 'Crédito ADM', by: SELF_NICK, at: Date.now() });
      if (ov.prizeQueue.length > 60) ov.prizeQueue = ov.prizeQueue.slice(-60);
      S.adminData.members[nick] = ov;
    }
    adminLog('+' + fmt(amount) + ' giros bônus para ' + nick + ' (' + reason + ').', 'GOLD', 'gold');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Giros bônus adicionados!', '+' + fmt(amount) + ' giro' + (amount > 1 ? 's' : '') + ' para ' + nick + '.', 'primary');
  }

  function submitAdminProduct(form) {
    var id = form.dataset.id;
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var desc = String(fd.get('desc') || '').trim();
    var price = Math.round(parseFloat(fd.get('price')));
    if (!name || !desc || !isFinite(price) || price < 0) {
      toast('Dados inválidos', 'Preencha nome, descrição e um preço válido (0 ou mais).', 'gold');
      return;
    }
    var category = String(fd.get('category') || 'reetfps');
    var catObj = D.storeCategories.filter(function (c) { return c.id === category; })[0];
    var oldPrice = Math.round(parseFloat(fd.get('oldPrice')));
    if (!isFinite(oldPrice) || oldPrice < 0) oldPrice = 0;
    var promoActive = String(fd.get('promoActive') || 'false') === 'true';
    var promoMode = String(fd.get('promoMode') || 'time') === 'units' ? 'units' : 'time';
    var promoEndsAt = 0;
    var promoUnits = 0;
    if (promoActive) {
      if (!(oldPrice > price)) {
        toast('Preço antigo inválido', 'Para ativar a promoção, informe um Preço antigo maior que o preço promocional.', 'gold');
        return;
      }
      if (promoMode === 'time') {
        var promoEndRaw = String(fd.get('promoEndsAt') || '').trim();
        var promoEndTs = promoEndRaw ? new Date(promoEndRaw).getTime() : NaN;
        if (!isFinite(promoEndTs) || promoEndTs <= Date.now() + 30000) {
          toast('Fim da promoção inválido', 'Escolha uma data e hora futuras para o cronômetro da promoção.', 'gold');
          return;
        }
        promoEndsAt = Math.round(promoEndTs);
      } else {
        promoUnits = Math.round(parseFloat(fd.get('promoUnits')));
        if (!isFinite(promoUnits) || promoUnits < 1) {
          toast('Unidades inválidas', 'Informe pelo menos 1 unidade para a promoção por unidades vendidas.', 'gold');
          return;
        }
      }
    }
    var existingProduct = id ? (S.adminData.products[id] || {}) : {};
    var promoCampaign = '';
    if (promoActive) {
      if (existingProduct.promoActive === true && existingProduct.promoMode === promoMode && existingProduct.promoCampaign) {
        promoCampaign = String(existingProduct.promoCampaign);
      } else {
        promoCampaign = 'pc' + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100);
      }
    }
    var selo = readSeloForm(fd, 'badge');
    var patch = {
      name: name,
      desc: desc,
      price: price,
      oldPrice: oldPrice,
      currency: 'fg',
      category: category,
      catLabel: catObj ? catObj.label : 'Item',
      badge: selo.badge,
      badgeStyle: selo.badgeStyle,
      badgeBg: selo.badgeBg,
      badgeText: selo.badgeText,
      badgeBorder: selo.badgeBorder,
      effect: String(fd.get('effect') || ''),
      consumable: String(fd.get('consumable')) !== 'false',
      icon: String(fd.get('icon') || 'zap'),
      media: String(fd.get('media') || 'neon'),
      active: String(fd.get('active')) !== 'false',
      promoActive: promoActive,
      promoMode: promoActive ? promoMode : 'time',
      promoEndsAt: promoActive && promoMode === 'time' ? promoEndsAt : 0,
      promoUnits: promoActive && promoMode === 'units' ? promoUnits : 0,
      promoCampaign: promoCampaign
    };
    if (!id) {
      id = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10);
      patch.custom = true;
      S.adminData.products[id] = Object.assign({ id: id }, patch);
      adminLog('Item adicionado à Loja: ' + name + ' • ' + fmt(price) + ' FG.', 'INFO', 'neon');
      save();
      closeModal();
      applyAdminData();
      refresh();
      toast('Item adicionado!', '"' + name + '" já está à venda na Loja' + (patch.active ? '' : ' (marcado como inativo)') + '.', 'neon');
      return;
    }
    var existing = S.adminData.products[id] || {};
    S.adminData.products[id] = Object.assign({}, existing, patch, { custom: !!existing.custom });
    adminLog('Item da Loja editado: ' + name + ' • ' + fmt(price) + ' FG.', 'INFO', 'neon');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Item atualizado!', '"' + name + '" já está com os novos dados na Loja.', 'neon');
  }

  function submitAdminDraw(form) {
    var id = form.dataset.id;
    var fd = new FormData(form);
    var title = String(fd.get('title') || '').trim();
    var prizeLabel = String(fd.get('prizeLabel') || '').trim();
    var desc = String(fd.get('desc') || '').trim();
    var ticketFg = Math.round(parseFloat(fd.get('ticketFg')));
    var freeTickets = Math.round(parseFloat(fd.get('freeTickets')));
    var participants = Math.round(parseFloat(fd.get('participants')));
    var mins = Math.round(parseFloat(fd.get('endsInMin')));
    if (!title || !prizeLabel || !desc || !isFinite(ticketFg) || ticketFg < 0) {
      toast('Dados inválidos', 'Preencha título, prêmio, descrição e um custo de bilhete válido.', 'gold');
      return;
    }
    if (!isFinite(freeTickets) || freeTickets < 0) freeTickets = 0;
    if (!isFinite(participants) || participants < 0) participants = 0;
    if (!isFinite(mins) || mins < 1) mins = 1;
    var selo = readSeloForm(fd, 'badge');
    var patch = {
      title: title, prizeLabel: prizeLabel, desc: desc, ticketFg: ticketFg,
      freeTickets: freeTickets, participants: participants, endsInMin: mins,
      badge: selo.badge, badgeStyle: selo.badgeStyle,
      badgeBg: selo.badgeBg, badgeText: selo.badgeText, badgeBorder: selo.badgeBorder
    };
    if (!id) {
      var nid = 'cd' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10);
      S.adminData.draws[nid] = Object.assign({
        id: nid, custom: true, icon: 'ticket', tone: 'gold', featured: false, art: ''
      }, patch);
      S.deadlines['draw-' + nid] = Date.now() + mins * 60000;
      adminLog('Sorteio criado: ' + title + ' • prêmio ' + prizeLabel + ' • encerra em ' + mins + ' min.', 'INFO', 'neon');
      save();
      closeModal();
      applyAdminData();
      refresh();
      toast('Sorteio criado!', '"' + title + '" já está aberto em Sorteios e no card Eventos ativos.', 'gold');
      return;
    }
    S.adminData.draws[id] = Object.assign({}, S.adminData.draws[id] || {}, patch);
    S.deadlines['draw-' + id] = Date.now() + mins * 60000;
    adminLog('Sorteio editado: ' + title + ' • prêmio ' + prizeLabel + ' • encerra em ' + mins + ' min.', 'INFO', 'neon');
    save();
    closeModal();
    applyAdminData();
    refresh();
    toast('Sorteio atualizado!', 'O contador de "' + title + '" foi reiniciado para ' + mins + ' minuto' + (mins > 1 ? 's' : '') + '.', 'neon');
  }

  /* Realiza o sorteio: escolhe um ganhador, encerra o prazo e registra o resultado. */
  function runDraw(id) {
    var d = D.draws.filter(function (x) { return x.id === id; })[0];
    if (!d) return;
    var existing = S.drawResults && S.drawResults[id];
    if (existing) {
      openDrawResultModal(d, existing);
      return;
    }
    confirmModal({
      title: 'Realizar o sorteio?',
      eyebrow: 'Sorteio • ' + esc(d.title),
      icon: 'wheel',
      tone: 'gold',
      confirmLabel: 'Sortear agora',
      body: '<p>O sorteio <strong>' + esc(d.title) + '</strong> será encerrado e um ganhador será escolhido entre os participantes.</p>' +
        '<p class="txt-sm muted">Prêmio: ' + esc(d.prizeLabel) + '. A escolha é aleatória e fica registrada no painel.</p>',
      onConfirm: function () {
        var pool = (D.players && D.players.length ? D.players : D.members).map(function (p) { return p.nick; });
        var myTickets = toInt(S.tickets[id], 0, 0);
        for (var i = 0; i < myTickets; i++) pool.push(D.user.nick);
        var winner = pool.length ? pool[Math.floor(Math.random() * pool.length)] : D.user.nick;
        S.drawResults = S.drawResults || {};
        S.drawResults[id] = { winner: winner, at: Date.now(), prize: d.prizeLabel };
        S.deadlines['draw-' + id] = Date.now() - 1000;
        save();
        applyAdminData();
        refresh();
        toast('Sorteio realizado!', 'Ganhador de "' + d.title + '": ' + winner + '.', 'gold');
        setTimeout(function () { openDrawResultModal(d, S.drawResults[id]); }, 80);
      }
    });
  }

  function openDrawResultModal(d, result) {
    openModal({
      tone: 'gold',
      icon: 'trophy',
      eyebrow: 'Resultado do sorteio',
      title: 'Temos um ganhador!',
      body:
        '<div class="result-hero">' +
          '<span class="result-hero__icon">' + icon('ticket') + '</span>' +
          '<span class="result-hero__label">' + esc(d.title) + '</span>' +
          '<span class="result-hero__value">' + esc(result.winner) + '</span>' +
          '<span class="result-hero__desc">Prêmio: ' + esc(result.prize || d.prizeLabel) + ' • sorteado em ' + U.dateTime(new Date(result.at).toISOString().slice(0, 16).replace('T', ' ')) + '.</span>' +
        '</div>' +
        '<div class="notice" style="margin-top:14px">' + icon('info') + '<span>O resultado fica registrado na aba Sorteios do ADM e na lista de ganhadores da página de Sorteios.</span></div>',
      foot: '<button class="btn btn--secondary" type="button" data-action="close-modal">Fechar</button>' +
            '<button class="btn btn--gold" type="button" data-action="adm-tab" data-tab="draws">' + icon('ticket') + 'Ver no ADM</button>'
    });
    var iconEl = document.querySelector('#modalRoot .result-hero__icon');
    if (iconEl) iconEl.classList.add('result-hero__icon--gold');
  }

  function submitAdminTier(form) {
    var key = form.dataset.key;
    var fd = new FormData(form);
    var rank = String(fd.get('rank') || '').trim();
    var title = String(fd.get('title') || '').trim();
    var text = String(fd.get('text') || '').trim();
    var value = Math.round(parseFloat(fd.get('value')));
    if (!rank || !title || !text || !isFinite(value) || value < 0) {
      toast('Dados inválidos', 'Preencha colocação, título, descrição e valor (0 ou mais).', 'gold');
      return;
    }
    var patch = {
      rank: rank, title: title, text: text, value: value,
      rewardType: ['fg', 'reet', 'cash'].indexOf(String(fd.get('rewardType'))) !== -1 ? String(fd.get('rewardType')) : 'fg',
      active: String(fd.get('active')) !== 'false'
    };
    if (key && /^\d+$/.test(key) && BASE.seasonTiers[parseInt(key, 10)]) {
      S.adminData.seasonTiers[key] = Object.assign({}, S.adminData.seasonTiers[key] || {}, patch);
      adminLog('Premiação por colocação editada: ' + rank + ' • ' + title + ' • ' + fmt(value) + ' FG.', 'INFO', 'neon');
      save(); closeModal(); applyAdminData(); refresh();
      toast('Premiação atualizada!', rank + ' • ' + title + ' valendo ' + fmt(value) + ' FG.', 'neon');
      return;
    }
    if (key && /^c/.test(key) && S.adminData.seasonTiers[key]) {
      S.adminData.seasonTiers[key] = Object.assign({}, S.adminData.seasonTiers[key], patch, { custom: true, key: key });
      adminLog('Premiação por colocação editada: ' + rank + ' • ' + title + ' • ' + fmt(value) + ' FG.', 'INFO', 'neon');
      save(); closeModal(); applyAdminData(); refresh();
      toast('Premiação atualizada!', rank + ' • ' + title + ' valendo ' + fmt(value) + ' FG.', 'neon');
      return;
    }
    var nk = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10);
    S.adminData.seasonTiers[nk] = Object.assign({ key: nk, custom: true }, patch);
    adminLog('Faixa de premiação adicionada: ' + rank + ' • ' + title + ' • ' + fmt(value) + ' FG.', 'INFO', 'neon');
    save(); closeModal(); applyAdminData(); refresh();
    toast('Faixa adicionada!', rank + ' • ' + title + ' valendo ' + fmt(value) + ' FG.', 'neon');
  }

  function submitAdminPremium(form) {
    var key = form.dataset.key;
    var fd = new FormData(form);
    var title = String(fd.get('title') || '').trim();
    var text = String(fd.get('text') || '').trim();
    var selo = readSeloForm(fd, 'tag');
    if (!title || !text || !selo.tag) {
      toast('Dados inválidos', 'Preencha título, descrição e selo do prêmio.', 'gold');
      return;
    }
    var patch = {
      title: title, text: text, tag: selo.tag,
      place: ['top1', 'top2', 'top3', 'top4-10'].indexOf(String(fd.get('place'))) !== -1 ? String(fd.get('place')) : 'top1',
      badgeStyle: selo.badgeStyle,
      badgeBg: selo.badgeBg, badgeText: selo.badgeText, badgeBorder: selo.badgeBorder,
      active: String(fd.get('active')) !== 'false'
    };
    if (key && /^\d+$/.test(key) && BASE.premiumPrizes[parseInt(key, 10)]) {
      S.adminData.premiumPrizes[key] = Object.assign({}, S.adminData.premiumPrizes[key] || {}, patch);
      adminLog('Prêmio em destaque editado: ' + title + ' (' + selo.tag + ').', 'INFO', 'neon');
      save(); closeModal(); applyAdminData(); refresh();
      toast('Prêmio atualizado!', '"' + title + '" já aparece em Premiações.', 'gold');
      return;
    }
    if (key && /^c/.test(key) && S.adminData.premiumPrizes[key]) {
      S.adminData.premiumPrizes[key] = Object.assign({}, S.adminData.premiumPrizes[key], patch, { custom: true, key: key });
      adminLog('Prêmio em destaque editado: ' + title + ' (' + selo.tag + ').', 'INFO', 'neon');
      save(); closeModal(); applyAdminData(); refresh();
      toast('Prêmio atualizado!', '"' + title + '" já aparece em Premiações.', 'gold');
      return;
    }
    var nk = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10);
    S.adminData.premiumPrizes[nk] = Object.assign({ key: nk, custom: true, icon: 'crown' }, patch);
    adminLog('Prêmio em destaque adicionado: ' + title + ' (' + selo.tag + ').', 'INFO', 'neon');
    save(); closeModal(); applyAdminData(); refresh();
    toast('Prêmio adicionado!', '"' + title + '" já aparece em Premiações.', 'gold');
  }

  function submitAdminAchievement(form) {
    var id = form.dataset.id;
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var desc = String(fd.get('desc') || '').trim();
    var reward = Math.round(parseFloat(fd.get('reward')));
    var goal = Math.round(parseFloat(fd.get('goal')));
    if (!name || !desc || !isFinite(reward) || reward < 0 || !isFinite(goal) || goal < 1) {
      toast('Dados inválidos', 'Preencha nome, descrição, recompensa (0 ou mais) e meta (1 ou mais).', 'gold');
      return;
    }
    var active = String(fd.get('active')) !== 'false';
    if (!id) {
      var kind = String(fd.get('kind') || '');
      var nid = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10);
      var fresh = {
        id: nid, key: nid, custom: true, name: name, desc: desc,
        reward: reward, goal: goal, progress: 0,
        icon: String(fd.get('icon') || 'medal'), active: active
      };
      if (kind) fresh.dynamic = kind;
      S.adminData.achievements[nid] = fresh;
      adminLog('Conquista adicionada: ' + name + ' • +' + fmt(reward) + ' FG • meta ' + goal + '.', 'INFO', 'neon');
      save(); closeModal(); applyAdminData(); refresh();
      toast('Conquista adicionada!', '"' + name + '" já está valendo em Premiações.', 'neon');
      return;
    }
    var cur = D.achievements.filter(function (x) { return x.id === id; })[0];
    if (!cur) return;
    var base = BASE.achievements.filter(function (x) { return x.id === id; })[0] || null;
    var existing = S.adminData.achievements[id] || {};
    var ov = { name: name, desc: desc, reward: reward, goal: goal, icon: String(fd.get('icon') || 'medal'), active: active };
    if (!cur.dynamic) {
      var progress = Math.round(parseFloat(fd.get('progress')));
      if (!isFinite(progress) || progress < 0) progress = 0;
      if (fd.get('progress') != null) ov.progress = progress;
    }
    S.adminData.achievements[id] = Object.assign({}, existing, ov, { custom: !!existing.custom || !base });
    adminLog('Conquista editada: ' + name + ' • +' + fmt(reward) + ' FG • meta ' + goal + '.', 'INFO', 'neon');
    save(); closeModal(); applyAdminData(); refresh();
    toast('Conquista atualizada!', '"' + name + '" já está valendo em Premiações.', 'neon');
  }

  function normalizeWeights(weights) {
    var clean = weights.map(function (w) { return Math.max(0, Number(w) || 0); });
    var total = clean.reduce(function (a, b) { return a + b; }, 0);
    if (total <= 0) return clean.map(function () { return 0; });
    var scaled = clean.map(function (w, i) {
      var exact = (w / total) * 100;
      return { i: i, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    var used = scaled.reduce(function (a, x) { return a + x.floor; }, 0);
    var rest = 100 - used;
    scaled.slice().sort(function (a, b) { return (b.frac - a.frac) || (a.i - b.i); }).forEach(function (x, k) {
      if (k < rest) scaled[x.i].floor += 1;
    });
    return scaled.map(function (x) { return x.floor; });
  }

  function submitAdminSeason(form) {
    var fd = new FormData(form);
    function txt(name, fallback) { var v = String(fd.get(name) || '').trim(); return v || fallback; }
    function num(name, fallback, min) { var v = parseFloat(fd.get(name)); if (!isFinite(v)) v = fallback; return Math.max(min, Math.round(v)); }
    var days = Math.max(1, Math.min(365, num('daysLeft', 12, 1)));
    var curDays = Math.max(1, Math.ceil((S.deadlines.seasonEnd - Date.now()) / DAY));
    S.adminData.season = Object.assign({}, S.adminData.season || {}, {
      number: txt('number', BASE.season.number).slice(0, 6),
      year: txt('year', BASE.season.year).slice(0, 9),
      name: txt('name', BASE.season.name).slice(0, 40),
      prizePool: num('prizePool', BASE.season.prizePool, 0),
      participants: num('participants', BASE.season.participants, 0),
      matches: num('matches', BASE.season.matches, 0),
      startLabel: txt('startLabel', BASE.season.startLabel).slice(0, 30),
      endLabel: txt('endLabel', BASE.season.endLabel).slice(0, 30)
    });
    if (days !== curDays) S.deadlines.seasonEnd = Date.now() + days * DAY;
    adminLog('Temporada atualizada: ' + S.adminData.season.number + ' • ' + S.adminData.season.name + ' • prêmios ' + fmt(S.adminData.season.prizePool) + ' FG.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Temporada atualizada!', 'Temporada ' + S.adminData.season.number + ' • ' + S.adminData.season.name + ' já está valendo.', 'neon');
  }

  function submitAdminScoring(form) {
    var fd = new FormData(form);
    var ov = {};
    var changed = [];
    BASE.scoring.forEach(function (b, i) {
      var value = String(fd.get('value-' + i) || '').trim() || b.value;
      if (/^\d/.test(value)) value = '+' + value;
      var label = String(fd.get('label-' + i) || '').trim() || b.label;
      ov[i] = { value: value.slice(0, 8), label: label.slice(0, 40) };
      changed.push(label + ' ' + value);
    });
    S.adminData.scoring = ov;
    adminLog('Regras de pontuação atualizadas: ' + changed.join(', ') + '.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Pontuação atualizada!', 'As regras de "Como pontuar" já foram salvas.', 'neon');
  }

  function submitAdminRoulette(form) {
    var fd = new FormData(form);
    var cost = Math.round(parseFloat(fd.get('cost')));
    if (!isFinite(cost) || cost < 1) {
      toast('Custo inválido', 'O custo por giro precisa ser 1 FG ou mais.', 'gold');
      return;
    }
    var values = [], weights = [];
    BASE.roulette.segments.forEach(function (b, i) {
      var v = Math.round(parseFloat(fd.get('value-' + i)));
      var w = parseFloat(fd.get('weight-' + i));
      values.push(isFinite(v) && v >= 0 ? v : b.value);
      weights.push(isFinite(w) && w >= 0 ? w : b.weight);
    });
    if (weights.reduce(function (a, b) { return a + b; }, 0) <= 0) {
      toast('Chances inválidas', 'Informe pelo menos uma faixa com chance maior que zero.', 'gold');
      return;
    }
    var norm = normalizeWeights(weights);
    var segments = BASE.roulette.segments.map(function (b, i) { return { value: values[i], weight: norm[i] }; });
    S.adminData.roulette = { cost: cost, segments: segments };
    var maxV = Math.max.apply(null, values);
    adminLog('Roleta atualizada: ' + cost + ' FG por giro • prêmio máximo ' + fmt(maxV) + ' FG.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Roleta atualizada!', 'Giro por ' + cost + ' FG • prêmio máximo de ' + fmt(maxV) + ' FG.', 'gold');
  }

  function submitAdminGoal(form) {
    var fd = new FormData(form);
    var label = String(fd.get('label') || '').trim();
    var target = Math.round(parseFloat(fd.get('target')));
    var sales = Math.round(parseFloat(fd.get('sales')));
    if (!label || !isFinite(target) || target < 1 || !isFinite(sales) || sales < 0) {
      toast('Dados inválidos', 'Informe título, meta (1 ou mais) e vendidos (0 ou mais).', 'gold');
      return;
    }
    S.adminData.storeGoal = { label: label.slice(0, 60), target: target };
    S.storeSales = sales;
    adminLog('Meta da Loja atualizada: ' + label + ' • ' + fmt(sales) + ' de ' + fmt(target) + ' itens.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Meta da Loja atualizada!', fmt(sales) + ' de ' + fmt(target) + ' itens vendidos.', 'gold');
  }

  function submitAdminSections(form) {
    var fd = new FormData(form);
    S.adminData.sections = Object.assign({}, S.adminData.sections || {}, {
      brasileirao: String(fd.get('brasileirao')) !== 'false'
    });
    adminLog('Abas do site atualizadas: Brasileirão ' + (S.adminData.sections.brasileirao ? 'ativo' : 'desativado') + '.', 'INFO', 'neon');
    save();
    applyAdminData();
    if (route === 'brasileirao' && D.sections && D.sections.brasileirao === false) location.hash = '#/inicio';
    refresh();
    toast('Abas atualizadas!', S.adminData.sections.brasileirao ? 'O Brasileirão voltou ao menu.' : 'A aba Brasileirão foi desativada e saiu do menu.', 'neon');
  }

  function submitAdminMatchRules(form) {
    var fd = new FormData(form);
    var lossPoint = toInt(fd.get('lossPoint'), 1, 0);
    var win = {};
    for (var size = 1; size <= 8; size++) {
      var arr = [];
      for (var pos = 1; pos <= size; pos++) arr.push(toInt(fd.get('w' + size + 'p' + pos), 0, 0));
      win[size] = arr;
    }
    var first = Math.max(0, Number(fd.get('fgFirst')) || 0);
    var others = Math.max(0, Number(fd.get('fgOthers')) || 0);
    var windowMin = toInt(fd.get('fgWindow'), D.matchFg ? D.matchFg.windowMin : 60, 1);
    S.adminData.matchPoints = { lossPoint: lossPoint, win: win };
    S.adminData.matchFg = { first: first, others: others, loss: 0, windowMin: windowMin };
    adminLog('Regras de partidas atualizadas: derrota ' + lossPoint + ' pt • FG ' + first + ' / ' + others + ' (resgate ' + windowMin + ' min).', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Regras de partidas salvas!', 'As próximas partidas usam a nova tabela; as antigas mantêm a regra do envio.', 'neon');
  }

  function submitAdminClan(form) {
    var fd = new FormData(form);
    // Aceita 112.360.164, 112 360 164 ou 112360164
    var xp = parseInt(String(fd.get('xp') || '').replace(/\D/g, ''), 10);
    if (!isFinite(xp) || xp < 0) xp = 0;
    var rank = Math.max(0, Math.round(parseFloat(fd.get('rank')) || 0));
    var name = String(fd.get('name') || '').trim().slice(0, 40) || D.clan.name || 'eQuipeeFANATIC';
    var rankName = String(fd.get('rankName') || '').trim().slice(0, 40) || D.clan.rankName || 'BlackOps Battalion';
    S.clan = { name: name, rankName: rankName, xp: xp, rank: rank || null };
    var lv = U.clanLevel(xp);
    adminLog('POP XP do clã atualizado: ' + fmt(xp) + ' XP • nível ' + lv.level + (rank ? ' • TOP ' + rank : '') + '.', 'INFO', 'neon');
    save();
    refresh();
    toast('Meta do Clã atualizada!', fmt(xp) + ' XP • nível ' + lv.level + (rank ? ' • TOP ' + rank : '') + '.', 'gold');
  }

  function submitAdminMissionConfig(form) {
    var fd = new FormData(form);
    var out = { daily: [], weekly: [] };
    ['daily', 'weekly'].forEach(function (scope) {
      D.missionConfig[scope].forEach(function (m) {
        var pre = scope + '-' + m.id;
        var label = String(fd.get(pre + '-label') || '').trim().slice(0, 80) || m.label;
        var targetRaw = Number(fd.get(pre + '-target'));
        var target = isFinite(targetRaw) ? Math.max(1, Math.min(9999, Math.round(targetRaw))) : m.target;
        var rewardRaw = Number(fd.get(pre + '-reward'));
        var reward = isFinite(rewardRaw) ? Math.max(0, Math.min(9999, Math.round(rewardRaw * 100) / 100)) : m.reward;
        out[scope].push({ id: m.id, label: label, hint: m.hint, target: target, reward: reward });
      });
    });
    S.adminData.missionConfig = out;
    S.adminData.missionRewards = null;
    adminLog('Missões atualizadas pelo ADM: ' + out.daily.length + ' diárias e ' + out.weekly.length + ' semanais.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Missões salvas!', 'Nomes, metas e recompensas em FG já valem para todos os membros.', 'gold');
  }

  function submitAdminForm(kind, form) {
    switch (kind) {
      case 'member': submitAdminMember(form); return;
      case 'add-fg': submitAdminAddFg(form); return;
      case 'add-spins': submitAdminAddSpins(form); return;
      case 'product': submitAdminProduct(form); return;
      case 'draw': submitAdminDraw(form); return;
      case 'tier': submitAdminTier(form); return;
      case 'premium': submitAdminPremium(form); return;
      case 'achievement': submitAdminAchievement(form); return;
      case 'season': submitAdminSeason(form); return;
      case 'sections': submitAdminSections(form); return;
      case 'scoring': submitAdminScoring(form); return;
      case 'roulette': submitAdminRoulette(form); return;
      case 'goal': submitAdminGoal(form); return;
      case 'storebuy': submitStoreBuy(form); return;
      case 'deliverorder': submitDeliverOrder(form); return;
      case 'clan': submitAdminClan(form); return;
      case 'matchrules': submitAdminMatchRules(form); return;
      case 'missionconfig': submitAdminMissionConfig(form); return;
      case 'printreview': submitPrintReview(form); return;
      case 'printcorrect': submitPrintCorrection(form); return;
      case 'ailearn': submitAiLearn(form); return;
      case 'rejectprint': submitRejectPrint(form); return;
      case 'renameplayer': submitAdminRenamePlayer(form); return;
      case 'selfnick': submitChangeNick(form); return;
      case 'selfpass': submitChangePassword(form); return;
      case 'pbgoal': submitPbGoal(form); return;
      case 'pblog': submitPbGoalLog(form); return;
      case 'register': submitRegister(form); return;
      case 'recover': submitRecover(form); return;
      case 'auxsend': submitAuxSend(form); return;
      case 'auxwallet': submitAuxWallet(form); return;
      case 'grantprize': submitGrantPrize(form); return;
      case 'prizedist': submitPrizeDist(form); return;
      case 'bingo': submitAdminBingo(form); return;
      default: return;
    }
  }

  function exportReport() {
    var header = ['Nick', 'Cargo', 'Status', 'Patente', 'FG', 'Pontos', 'Vitorias', 'Derrotas', 'Partidas', 'Kills', 'Mortes', 'Assistencias', 'Giros', 'Resultados', 'Giros bonus', 'Criada em (UTC)'];
    function cell(v) {
      var s = String(v == null ? '' : v).replace(/;/g, ',').replace(/[\r\n]+/g, ' ');
      return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var lines = [header.join(';')];
    D.members.forEach(function (m) {
      lines.push([
        m.nick, m.role, m.status, U.patenteFull(m.patente),
        String(m.fg).replace('.', ','), m.points, m.wins, m.losses, m.matches,
        m.kills, m.deaths, m.assists, m.spinsTotal, m.results, m.bonusSpins, U.dateTime(m.createdAt)
      ].map(cell).join(';'));
    });
    try {
      var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'fanatic-arena-contas.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('Relatório exportado!', D.members.length + ' contas exportadas em CSV (fanatic-arena-contas.csv).', 'neon');
    } catch (err) {
      toast('Exportação indisponível', 'Seu navegador bloqueou o download do CSV.', 'gold');
    }
  }

  /* ==========================================================================
     RESET DA DEMO
     ========================================================================== */
  function askResetDemo() {
    closePanels();
    confirmModal({
      tone: 'gold',
      icon: 'rotate-ccw',
      eyebrow: 'Demonstração',
      title: 'Reiniciar dados da demo?',
      confirmLabel: 'Reiniciar tudo',
      body: '<p>Isso apaga <strong>saldo, giros, compras, bilhetes e conquistas resgatadas</strong> desta demonstração e restaura o estado inicial.</p><p class="txt-sm muted">Nenhum dado real do sistema é afetado.</p>',
      onConfirm: function () {
        try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignora */ }
        S = defaultState();
        S.spinning = false;
        applyAdminData();
        save();
        refresh();
        toast('Demonstração reiniciada', 'Saldo, giros, conquistas, compras e edições do ADM voltaram ao estado inicial.', 'neon');
      }
    });
  }

  /* ==========================================================================
     EDITOR ADM — ATIVAR/DESATIVAR, REMOVER E RESTAURAR
     ========================================================================== */
  function admCollection(kind) {
    var A = S.adminData;
    if (kind === 'product') return { bucket: A.products, list: D.products, keyField: 'id', label: 'Item da Loja' };
    if (kind === 'member') return { bucket: A.members, list: D.members, keyField: 'nick', label: 'Membro' };
    if (kind === 'draw') return { bucket: A.draws, list: D.draws, keyField: 'id', label: 'Sorteio' };
    if (kind === 'premium') return { bucket: A.premiumPrizes, list: D.premiumPrizes, keyField: 'key', label: 'Prêmio em destaque' };
    if (kind === 'tier') return { bucket: A.seasonTiers, list: D.seasonTiers, keyField: 'key', label: 'Faixa de premiação' };
    if (kind === 'achievement') return { bucket: A.achievements, list: D.achievements, keyField: 'id', label: 'Conquista' };
    return null;
  }

  function admFind(kind, key) {
    var c = admCollection(kind);
    if (!c) return null;
    return c.list.filter(function (x) { return String(x[c.keyField]) === String(key); })[0] || null;
  }

  function toggleAdmItem(kind, key) {
    var c = admCollection(kind);
    var item = admFind(kind, key);
    if (!c || !item) return;
    var next = item.active === false; // estava inativo → ativa
    var ov = Object.assign({}, c.bucket[key] || {});
    ov.active = next;
    if (item.custom) ov.custom = true;
    c.bucket[key] = ov;
    adminLog(c.label + ' ' + (next ? 'ativado' : 'desativado') + ': ' + (item.name || item.title || key) + '.', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast(next ? 'Ativado!' : 'Desativado!', (item.name || item.title || key) + (next ? ' volta a aparecer no site.' : ' fica oculto, sem perder os dados.'), next ? 'neon' : 'muted');
  }

  function deleteAdmItem(kind, key) {
    var c = admCollection(kind);
    var item = admFind(kind, key);
    if (!c || !item) return;
    var label = item.name || item.title || key;
    var refund = 0;
    var refundQty = 0;
    if (kind === 'draw') {
      refundQty = Number(S.tickets[key]) || 0;
      refund = round2(refundQty * (Number(item.ticketFg) || 0));
    }
    confirmModal({
      title: 'Remover ' + (kind === 'premium' || kind === 'tier' ? 'da lista' : 'do site') + '?',
      eyebrow: 'Painel ADM • ' + esc(label),
      icon: 'trash',
      tone: 'gold',
      confirmLabel: 'Remover',
      body: '<p>O item <strong>' + esc(label) + '</strong> deixa de aparecer no site imediatamente.</p>' +
        (refund > 0
          ? '<p>Você comprou <strong>' + refundQty + ' bilhete(s)</strong> neste sorteio e receberá <strong class="gold">' + fmt(refund) + ' FG</strong> de volta no saldo.</p>'
          : (kind === 'draw' ? '<p class="txt-sm muted">Você não tem bilhetes comprados neste sorteio.</p>' : '')) +
        '<p class="txt-sm muted">' + (item.custom ? 'Ele foi adicionado por você no ADM e será apagado de vez.' : 'Ele é um item original e poderá ser restaurado depois pelo botão "Restaurar removidos".') + '</p>',
      onConfirm: function () {
        if (kind === 'draw') {
          if (refund > 0) {
            S.fg = round2(S.fg + refund);
            addLedger('sorteio', 'Reembolso do sorteio excluído: ' + label, refund, 'fg');
          }
          delete S.tickets[key];
          if (S.ticketNumbers) delete S.ticketNumbers[key];
          if (S.drawResults) delete S.drawResults[key];
          if (S.deadlines) delete S.deadlines['draw-' + key];
        }
        var ov = Object.assign({}, c.bucket[key] || {});
        if (item.custom) delete c.bucket[key];
        else { ov._deleted = true; c.bucket[key] = ov; }
        adminLog(c.label + ' removido: ' + label + (refund > 0 ? ' • ' + fmt(refund) + ' FG reembolsados ao membro.' : '.'), 'WARN', 'gold');
        save();
        applyAdminData();
        refresh();
        toast('Removido', label + ' saiu do site.' + (refund > 0 ? ' ' + fmt(refund) + ' FG devolvidos ao seu saldo.' : '') + (item.custom ? '' : ' Use "Restaurar removidos" para voltar.'), 'muted');
      }
    });
  }

  function restoreAdmItems(kind) {
    var c = admCollection(kind);
    if (!c) return;
    var n = 0;
    Object.keys(c.bucket).forEach(function (k) {
      if (c.bucket[k] && c.bucket[k]._deleted) { delete c.bucket[k]._deleted; n++; }
    });
    if (!n) return;
    adminLog(n + ' ' + c.label.toLowerCase() + '(s) restaurado(s).', 'INFO', 'neon');
    save();
    applyAdminData();
    refresh();
    toast('Itens restaurados!', n + ' item(ns) voltaram a aparecer no site.', 'neon');
  }

  /* ==========================================================================
     DESPACHO DE AÇÕES
     ========================================================================== */
  /* Ações exclusivas do painel ADM: exigem sessão + cargo Master. */
  var ADMIN_ONLY = /^(adm-|view-user|edit-member|delete-member|delete-account|add-fg|add-spins|edit-product|toggle-product|delete-product|restore-removed|add-product|edit-draw|add-draw|run-draw|delete-draw|edit-tier|toggle-tier|delete-tier|add-tier|edit-premium|toggle-premium|delete-premium|add-premium|edit-achievement|toggle-achievement|delete-achievement|add-achievement|rename-player|delete-order|bingo-open|bingo-start|bingo-stop|bingo-cancel|bingo-mode|bingo-next-ball|delete-bingo-history|clear-bingo-history|auto-check-bingo|revoke-print|delete-print|ai-training-sync|ai-train-batch-open|ai-learn-toggle)/;

  function handleAction(action, el, event) {
    if (ADMIN_ONLY.test(action) && (!isMaster() || !isLoggedIn())) {
      toast('Acesso restrito', 'Entre com uma conta Master para usar o painel de administração.', 'gold');
      return;
    }
    /* Conferência de prints pendentes: Master e Auxiliar (no painel deles). */
    var PRINT_REVIEW_ACTIONS = /^(review-print|correct-print|approve-print|reject-print|reanalyze-print|add-print-player|move-print-player)$/;
    if (PRINT_REVIEW_ACTIONS.test(action) && (!isLoggedIn() || !(isMaster() || canAccessAux()))) {
      if (!isLoggedIn()) requireLogin('conferir prints');
      else toast('Acesso restrito', 'Somente Master e Auxiliares conferem prints.', 'gold');
      return;
    }
    switch (action) {
      case 'close-modal': closeModal(); return;
      case 'confirm-modal':
        if (typeof pendingConfirm === 'function') {
          var fn = pendingConfirm;
          pendingConfirm = null;
          fn();
        }
        closeModal();
        return;
      case 'backdrop-close': return;
      case 'copy-text': {
        var copyTxt = String(el.dataset.text || '');
        if (!copyTxt) return 'keep';
        var copied = function () { toast('Copiado!', 'Conteúdo copiado para a área de transferência.', 'gold'); };
        var copyFallback = function () {
          try {
            var ta = document.createElement('textarea');
            ta.value = copyTxt;
            ta.setAttribute('readonly', 'readonly');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            copied();
          } catch (eCopy) { toast('Copie manualmente', copyTxt, 'gold'); }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyTxt).then(copied).catch(copyFallback);
        } else copyFallback();
        return 'keep';
      }
      case 'close-panels': closePanels(); return;
      case 'open-notif-panel': togglePanel('notif'); return 'keep';
      case 'read-all-notifs':
        if (!isLoggedIn()) return 'keep';
        if (!Array.isArray(S.readNotifications)) S.readNotifications = [];
        // Inclui as notificações atuais e qualquer uma recém-gerada (evita
        // sobrar notificação não lida que surgiu entre o render e o clique).
        var allNotifIds = (D.notifications || []).map(function (n) { return n && n.id; });
        try {
          buildNotifications().forEach(function (n) {
            if (n && n.id && allNotifIds.indexOf(n.id) === -1) allNotifIds.push(n.id);
          });
        } catch (eNotifIds) { /* usa a lista atual */ }
        allNotifIds.forEach(function (nid) { markRead(nid); });
        save();
        renderHeaderBits(); renderNotifPanel(); renderRight();
        toast('Notificações marcadas como lidas', null, 'muted');
        return 'keep';
      case 'open-notification': {
        var id = el.dataset.id;
        if (id) { markRead(id); save(); }
        renderHeaderBits(); renderNotifPanel(); renderRight();
        var href = el.dataset.route || '#/inicio';
        var printId = el.dataset.print || '';
        if (el.dataset.admTab) { S.admTab = el.dataset.admTab; save(); }
        closePanels();
        if (location.hash === href) refresh(); else location.hash = href;
        if (printId) {
          setTimeout(function () {
            var det = document.querySelector('[data-print-detail="' + printId + '"]');
            if (det) {
              det.open = true;
              if (det.scrollIntoView) det.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
              // Partida aprovada em print de outro membro: abre a imagem do print.
              try { openPrintImageModal(printId); } catch (ePrint) { /* opcional */ }
            }
          }, 380);
        }
        return 'keep';
      }
      case 'claim-bonus': claimBonus(); return;
      case 'claim-spin-bonus': claimSpinBonus(); return;
      case 'claim-mission': claimMission(el.dataset.id || '', el.dataset.scope || 'daily'); return;
      case 'onboarding-dismiss':
        S.onboarding = S.onboarding || { tourSeen: false, dismissed: false };
        S.onboarding.dismissed = true;
        save(); refresh();
        return;
      case 'open-onboarding-tour': openOnboardingTour(); return;
      case 'react-member': reactToMember(el.dataset.nick || '', el.dataset.emoji || ''); return 'keep';
      case 'activate-gold': activateGold(); return;
      case 'activate-points': activatePoints(); return;
      case 'login-required': openLoginModal(el.dataset.feature); return;
      case 'register-account': {
        var lg = document.getElementById('lgNick');
        openRegisterModal(lg ? lg.value : '');
        return;
      }
      case 'recover-account': {
        var lgR = document.getElementById('lgNick');
        openRecoverModal(lgR ? lgR.value : '');
        return;
      }
      case 'logout-session': logoutSession(); return 'keep';
      case 'open-bingo-card': openCardModal(); return;
      case 'choose-bingo-card': chooseBingoCard(parseInt(el.dataset.index, 10)); return;
      case 'regen-bingo-cards': bingoCardOptions = bingoNewOptions(); renderCardModal(); return;
      case 'bingo-mark': toggleBingoMark(parseInt(el.dataset.n, 10)); return;
      case 'request-bingo': requestBingo(); return;
      case 'toggle-bingo-sound': toggleBingoSound(); return;
      case 'bingo-open': bingoOpenEdition(); return;
      case 'bingo-start': bingoStart(); return;
      case 'bingo-stop': bingoStop(); return;
      case 'bingo-cancel': bingoCancelEdition(); return;
      case 'bingo-next-ball': drawBingoBall(); refresh(); return;
      case 'bingo-mode': bingoSetMode(el.dataset.mode); return;
      case 'auto-check-bingo': autoValidatePendingBingo(); return;
      case 'delete-bingo-history': deleteBingoHistory(parseInt(el.dataset.index, 10)); return;
      case 'clear-bingo-history': clearBingoHistory(); return;
      case 'join-room': joinRoom(el.dataset.id); return;
      case 'leave-room': leaveRoom(el.dataset.id); return;
      case 'watch-room':
        toast('Transmissão ao vivo', 'A partida está acontecendo agora. A sala de transmissão abriria em uma nova janela no sistema completo.', 'gold');
        return;
      case 'filter-rooms':
        S.roomFilter = el.dataset.filter || 'all';
        save();
        refresh();
        return;
      case 'open-create-room': openCreateRoomModal(); return;
      case 'sort-ranking':
        S.rankingSort = el.dataset.sort || 'points';
        save();
        refresh();
        return;
      case 'spin-wheel': spinWheel(); return;
      case 'spin-again':
        closeModal();
        spinWheel();
        return;
      case 'claim-achievement': claimAchievement(el.dataset.id); return;
      case 'claim-all': claimAllAchievements(); return;
      case 'store-category':
        S.storeCategory = el.dataset.cat || 'all';
        save();
        refresh();
        return;
      case 'buy-product': buyProduct(el.dataset.id); return;
      case 'equip-pet': toggleEquipPet(el.dataset.id); return;
      case 'join-draw': joinDraw(el.dataset.id); return;
      case 'edit-profile': if (!requireLogin('editar o perfil')) return; openEditProfile(); return;
      case 'change-nick': if (!requireLogin('alterar o nick')) return; openChangeNickModal(); return;
      case 'change-password': if (!requireLogin('alterar a senha')) return; openChangePasswordModal(); return;
      case 'pb-star-set': {
        var pick = el.closest ? el.closest('.pb-star-pick') : null;
        if (!pick) return;
        var starN = Math.max(1, Math.min(5, parseInt(el.dataset.star, 10) || 1));
        var hiddenStar = pick.querySelector('input[type="hidden"]');
        if (hiddenStar) hiddenStar.value = String(starN);
        var starBtns = pick.querySelectorAll('.pb-star-pick__btn');
        for (var sb = 0; sb < starBtns.length; sb++) {
          var sbN = parseInt(starBtns[sb].dataset.star, 10) || 0;
          if (sbN <= starN) starBtns[sb].classList.add('is-on'); else starBtns[sb].classList.remove('is-on');
        }
        // Atualiza o nome exibido da patente com o nome PB daquela quantidade de estrelas.
        var pickRow = pick.closest ? pick.closest('.pb-goal__pickrow') : null;
        var nameLbl = pickRow ? pickRow.querySelector('.pb-goal__rankname') : null;
        if (nameLbl) nameLbl.textContent = pbRankLabelFor('', starN);
        return 'keep';
      }
      case 'pbgoal-edit': if (!requireLogin('editar sua meta de patente')) return; openPbGoalModal(); return;
      case 'pbgoal-log': if (!requireLogin('registrar XP diário')) return; openPbLogModal(); return;
      case 'set-pb-patent': setPbPatent(el.dataset.key || ''); return 'keep';
      case 'pbgoal-clear':
        if (!requireLogin('limpar sua meta de patente')) return;
        var pbAutoAfterClear = U.pbAutoGoal ? U.pbAutoGoal(S, (S.session && S.session.nick) || SELF_NICK || '') : null;
        confirmModal({
          tone: 'gold', icon: 'trash', eyebrow: 'Objetivo de Patente PB', title: 'Limpar meta de XP?', confirmLabel: 'Limpar meta',
          body: '<p>O cronograma e os registros diários de XP personalizados serão apagados da sua conta.</p>' + (pbAutoAfterClear ? '<p class="txt-sm muted">Sua <strong>meta automática do Point Blank</strong> (próxima patente) voltará a valer.</p>' : ''),
          onConfirm: function () {
            // Marca como limpa com timestamp para vencer snapshots antigos de outros aparelhos.
            S.pbGoal = { cleared: true, updatedAt: Date.now() };
            save();
            refresh();
            toast(pbAutoAfterClear ? 'Meta automática ativada' : 'Meta removida', pbAutoAfterClear ? 'A patente atual e a próxima patente voltaram a ser sincronizadas do Point Blank.' : 'Você pode montar um novo cronograma quando quiser.', 'muted');
          }
        });
        return;
      case 'pblog-del': {
        if (!requireLogin('remover registro de XP')) return;
        var delPbDate = String(el.dataset.date || '');
        var planDel = getPbGoalPlan();
        if (planDel && Array.isArray(planDel.entries) && delPbDate) {
          planDel.entries = planDel.entries.filter(function (e) { return !e || e.date !== delPbDate; });
          planDel.updatedAt = Date.now();
          save();
          refresh();
          toast('Registro removido', 'O XP de ' + delPbDate.split('-').reverse().join('/') + ' saiu do progresso.', 'muted');
        }
        return;
      }
      case 'take-ticket': {
        var tid = el.dataset.id;
        S.auxTickets[tid] = 'mine';
        save(); refresh();
        toast('Chamado assumido', 'Você está atendendo o chamado ' + tid + '.', 'neon');
        return;
      }
      case 'resolve-ticket': {
        var rid = el.dataset.id;
        S.auxTickets[rid] = 'done';
        save(); refresh();
        toast('Chamado resolvido', 'O chamado ' + rid + ' foi marcado como resolvido. Bom trabalho!', 'neon');
        return;
      }
      case 'open-report': openReport(el.dataset.id); return;
      case 'aux-send': openAuxSendModal(el.dataset.nick); return;
      case 'aux-wallet-add': openAuxWalletModal(el.dataset.nick); return;
      case 'warn-report': resolveReport(el.dataset.id, 'warn'); return;
      case 'archive-report': resolveReport(el.dataset.id, 'archive'); return;
      case 'adm-tab':
        S.admTab = el.dataset.tab || 'overview';
        save(); refresh();
        return;
      case 'adm-store-cat':
        S.admStoreCat = el.dataset.cat || 'all';
        save(); refresh();
        return;
      case 'ranking-period':
        S.rankingPeriod = el.dataset.period || 'season';
        S.rankingFull = false;
        save(); refresh();
        return;
      case 'ranking-member-filter':
        S.rankingMemberFilter = el.dataset.filter || 'all';
        S.rankingFull = false;
        save(); refresh();
        return;
      case 'open-map': openMapModal(el.dataset.map); return;
      case 'open-member': openMemberHistory(el.dataset.nick); return;
      case 'view-print-image': openPrintImageModal(el.dataset.id); return;
      case 'toggle-ranking-full':
        S.rankingFull = !S.rankingFull;
        save(); refresh();
        return;
      case 'open-print-upload': openPrintUploadModal(); return;
      case 'ai-training-sync': loadAiDataset(true, true); return;
      case 'open-ai-adm':
        if (!isMaster() || !isLoggedIn()) { toast('Acesso restrito', 'Somente o Master abre o painel da IA FANATIC.', 'gold'); return; }
        S.admTab = 'matches';
        save();
        if (location.hash === '#/adm') refresh(); else location.hash = '#/adm';
        return;
      case 'ai-train-batch-open': openAiLearnModal(); return;
      case 'ai-learn-toggle': {
        var learnBoxes = document.querySelectorAll('#modalRoot input[name="printIds"]');
        var checkAll = el.dataset.mode !== 'none';
        for (var lb = 0; lb < learnBoxes.length; lb++) learnBoxes[lb].checked = checkAll;
        return;
      }
      case 'review-print': openPrintReviewModal(el.dataset.id); return;
      case 'correct-print': openPrintReviewModal(el.dataset.id, { correct: true }); return;
      case 'reanalyze-print': reanalyzePrint(el.dataset.id); return;
      case 'delete-print': deletePrintRecord(el.dataset.id); return;
      case 'delete-print-confirm': {
        var delPrintId = el.dataset.id;
        closeModal();
        performDeletePrint(delPrintId);
        return;
      }
      case 'delete-order': deleteStoreOrder(el.dataset.id); return;
      case 'adm-members-page':
        S.admMembersPage = Math.max(0, parseInt(el.dataset.page, 10) || 0);
        save(); refresh();
        return;
      case 'adm-print-page':
        S.admPrintPage = Math.max(0, parseInt(el.dataset.page, 10) || 0);
        save(); refresh();
        return;
      case 'adm-print-pending-page':
        S.admPrintPendingPage = Math.max(0, parseInt(el.dataset.page, 10) || 0);
        save(); refresh();
        return;
      case 'approve-print': approvePrintQuick(el.dataset.id); return;
      case 'add-print-player': addPrintPlayerRow(); return;
      case 'move-print-player': movePrintPlayerRow(el, el.dataset.dir); return;
      case 'copy-nick':
        (function (nick) {
          if (!nick) return;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(nick).then(function () { toast('Nick copiado', nick, 'neon'); }).catch(function () { toast('Não foi possível copiar', nick, 'gold'); });
          } else {
            toast('Nick lido', nick, 'muted');
          }
        })(el.dataset.nick || '');
        return;
      case 'reject-print': askRejectPrint(el.dataset.id); return;
      case 'revoke-print': revokePrint(el.dataset.id); return;
      case 'claim-match-fg': claimMatchFg(el.dataset.id); return;
      case 'claim-all-match-fg': claimAllMatchFg(); return;
      case 'reset-learning': resetLearning(); return;
      case 'clear-photo': applyPhotoPreview(el.dataset.photoClear, ''); return;
      case 'remove-pending-print':
        pendingPrints.splice(parseInt(el.dataset.index, 10), 1);
        renderPendingPrints();
        return;
      case 'add-product': openEditProductModal(null); return;
      case 'toggle-product': toggleAdmItem('product', el.dataset.id); return;
      case 'delete-product': deleteAdmItem('product', el.dataset.id); return;
      case 'add-premium': openEditPremiumModal(null); return;
      case 'toggle-premium': toggleAdmItem('premium', el.dataset.key); return;
      case 'delete-premium': deleteAdmItem('premium', el.dataset.key); return;
      case 'add-tier': openEditTierModal(null); return;
      case 'toggle-tier': toggleAdmItem('tier', el.dataset.key); return;
      case 'delete-tier': deleteAdmItem('tier', el.dataset.key); return;
      case 'add-achievement': openEditAchievementModal(null); return;
      case 'toggle-achievement': toggleAdmItem('achievement', el.dataset.id); return;
      case 'delete-achievement': deleteAdmItem('achievement', el.dataset.id); return;
      case 'restore-removed': restoreAdmItems(el.dataset.kind); return;
      case 'view-user': {
        var nick = el.dataset.nick;
        var usr = D.members.filter(function (m) { return m.nick === nick; })[0];
        if (usr) openUserModal(usr);
        return;
      }
      case 'edit-member': openEditMemberModal(el.dataset.nick); return;
      case 'delete-member':
        deleteMemberAccount(el.dataset.nick);
        return;
      case 'delete-account-confirm': {
        var delAccNick = el.dataset.nick;
        closeModal();
        performDeleteAccount(delAccNick);
        return;
      }
      case 'add-fg': openAddFgModal(el.dataset.nick); return;
      case 'add-spins': openAddSpinsModal(el.dataset.nick); return;
      case 'edit-product': openEditProductModal(el.dataset.id); return;
      case 'edit-draw': openEditDrawModal(el.dataset.id); return;
      case 'add-draw': openEditDrawModal(null); return;
      case 'run-draw': runDraw(el.dataset.id); return;
      case 'delete-draw': deleteAdmItem('draw', el.dataset.id); return;
      case 'rename-player': openRenamePlayerModal(el.dataset.id); return;
      case 'edit-tier': openEditTierModal(el.dataset.key); return;
      case 'edit-premium': openEditPremiumModal(el.dataset.key); return;
      case 'edit-achievement': openEditAchievementModal(el.dataset.id); return;
      case 'adm-export': exportReport(); return;
      case 'reset-demo': askResetDemo(); return 'keep';
      case 'logout-demo':
        closePanels();
        toast('Sessão de demonstração', 'No sistema completo, o logout encerraria a sessão com segurança.', 'muted');
        return 'keep';
      default: return;
    }
  }

  /* ==========================================================================
     EVENTOS GLOBAIS
     ========================================================================== */
  function onDocumentClick(e) {
    var actionEl = e.target.closest ? e.target.closest('[data-action]') : null;
    if (actionEl) {
      var action = actionEl.dataset.action;
      if (action === 'backdrop-close') {
        if (e.target === actionEl) closeModal();
        return;
      }
      var result = handleAction(action, actionEl, e);
      if (result !== 'keep') {
        if (!e.target.closest('.menu-wrap')) closePanels();
      }
      return;
    }
    // Fecha a gaveta ao navegar por links dentro dela
    if (e.target.closest && e.target.closest('#leftSidebar a[href^="#/"]')) {
      closeDrawer();
    }
    if (!e.target.closest || !e.target.closest('.menu-wrap')) closePanels();
  }

  function onDocumentChange(e) {
    var t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[data-xp-format]')) {
      var xpFmt = formatXpDigits(t.value);
      if (xpFmt !== t.value) t.value = xpFmt;
      return;
    }
    if (t.matches('[data-photo-file]')) {
      var prefix = t.dataset.photoFile;
      var file = t.files && t.files[0];
      t.value = '';
      if (!file) return;
      processPhotoFile(file, function (dataUrl) {
        applyPhotoPreview(prefix, dataUrl);
        toast('Foto carregada', 'Pré-visualização atualizada. Salve o formulário para confirmar.', 'neon');
      });
    } else if (t.matches('[data-print-file]')) {
      var files = t.files ? Array.prototype.slice.call(t.files) : [];
      t.value = '';
      files.forEach(function (f) { pickPrintFile(f); });
    } else if (t.matches('[data-promo-toggle]') || t.matches('[data-promo-mode]')) {
      syncProductPromoForm(t.closest ? t.closest('form') : null);
    } else if (t.dataset.promoPreset) {
      var pPresetTarget = document.getElementById(t.dataset.promoPreset);
      var pPresetMins = Number(t.value) || 0;
      if (pPresetTarget && pPresetMins > 0) pPresetTarget.value = toDateTimeLocalValue(Date.now() + pPresetMins * 60000);
      t.value = '';
    } else if (t.dataset.drawPreset) {
      var target = document.getElementById(t.dataset.drawPreset);
      if (target && t.value) target.value = t.value;
      t.value = '';
    } else if (t.hasAttribute('data-grant-type')) {
      var petField = document.querySelector('[data-grant-pet]');
      if (petField) petField.style.display = t.value === 'mascot' ? '' : 'none';
      var qtyEl = document.getElementById('gpQty');
      if (qtyEl && qtyEl.closest) {
        var qtyWrap = qtyEl.closest('.field');
        if (qtyWrap) qtyWrap.style.display = (t.value === 'fg' || t.value === 'spins') ? '' : 'none';
      }
      var noteEl = document.getElementById('gpNote');
      if (noteEl) {
        noteEl.placeholder = t.value === 'reet' ? 'Ex.: REETFPS 1 dia, KEY, observação...'
          : t.value === 'cash' ? 'Ex.: PB Cash 6.000, PIX, observação...'
            : t.value === 'other' ? 'Descreva o prêmio (obrigatório para "Outro prêmio")'
              : t.value === 'mascot' ? 'Observação opcional (ex.: motivo do prêmio)'
                : 'Ex.: motivo do prêmio, evento, correção...';
      }
    } else if (t.matches('[data-pb-mode]')) {
      var pbFormEl = t.closest ? t.closest('form') : null;
      if (pbFormEl) {
        var pbModeSel = t.value === 'perDay' ? 'perDay' : 'days';
        var pbModeFields = pbFormEl.querySelectorAll('[data-pb-field]');
        for (var pbI = 0; pbI < pbModeFields.length; pbI++) {
          pbModeFields[pbI].style.display = pbModeFields[pbI].getAttribute('data-pb-field') === pbModeSel ? '' : 'none';
        }
      }
    } else if (t.matches('[data-pb-patent-select]')) {
      var pbPatWrap = t.closest ? t.closest('.pb-goal__patentpick') : null;
      var pbPatImg = pbPatWrap ? pbPatWrap.querySelector('[data-pb-patent-img]') : null;
      if (pbPatImg) {
        var pbPatSel = pbGoalPatentByKey(t.value);
        if (pbPatSel) {
          pbPatImg.src = pbPatSel.img || '';
          pbPatImg.alt = pbPatSel.name || '';
          pbPatImg.title = pbPatSel.name || '';
        }
      }
    } else if (t.dataset.seloColors) {
      updateSeloPreview(t.dataset.seloColors);
    } else if (t.dataset.seloStyle) {
      updateSeloPreview(t.dataset.seloStyle);
    } else if (t.dataset.seloColor) {
      updateSeloPreview(t.dataset.seloColor);
    }
  }

  function onDocumentInput(e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    if (t.classList && t.classList.contains('is-invalid')) t.classList.remove('is-invalid');
    // Campos de XP: insere os pontos de milhar automaticamente enquanto digita.
    if (t.matches && t.matches('[data-xp-format]')) {
      var rawVal = String(t.value || '');
      var caret = (t.selectionStart != null) ? t.selectionStart : rawVal.length;
      var digitsBefore = rawVal.slice(0, caret).replace(/\D/g, '').length;
      var formatted = formatXpDigits(rawVal);
      if (formatted !== rawVal) {
        t.value = formatted;
        if (document.activeElement === t) {
          var pos = 0, seen = 0;
          while (pos < formatted.length && seen < digitsBefore) {
            var ch = formatted.charAt(pos);
            if (ch >= '0' && ch <= '9') seen++;
            pos++;
          }
          try { t.setSelectionRange(pos, pos); } catch (eCaret) { /* alguns tipos de input não aceitam */ }
        }
      }
      return;
    }
    if (t.dataset.seloText) updateSeloPreview(t.dataset.seloText);
    else if (t.dataset.seloColor) updateSeloPreview(t.dataset.seloColor);
    else if (t.dataset.listSearch) {
      var scope = t.dataset.listSearch;
      S.admSearch = S.admSearch || {};
      S.admSearch[scope] = t.value;
      save();
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(function () {
        refresh();
        var el = document.querySelector('[data-list-search="' + scope + '"]');
        if (el) { el.focus(); var len = el.value.length; try { el.setSelectionRange(len, len); } catch (e2) { } }
      }, 320);
    } else if (t.dataset.tableSearch) {
      var q = String(t.value || '').trim().toLowerCase();
      var rows = document.querySelectorAll('[data-table-scope="' + t.dataset.tableSearch + '"] tbody tr, [data-table-scope="' + t.dataset.tableSearch + '"] .adm-mrow');
      for (var i = 0; i < rows.length; i++) {
        rows[i].hidden = !!q && rows[i].innerText.toLowerCase().indexOf(q) === -1;
      }
    } else if ('playerSearch' in t.dataset) {
      var q = String(t.value || '').trim().toLowerCase();
      var rows = document.querySelectorAll('[data-player-row]');
      for (var i = 0; i < rows.length; i++) {
        var hay = rows[i].dataset.search || '';
        rows[i].hidden = !!q && hay.indexOf(q) === -1;
      }
    }
  }

  function printDropTarget(e) {
    return e.target && e.target.closest ? e.target.closest('[data-print-drop]') : null;
  }

  function onDocumentSubmit(e) {
    var form = e.target;
    if (form.dataset && form.dataset.adminForm) {
      e.preventDefault();
      submitAdminForm(form.dataset.adminForm, form);
    } else if (form.id === 'createRoomForm') {
      e.preventDefault();
      submitCreateRoom(form);
    } else if (form.id === 'editProfileForm') {
      e.preventDefault();
      submitEditProfile(form);
    } else if (form.id === 'printUploadForm') {
      e.preventDefault();
      submitPrintUpload(form);
    } else if (form.id === 'loginForm') {
      e.preventDefault();
      submitLogin(form);
    }
  }

  function onDocumentKeydown(e) {
    var root = document.getElementById('modalRoot');
    var modalOpen = root.innerHTML !== '';

    if (modalOpen && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      var pf = document.getElementById('adminPrintForm');
      if (pf) {
        e.preventDefault();
        if (typeof pf.requestSubmit === 'function') pf.requestSubmit(); else pf.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        return;
      }
    }

    if (e.key === 'Escape') {
      if (modalOpen) { closeModal(); return; }
      if (document.getElementById('leftSidebar').classList.contains('is-open')) { closeDrawer(); return; }
      if (!document.getElementById('notifPanel').hidden || !document.getElementById('userPanel').hidden) { closePanels(); return; }
    }

    // Foco preso dentro do modal (Tab / Shift+Tab)
    if (e.key === 'Tab' && modalOpen) {
      var modal = root.querySelector('.modal');
      if (!modal) return;
      var focusables = Array.prototype.slice.call(modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter(function (node) { return node.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === modal)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function handleRouteChange(initial) {
    normalizeLegacyHash();
    var next = currentRoute();
    var changed = next !== route;
    route = next;
    closePanels();
    closeDrawer();
    closeModal();
    refresh(true);
    document.title = TITLES[route] + ' — FANATIC Arena 2.0';
    if (!initial && changed) window.scrollTo(0, 0);
  }

  /* ==========================================================================
     PAGAMENTO AUTOMÁTICO DA TEMPORADA
     Ao encerrar, cada membro recebe conforme a colocação (por pontos) nas
     faixas ativas de premiação. Paga uma única vez por término de temporada.
     ========================================================================== */
  function tierRange(label) {
    var s = String(label == null ? '' : label);
    var m = s.match(/(\d+)\s*[º°ªo]?\s*[-–—]\s*(\d+)/);
    if (m) return [parseInt(m[1], 10), parseInt(m[2], 10)];
    m = s.match(/(\d+)/);
    if (m) return [parseInt(m[1], 10), parseInt(m[1], 10)];
    return null;
  }

  function paySeason(deadline) {
    var tiers = (D.seasonTiers || []).filter(function (t) { return t.active !== false; });
    var ranking = D.ranking.slice(); // já ordenado por pontos
    var total = 0, paid = 0, pendingItems = 0;
    ranking.forEach(function (r, i) {
      var rank = i + 1;
      var tier = null;
      for (var j = 0; j < tiers.length; j++) {
        var range = tierRange(tiers[j].rank);
        if (range && rank >= range[0] && rank <= range[1]) { tier = tiers[j]; break; }
      }
      if (!tier) return;
      var val = Number(tier.value) || 0;
      if (val <= 0) return;
      // Elegibilidade: só recebe quem disputou ao menos uma partida.
      if (!(Number(r.matches) > 0)) return;
      if ((tier.rewardType || 'fg') !== 'fg') {
        // REET / PB Cash não têm saldo próprio no protótipo: registra para entrega manual.
        pendingItems++;
        return;
      }
      if (r.nick === SELF_NICK) {
        S.fg = round2(S.fg + val);
      } else {
        var cur = getMember(r.nick);
        var ov = Object.assign({}, S.adminData.members[r.nick] || {});
        ov.fg = round2(((cur && cur.fg) || 0) + val);
        S.adminData.members[r.nick] = ov;
      }
      total = round2(total + val);
      paid++;
    });
    S.seasonPayout = { deadline: deadline, season: D.season.number, paid: paid, total: total, pending: pendingItems, at: Date.now() };
    if (!Array.isArray(S.seasonPayouts)) S.seasonPayouts = [];
    S.seasonPayouts.push({ deadline: deadline, season: D.season.number, paid: paid, total: total, pending: pendingItems, at: Date.now() });
    if (S.seasonPayouts.length > 5) S.seasonPayouts = S.seasonPayouts.slice(-5);
    if (total > 0) addLedger('conquista', 'Premiação da Temporada ' + D.season.number + ' (colocação)', total, 'fg');
    save();
    applyAdminData();
    refresh();
    if (total > 0 || pendingItems) {
      toast('Premiação da temporada creditada!', (total > 0 ? fmt(total) + ' FG distribuídos para ' + paid + ' membro(s).' : '') + (pendingItems ? ' ' + pendingItems + ' prêmio(s) REET/PB Cash registrados para entrega.' : ''), 'gold');
    }
  }

  function checkSeasonPayout() {
    var expired = S.expiredSeasonEnd;
    var already = S.seasonPayout && expired && S.seasonPayout.deadline === expired;
    var deadline = expired && !already ? expired : S.deadlines.seasonEnd;
    if (!deadline || deadline > Date.now()) return;
    if (S.seasonPayout && S.seasonPayout.deadline === deadline) return;
    paySeason(deadline);
  }

  /* ==========================================================================
     RELÓGIO (contadores + multiplicador)
     ========================================================================== */
  var lastKnownDay = new Date().toDateString();
  var zeroRefresh = null;
  var tickCount = 0;

  function syncNotifications() {
    var fresh = buildNotifications();
    var old = D.notifications || [];
    var sig = function (list) { return list.map(function (n) { return n.id; }).join('|'); };
    var mudou = sig(old) !== sig(fresh);
    D.notifications = fresh;
    if (!mudou) return;
    renderHeaderBits();
    renderNotifPanel();
    renderRight();
  }

  function tick() {
    var now = Date.now();
    var zeroTriggered = false;
    tickCount++;

    var counters = document.querySelectorAll('[data-deadline]');
    for (var i = 0; i < counters.length; i++) {
      var el = counters[i];
      var dl = Number(el.dataset.deadline);
      var parts = U.countdownParts(dl);
      var units = el.querySelectorAll('[data-unit]');
      for (var j = 0; j < units.length; j++) {
        var k = units[j].dataset.unit;
        if (units[j].textContent !== parts[k]) units[j].textContent = parts[k];
      }
      if (dl - now <= 0 && el.dataset.zero === '0') {
        el.dataset.zero = '1';
        zeroTriggered = true;
      }
    }

    if (zeroTriggered && !zeroRefresh) {
      zeroRefresh = setTimeout(function () {
        zeroRefresh = null;
        if (!S.spinning) refresh();
      }, 60);
    }

    // Gold em Dobro: expiração
    if (S.goldDoubleUntil) {
      var rem = S.goldDoubleUntil - now;
      if (rem <= 0) {
        S.goldDoubleUntil = 0;
        save();
        if (!S.spinning) refresh();
        toast('Gold em Dobro expirou', 'Ative novamente para continuar recebendo o dobro de FG.', 'muted');
      } else {
        var timers = document.querySelectorAll('[data-gold-timer]');
        for (var t = 0; t < timers.length; t++) timers[t].textContent = fmtRemaining(rem);
      }
    }

    // Pontos em Dobro: expiração
    if (S.pointsDoubleUntil) {
      var pRem = S.pointsDoubleUntil - now;
      if (pRem <= 0) {
        S.pointsDoubleUntil = 0;
        save();
        if (!S.spinning) refresh();
        toast('Pontos em Dobro expirou', 'Compre o item novamente na Loja para voltar a dobrar seus pontos.', 'muted');
      } else {
        var pTimers = document.querySelectorAll('[data-points-timer]');
        for (var pt = 0; pt < pTimers.length; pt++) pTimers[pt].textContent = fmtRemaining(pRem);
      }
    }

    // Promoções da Loja: cronômetro ao vivo (modo por tempo)
    var promoTimers = document.querySelectorAll('[data-promo-until]');
    var promoExpired = false;
    for (var pm = 0; pm < promoTimers.length; pm++) {
      var pmEl = promoTimers[pm];
      var pmUntil = Number(pmEl.dataset.promoUntil);
      var pmLeft = pmUntil - now;
      if (!(pmLeft > 0)) {
        promoExpired = true;
      } else {
        var pmTxt = (pmEl.dataset.promoPrefix || '') + U.promoLeftText(pmLeft);
        if (pmEl.textContent !== pmTxt) pmEl.textContent = pmTxt;
      }
    }
    if (promoExpired && !S.spinning) {
      try { refresh(); } catch (ePromoRefresh) { /* segue */ }
    }

    // Bônus diário: libera novamente após a meia-noite
    var today = new Date().toDateString();
    if (today !== lastKnownDay) {
      lastKnownDay = today;
      if (!S.spinning) refresh();
    }

    // Prazos das notificações (sorteios, FG de partidas...) ao vivo
    var notifDls = document.querySelectorAll('[data-notif-deadline]');
    for (var nd = 0; nd < notifDls.length; nd++) {
      var nEl = notifDls[nd];
      var nDl = Number(nEl.dataset.notifDeadline);
      nEl.textContent = (nEl.dataset.notifPrefix || 'Encerra em ') + shortRemaining(nDl - now);
    }

    // FG de partidas aprovadas: contador de resgate e expiração
    var fgTimers = document.querySelectorAll('[data-fg-claim-timer]');
    var fgExpired = false;
    for (var ft = 0; ft < fgTimers.length; ft++) {
      var fEl = fgTimers[ft];
      var fUntil = Number(fEl.dataset.until);
      if (fUntil - now <= 0) fgExpired = true;
      else fEl.innerHTML = icon('clock') + '<span class="fg-timer__label">Resgate em</span><span class="fg-timer__clock">' + fgCountdownClock(fUntil - now) + '</span>';
    }
    if (fgExpired && !S.spinning) refresh();

    // Fim da temporada: paga as premiações automaticamente (uma vez por término)
    checkSeasonPayout();

    // Bingo: fim da animação da bola e sorteio automático
    if (S.bingo && S.bingo.animating && now >= (S.bingo.animUntil || 0)) finishBallAnimation();
    if (S.bingo && S.bingo.status === 'running' && S.bingo.mode === 'auto' && !S.bingo.animating && now >= (S.bingo.nextBallAt || 0)) {
      drawBingoBall();
      if (route === 'bingo' || route === 'adm') refresh();
    }

    // Mantém as notificações (sino, painel e card lateral) sincronizadas em tempo real.
    if (tickCount % 5 === 0 && isLoggedIn()) syncNotifications();

    // Fila de análise de prints: retoma sozinha se sobrou print aguardando ou
    // se a fila ficou marcada como ocupada depois de o print ser finalizado.
    if (tickCount % 2 === 0 && isLoggedIn() && (printQueue.length || printQueueBusy)) {
      try { pumpPrintQueue(); } catch (eQueue) {}
    }
  }

  /* ==========================================================================
     ATUALIZAÇÃO AUTOMÁTICA
     Compara o ETag dos arquivos publicados com o do carregamento atual.
     Quando uma nova versão entra no ar, recarrega a página com segurança.
     ========================================================================== */
  var assetVersion = null;
  var SITE_BUILD = { version: '10.9', date: '02/01/2027 19:20' };
  var VERSION_FILES = ['index.html', 'assets/js/app.js', 'assets/js/views.js', 'assets/css/pages.css', 'assets/css/layout.css', 'assets/css/components.css'];
  var autoReloadScheduled = false;
  var autoReloadDone = false;

  function fetchAssetVersion() {
    return Promise.all(VERSION_FILES.map(function (f) {
      return fetch(f, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
        return r.headers.get('etag') || r.headers.get('last-modified') || '';
      }).catch(function () { return ''; });
    })).then(function (parts) {
      return parts.join('|');
    });
  }

  function buildNum(v) {
    var m = String(v == null ? '' : v).match(/^(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : NaN;
  }
  /* Só recarrega se a versão publicada no servidor for MAIS NOVA que a carregada
     (evita loop caso um CDN/instância ainda responda a versão anterior). */
  function serverBuildIsNewer(serverBuild) {
    var s = String(serverBuild == null ? '' : serverBuild).trim();
    if (!s) return false;
    var c = String(SITE_BUILD.version || '').trim();
    if (!c) return true;
    if (s === c) return false;
    var sn = buildNum(s), cn = buildNum(c);
    if (isFinite(sn) && isFinite(cn)) return sn > cn;
    return false;
  }

  function isBusyForReload() {
    var active = document.activeElement;
    var typing = !!active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
    var now = Date.now();
    return S.spinning ||
      !!document.querySelector('#modalRoot .modal') ||
      (S.matchPrints || []).some(function (m) { return m.status === 'processing' && now - (m.at || 0) < 120000; }) ||
      typing;
  }

  /* Recarrega sozinho para pegar a versão nova (PC e celular), preservando a
     rota atual. Espera terminar modal/digitação/giro/print em andamento. */
  function autoReloadToNewVersion(reason) {
    if (autoReloadDone) return;
    if (isBusyForReload()) {
      if (!autoReloadScheduled) {
        autoReloadScheduled = true;
        setTimeout(function () { autoReloadScheduled = false; autoReloadToNewVersion(reason); }, 5000);
      }
      return;
    }
    var rShort = String(reason == null ? '' : reason).slice(0, 120);
    var now = Date.now();
    var marker = null;
    try { marker = JSON.parse(sessionStorage.getItem('fanaticAutoReload') || 'null'); } catch (eMarker) { marker = null; }
    if (marker && marker.r === rShort && (now - (Number(marker.t) || 0)) < 90000) return;
    try { sessionStorage.setItem('fanaticAutoReload', JSON.stringify({ r: rShort, t: now })); } catch (eMark) {}
    autoReloadDone = true;
    try { toast('Atualizando o site…', 'Nova versão publicada. O site vai recarregar sozinho para você.', 'neon'); } catch (eToast) {}
    setTimeout(function () {
      try {
        var u = new URL(location.href);
        u.searchParams.set('_auto', String(Date.now()));
        location.replace(u.toString());
      } catch (eUrl) { location.reload(); }
    }, 1600);
  }

  function checkServerBuild(serverBuild) {
    if (!serverBuild) return;
    if (serverBuildIsNewer(serverBuild)) autoReloadToNewVersion(String(serverBuild));
  }

  /* Print travado em "processando" (fila interrompida) volta para pendente. */
  function healStalePrints() {
    // Enquanto a fila persistida não foi retomada, não decide nada: a imagem
    // pode estar no IndexedDB e a análise continua após o carregamento.
    if (!printQueueResumed && isLoggedIn()) return;
    var now = Date.now();
    var changed = false;
    (S.matchPrints || []).forEach(function (m) {
      if (m.status !== 'processing') return;
      // Fila ainda em andamento nesta aba (ou print na fila): não interromper.
      if (printJobs[m.id] || printQueue.some(function (q) { return q.id === m.id; })) return;
      if (now - (m.at || 0) > 300000) {
        m.status = 'pending';
        m.progress = 100;
        m.statusNote = 'Análise interrompida • confira ou reenvie';
        changed = true;
      }
    });
    if (changed) save();
    // Se a fila estava presa num print que acabou de ser curado (ou há jobs
    // aguardando), continua do próximo sem exigir recarregar a página.
    if (changed || (printQueue.length && !printQueueBusy)) {
      try { setTimeout(function () { try { pumpPrintQueue(); renderRight(); } catch (e) {} }, 0); } catch (e) {}
    }
  }

  function checkForUpdates() {
    if (!window.fetch) return;
    // 1) Versão publicada no servidor (build) — funciona em qualquer aparelho,
    //    inclusive sem login, e chega em segundos.
    fetch('/api/site?meta=1&_=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (m) {
      if (m && m.build) checkServerBuild(m.build);
    }).catch(function () {});
    // 2) Fallback por ETag dos arquivos estáticos publicados.
    fetchAssetVersion().then(function (v) {
      if (!v || /^\|+$/.test(v)) return;
      if (assetVersion === null) { assetVersion = v; return; }
      if (v === assetVersion) return;
      autoReloadToNewVersion(v);
    }).catch(function () { /* offline ou sem cabeçalhos */ });
  }

  function initAutoUpdate() {
    if (!window.fetch || !window.Promise) return;
    fetchAssetVersion().then(function (v) {
      assetVersion = v;
      checkForUpdates();
      setInterval(checkForUpdates, 15000);
      window.addEventListener('focus', function () { checkForUpdates(); });
      window.addEventListener('online', function () { checkForUpdates(); });
      document.addEventListener('pageshow', function () { checkForUpdates(); });
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) checkForUpdates();
      });
    }).catch(function () {});
  }

  /* ==========================================================================
     INICIALIZAÇÃO
     ========================================================================== */
  function init() {
    var sv = document.getElementById('siteVersion'); if (sv) sv.innerHTML = '<span>Versão atualizada ' + SITE_BUILD.version + ' • ' + SITE_BUILD.date + ' • sincronizado</span>';
    var menuBtn = document.getElementById('menuBtn');
    menuBtn.innerHTML = icon('menu');
    menuBtn.addEventListener('click', function () {
      if (document.getElementById('leftSidebar').classList.contains('is-open')) closeDrawer(); else openDrawer();
    });
    document.getElementById('drawerOverlay').addEventListener('click', closeDrawer);
    document.getElementById('notifBtn').addEventListener('click', function () { togglePanel('notif'); });
    document.getElementById('userBtn').addEventListener('click', function () { togglePanel('user'); });

    document.addEventListener('click', onDocumentClick);
    document.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d || !d.getAttribute || !d.getAttribute('data-pb-pick-fold')) return;
      try { localStorage.setItem('fanaticArenaV2.pbPickOpen.' + d.getAttribute('data-pb-pick-fold'), d.open ? '1' : '0'); } catch (e2) { }
    }, true);
    document.addEventListener('submit', onDocumentSubmit);
    document.addEventListener('keydown', onDocumentKeydown);
    document.addEventListener('change', onDocumentChange);
    document.addEventListener('input', onDocumentInput);
    document.addEventListener('dragover', function (e) {
      var dz = printDropTarget(e);
      if (!dz) return;
      e.preventDefault();
      dz.classList.add('is-over');
    });
    document.addEventListener('dragleave', function (e) {
      var dz = printDropTarget(e);
      if (dz) dz.classList.remove('is-over');
    });
    document.addEventListener('drop', function (e) {
      var dz = printDropTarget(e);
      if (!dz) return;
      e.preventDefault();
      dz.classList.remove('is-over');
      var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      files.forEach(function (f) { pickPrintFile(f); });
    });
    window.addEventListener('hashchange', function () { handleRouteChange(false); });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1180) closeDrawer();
    });

    normalizeLegacyHash();
    if (!location.hash) {
      try { history.replaceState(null, '', '#/inicio'); } catch (err) { location.hash = '#/inicio'; }
    }
    route = currentRoute();
    applyAdminData();
    route = currentRoute();
    if (!apiEnabled()) {
      var bootReconciled = reconcileAdminPrizes();
      if (bootReconciled.changed) save();
      notifyReconciledPrizes(bootReconciled);
      refresh(true);
      // Fila de análise de prints: retoma o que ficou em andamento antes de recarregar.
      resumePrintQueue();
    } else {
      // Evita flicker (pontos locais/base -> pontos do servidor): renderiza após sync.
      var _view = document.getElementById('view');
      if (_view) _view.innerHTML = '<div class="muted" style="padding:28px 8px;text-align:center">Carregando...</div>';
    }
    document.title = TITLES[route] + ' — FANATIC Arena 2.0';
    tick();
    setInterval(tick, 1000);
    initAutoUpdate();

    /* Backend opcional: restaura sessão e fotos públicas quando a API está ligada. */
    if (apiEnabled()) {
      window.FANATIC_API.me().then(function (res) {
        S.session = { nick: res.player.nick, at: Date.now() };
        SELF_NICK = res.player.nick;
        return window.FANATIC_API.getState().then(function (out) {
          var data = out.data || {};
          ACCOUNT_FIELDS.forEach(function (f) { if (data[f] !== undefined) S[f] = data[f]; });
          if (!Array.isArray(S.readNotifications)) S.readNotifications = [];
          accountSavedHash = accountSnapshotHash();
          if (out.updatedAt) accountVersion = out.updatedAt;
          save();
          applyAdminData();
          refresh();
          sendPresenceHeartbeat();
        });
      }).then(loadSharedSite).catch(function (err) {
        // Sessão do servidor expirou: não adianta ficar "logado" só no navegador.
        if (err && err.status === 401 && S.session) {
          S.session = null;
          save();
          refresh();
        }
        return loadSharedSite();
      }).then(function () {
        resumePrintQueue();
      });
      refreshTeamPresence();
      setInterval(refreshTeamPresence, 15000);
      sendPresenceHeartbeat();
      setInterval(sendPresenceHeartbeat, 20000);
      window.FANATIC_API.auxMembers().then(function (out) {
        S.auxRecruited = (out.members || []).map(function (m) {
          return { nick: m.nick, createdAt: m.at, fg: m.fg, spins: m.spins };
        });
        refresh();
      }).catch(function () { });
      setInterval(pollSharedSite, 5000);
      setInterval(pollAccountState, 5000);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) pollSharedSite();
      });
    }
    scheduleSitePromo();
  }

  function safeInit() {
    try { init(); } catch (err) {
      var v = document.getElementById('view');
      if (v) v.textContent = 'INIT ERROR: ' + err.message + ' | ' + (err.stack || '');
      if (window.console) console.error(err);
    }
  }

  function bindPrintZoom() {
    document.addEventListener('mousemove', function (e) {
      var wrap = e.target && e.target.closest ? e.target.closest('.print-zoom') : null;
      document.querySelectorAll('.print-zoom.is-zooming').forEach(function (w) {
        if (w !== wrap) { w.classList.remove('is-zooming'); var im = w.querySelector('img'); if (im) { im.style.transform = ''; im.style.transformOrigin = ''; } }
      });
      if (!wrap) return;
      var img = wrap.querySelector('img');
      if (!img) return;
      var r = wrap.getBoundingClientRect();
      var x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      var y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      wrap.classList.add('is-zooming');
      img.style.transformOrigin = x.toFixed(2) + '% ' + y.toFixed(2) + '%';
      img.style.transform = 'scale(2.6)';
    });
    document.addEventListener('mouseleave', function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('print-zoom')) {
        t.classList.remove('is-zooming');
        var img = t.querySelector('img'); if (img) { img.style.transform = ''; img.style.transformOrigin = ''; }
      }
    }, true);
  }

  bindPrintZoom();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', safeInit);
  else safeInit();
})();
