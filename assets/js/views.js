/* ==========================================================================
   FANATIC ARENA 2.0 — VIEWS
   Cada função recebe o estado (S) e devolve o HTML da aba correspondente.
   ========================================================================== */
(function () {
  'use strict';

  var D = window.FANATIC_DATA;
  var U = window.UI;
  var icon = window.icon;
  var esc = U.esc;

  /* ==========================================================================
     HELPERS INTERNOS
     ========================================================================== */
  function cardHead(title, iconName, opts) {
    opts = opts || {};
    var h = '<h2 class="card__title' + (opts.neon ? ' card__title--neon' : '') + '">' + (iconName ? icon(iconName) : '') + '<span>' + title + '</span></h2>';
    var right = '';
    if (opts.link) right = '<a class="card__link" href="' + opts.link.href + '">' + esc(opts.link.label) + icon('arrow-right') + '</a>';
    else if (opts.right) right = opts.right;
    return '<div class="card__head">' + h + right + '</div>';
  }

  function seasonPercent(S) {
    var d = S.deadlines;
    var pct = ((Date.now() - d.seasonStart) / (d.seasonEnd - d.seasonStart)) * 100;
    return Math.max(0, Math.min(100, pct));
  }
  function goldActive(S) { return S.goldDoubleUntil > Date.now(); }
  function pointsActive(S) { return S.pointsDoubleUntil > Date.now(); }
  function bonusAmount(S) { return goldActive(S) ? 2 : 1; }
  function daysLeft(S) { return Math.max(0, Math.ceil((S.deadlines.seasonEnd - Date.now()) / 86400000)); }

  function getRooms(S) {
    var seeded = D.matchRooms.map(function (r) {
      return Object.assign({}, r, { deadline: S.deadlines['match-' + r.id] });
    });
    var custom = (S.customRooms || []).map(function (r) {
      return Object.assign({}, r, { deadline: S.deadlines['custom-' + r.id], custom: true });
    });
    return custom.concat(seeded);
  }
  function findRoom(S, id) {
    return getRooms(S).filter(function (r) { return r.id === id; })[0] || null;
  }
  function drawDeadline(S, draw) { return S.deadlines['draw-' + draw.id]; }
  function drawTickets(S, id) { return S.tickets[id] || 0; }
  // Foto de perfil escolhida pelo membro (usada em pódios, quadros e listas).
  function memberPhoto(nick) {
    var m = D.members.filter(function (x) { return x.nick === nick; })[0];
    return m && m.photo ? m.photo : null;
  }
  function memberByNick(nick) {
    if (!nick) return null;
    var canon = D.canonicalNick ? D.canonicalNick(nick) : nick;
    return (D.members || []).filter(function (x) {
      return x && (x.nick === nick || (D.canonicalNick && D.canonicalNick(x.nick) === canon));
    })[0] || null;
  }
  function memberPbRank(nick) {
    var m = memberByNick(nick);
    return m && m.pbRank ? m.pbRank : '';
  }
  // Master e Auxiliar podem corrigir partidas já aprovadas (manual ou pelo site).
  function canCorrectPrints() {
    var u = D.user || {};
    var r = String(u.role || '').toLowerCase();
    return r === 'master' || r === 'auxiliar';
  }
  // Cronômetro regressivo de FG (mm:ss ou h:mm:ss) — o tick do app atualiza a cada segundo.
  function fgClockText(ms) {
    var totalSec = Math.ceil(Math.max(0, Number(ms) || 0) / 1000);
    var h = Math.floor(totalSec / 3600), m = Math.floor((totalSec % 3600) / 60), s = totalSec % 60;
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    return h > 0 ? (h + ':' + pad(m) + ':' + pad(s)) : (pad(m) + ':' + pad(s));
  }

  function titleWithHighlight(name, normalWords) {
    var words = String(name == null ? '' : name).trim().split(/\s+/).filter(Boolean);
    var n = Math.max(1, normalWords || 1);
    if (!words.length) return '';
    if (words.length <= n) return esc(words.join(' '));
    return esc(words.slice(0, n).join(' ')) + ' <span>' + esc(words.slice(n).join(' ')) + '</span>';
  }

  function fld(label, control, opts) {
    opts = opts || {};
    return '<div class="field' + (opts.full ? ' field--full' : '') + '"' + (opts.style ? ' style="' + opts.style + '"' : '') + (opts.attr || '') + '><label class="field__label"' + (opts.id ? ' for="' + opts.id + '"' : '') + '>' + esc(label) + '</label>' + control + '</div>';
  }

  function maxPrize() {
    return D.roulette.segments.reduce(function (m, s) { return Math.max(m, Number(s.value) || 0); }, 0);
  }

  function wheelBackground(segments) {
    var step = 360 / segments.length;
    var stops = segments.map(function (s, i) {
      var start = i * step;
      var end = (i + 1) * step;
      return s.color + ' ' + start + 'deg ' + (end - 0.9).toFixed(2) + 'deg, rgba(240,201,75,.6) ' + (end - 0.9).toFixed(2) + 'deg ' + end.toFixed(2) + 'deg';
    }).join(', ');
    return 'conic-gradient(from 0deg, ' + stops + ')';
  }
  function wheelLabels(segments) {
    var step = 360 / segments.length;
    return segments.map(function (s, i) {
      return '<div class="wheel__label' + (s.value >= 500 ? ' wheel__label--gold' : '') + '" style="--a:' + (i * step + step / 2) + 'deg"><span>' + U.fmt(s.value) + '<small>FG</small></span></div>';
    }).join('');
  }

  function tierPrizeLabel(t) {
    var v = U.fmt(t.value);
    if (t.rewardType === 'reet') return v + ' REET';
    if (t.rewardType === 'cash') return v + ' PB Cash';
    return v + ' FG';
  }

  var PREMIUM_PLACES = [
    { id: 'top1', label: 'TOP 1' },
    { id: 'top2', label: 'TOP 2' },
    { id: 'top3', label: 'TOP 3' },
    { id: 'top4-10', label: 'TOP 4 A TOP 10' }
  ];
  function premiumPlace(p) {
    var place = (p && p.place) || 'top1';
    return PREMIUM_PLACES.filter(function (x) { return x.id === place; })[0] || PREMIUM_PLACES[0];
  }

  var TIER_LIST_CLASSIC = function (tiers) {
    return '<div class="tier-list">' + tiers.map(function (t) {
      return '<div class="tier' + (t.top ? ' tier--top' : '') + '">' +
        '<span class="tier__rank">' + esc(t.rank) + '</span>' +
        '<div class="tier__body"><div class="tier__title">' + esc(t.title) + '</div><div class="tier__text">' + esc(t.text) + '</div></div>' +
        '<span class="tier__value">' + tierPrizeLabel(t) + '</span>' +
      '</div>';
    }).join('') + '</div>';
  };

  /* ==========================================================================
     INÍCIO
     ========================================================================== */
  /* Resumo por mapa a partir dos prints aprovados da temporada. */
  function mapInitials(name) {
    var words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
  }
  function mapHue(name) {
    var h = 0;
    String(name || '').split('').forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) % 360; });
    return h;
  }
  /* Foto oficial do mapa (galeria salva em data.js), quando existir. */
  function mapArt(name) {
    var gallery = D.mapGallery || [];
    var want = String(name || '').trim().toLowerCase();
    var norm = function (v) {
      return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    };
    var hit = gallery.filter(function (m) { return String(m.name).toLowerCase() === want; })[0];
    if (!hit) hit = gallery.filter(function (m) { return norm(m.name) === norm(name) && norm(m.name).indexOf('x mas') === -1; })[0];
    if (!hit) hit = gallery.filter(function (m) { return norm(m.name) === norm(name); })[0];
    return hit ? hit.img : '';
  }
  function mapSummary(S) {
    var out = {};
    (S.matchPrints || []).forEach(function (m) {
      if (m.status !== 'approved' || !m.analysis || !m.analysis.fields) return;
      var map = m.analysis.fields.map;
      if (!map) return;
      var win = m.analysis.fields.result === 'win';
      var o = out[map] || (out[map] = { map: map, wins: 0, losses: 0, matches: 0, players: {}, lastAt: 0 });
      o.matches++;
      if (win) o.wins++; else o.losses++;
      o.lastAt = Math.max(o.lastAt, m.approvedAt || m.at || 0);
      (m.analysis.players || []).forEach(function (p, i) {
        if (!p.matchedNick) return;
        var pl = o.players[p.matchedNick] || (o.players[p.matchedNick] = { nick: p.matchedNick, games: 0, top1: 0 });
        pl.games++;
        if (i === 0) pl.top1++;
      });
    });
    return Object.keys(out).map(function (k) {
      var o = out[k];
      o.playerList = Object.keys(o.players).map(function (n) { return o.players[n]; }).sort(function (a, b) {
        return (b.top1 - a.top1) || (b.games - a.games) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
      });
      o.topNick = o.playerList[0] ? o.playerList[0].nick : null;
      o.topCount = o.playerList[0] ? o.playerList[0].top1 : 0;
      return o;
    }).sort(function (a, b) { return (b.matches - a.matches) || (b.wins - a.wins) || (b.lastAt - a.lastAt); });
  }

  /* Detalhe do mapa: header, J/V/D e ranking individual por Top 1. */
  function mapDetailHtml(o) {
    if (!o) return '';
    var rankCls = function (i) { return i === 0 ? ' rank-1' : (i === 1 ? ' rank-2' : (i === 2 ? ' rank-3' : '')); };
    return '<div class="map-detail">' +
      '<div class="map-detail__head">' +
        '<span class="map-thumb map-thumb--lg" style="--h:' + mapHue(o.map) + '" aria-hidden="true"><span>' + esc(mapInitials(o.map)) + '</span></span>' +
        '<div style="min-width:0"><div class="map-detail__name">' + esc(o.map) + '</div><div class="map-detail__sub">Ranking individual • histórico de partidas</div></div>' +
      '</div>' +
      '<div class="map-detail__stats">' +
        '<div class="map-detail__stat"><span>Jogos</span><strong>' + o.matches + '</strong></div>' +
        '<div class="map-detail__stat map-detail__stat--w"><span>Vitórias</span><strong>' + o.wins + '</strong></div>' +
        '<div class="map-detail__stat map-detail__stat--l"><span>Derrotas</span><strong>' + o.losses + '</strong></div>' +
      '</div>' +
      (o.playerList.length
        ? '<div class="table-wrap"><table class="table table--compact">' +
            '<thead><tr><th style="width:52px">Pos.</th><th>Jogador</th><th class="t-right">Jogos*</th><th class="t-right">Top 1</th></tr></thead>' +
            '<tbody>' + o.playerList.map(function (p, i) {
              var member = D.members.filter(function (m) { return m.nick === p.nick; })[0];
              return '<tr' + (i < 3 ? ' class="is-top' + (i + 1) + '"' : '') + '>' +
                '<td><span class="cell-rank' + rankCls(i) + '">' + (i + 1) + '</span></td>' +
                '<td><div class="cell-user">' + U.avatar(String(p.nick).slice(0, 2).toUpperCase(), member ? member.tone : 'green', { size: 26, photo: member ? member.photo : null }) +
                  '<div class="cell-user__meta"><span class="cell-user__name">' + esc(p.nick) + '</span></div></div></td>' +
                '<td class="t-right">' + p.games + '</td>' +
                '<td class="t-right"><strong class="gold-value">' + p.top1 + 'x</strong></td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>'
        : '<div class="empty">' + icon('users') + '<strong>Nenhum jogador FANATIC identificado</strong><span>Os prints aprovados deste mapa ainda não têm jogadores reconhecidos.</span></div>') +
      '<p class="txt-xs muted" style="margin-top:8px">' + icon('info') + ' * Jogos = partidas aprovadas em que o jogador apareceu neste mapa. Top 1 = vezes em que ficou em 1º no placar da equipe.</p>' +
    '</div>';
  }

  /* ==========================================================================
     ONBOARDING, DESTAQUES, MISSÕES, FEED E EVENTOS (HOME)
     ========================================================================== */
  function dayKey(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function weekKey(ts) {
    var d = new Date(ts || Date.now());
    var dow = (d.getDay() + 6) % 7; // segunda = 0
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
    return dayKey(mon.getTime());
  }
  function sessionNick(S) {
    return (S && S.session && S.session.nick) || (D.user && D.user.nick) || '';
  }
  function memberInfo(nick) {
    return (D.members || []).filter(function (m) { return m.nick === nick; })[0] || null;
  }

  function onboardingSteps(S) {
    var nick = sessionNick(S);
    var prints = S.matchPrints || [];
    var mine = prints.filter(function (m) { return m && (m.owner || '') === nick; });
    var approvedMine = prints.filter(function (m) {
      if (!m || m.status !== 'approved') return false;
      if ((m.owner || '') === nick) return true;
      return (m.awards || []).some(function (a) { return a && a.nick === nick; });
    });
    return [
      { id: 'bonus', label: 'Resgate seu bônus diário', hint: 'Volte todos os dias para aumentar a sequência.', done: U.isSameDay(S.lastBonusDate, Date.now()), cta: 'claim-bonus' },
      { id: 'print', label: 'Envie seu primeiro print', hint: 'Mande o placar da partida pela Temporada.', done: mine.length > 0, href: '#/temporada' },
      { id: 'approved', label: 'Tenha uma partida aprovada', hint: 'Assim que o print for validado, seus pontos entram no ranking.', done: approvedMine.length > 0, href: '#/temporada' },
      { id: 'spin', label: 'Resgate o bônus diário de giro', hint: 'Um giro grátis por dia na Roleta de FG.', done: U.isSameDay(S.lastSpinBonusDate, Date.now()), cta: 'claim-spin-bonus' }
    ];
  }

  function onboardingCard(S) {
    if (!(S.session && S.session.nick)) return '';
    var ob = S.onboarding || {};
    if (ob.dismissed) return '';
    var steps = onboardingSteps(S);
    var done = steps.filter(function (s) { return s.done; }).length;
    if (done >= steps.length) return '';
    var pct = Math.round((done / steps.length) * 100);
    return '<article class="card onboarding-card anim-in" style="--i:1">' +
      '<div class="onboarding-card__head">' +
        '<div>' +
          '<span class="eyebrow eyebrow--gold">' + icon('flame') + 'Comece por aqui</span>' +
          '<h3 class="onboarding-card__title">' + (done >= steps.length ? 'Tudo pronto! Você está na arena.' : 'Seus primeiros passos na FANATIC') + '</h3>' +
          '<p class="onboarding-card__text">' + (done >= steps.length ? 'Você completou o guia inicial. Agora é só disputar partidas e subir no ranking.' : 'Complete os passos abaixo para começar com o pé direito na temporada.') + '</p>' +
        '</div>' +
        '<button class="icon-btn" type="button" data-action="onboarding-dismiss" aria-label="Fechar guia de primeiros passos" title="Fechar">' + icon('x') + '</button>' +
      '</div>' +
      '<div class="onboarding-progress">' + U.progress(pct, { sm: true, label: 'Progresso do guia' }) + '<span class="onboarding-progress__txt">' + done + ' de ' + steps.length + ' concluído' + (done === 1 ? '' : 's') + '</span></div>' +
      '<div class="onboarding-steps">' + steps.map(function (s, i) {
        return '<div class="onboarding-step' + (s.done ? ' is-done' : '') + '">' +
          '<span class="onboarding-step__mark">' + (s.done ? icon('check') : (i + 1)) + '</span>' +
          '<span class="onboarding-step__body"><strong>' + esc(s.label) + '</strong><small>' + esc(s.hint) + '</small></span>' +
          (s.done ? U.badge('Feito', 'online', 'check') : (s.cta
            ? '<button class="btn btn--primary btn--sm" type="button" data-action="' + s.cta + '">Resgatar</button>'
            : (s.href ? '<a class="btn btn--secondary btn--sm" href="' + s.href + '">Abrir</a>' : ''))) +
        '</div>';
      }).join('') + '</div>' +
      '<div class="onboarding-actions">' +
        '<a class="btn btn--primary btn--sm" href="#/temporada">' + icon('upload') + 'Enviar print</a>' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="open-onboarding-tour">' + icon('info') + 'Como funciona</button>' +
      '</div>' +
    '</article>';
  }

  var MISSION_CONFIG_DEFAULT = {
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
  function missionConfig() {
    var base = JSON.parse(JSON.stringify(MISSION_CONFIG_DEFAULT));
    var ov = D.missionConfig;
    if (ov && typeof ov === 'object') {
      ['daily', 'weekly'].forEach(function (scope) {
        if (!Array.isArray(ov[scope])) return;
        ov[scope].forEach(function (m) {
          if (!m || !m.id) return;
          var hit = base[scope].filter(function (x) { return x.id === m.id; })[0];
          if (!hit) return;
          if (m.label != null && String(m.label).trim()) hit.label = String(m.label).trim().slice(0, 80);
          if (m.hint != null && String(m.hint).trim()) hit.hint = String(m.hint).trim().slice(0, 140);
          if (m.target != null && isFinite(Number(m.target))) hit.target = Math.max(1, Math.min(9999, Math.round(Number(m.target))));
          if (m.reward != null && isFinite(Number(m.reward))) hit.reward = Math.max(0, Math.min(9999, Math.round(Number(m.reward) * 100) / 100));
        });
      });
    }
    return base;
  }

  function missionBoard(S) {
    var cfg = missionConfig();
    var now = Date.now();
    var dk = dayKey(now), wk = weekKey(now);
    var nick = sessionNick(S);
    var prints = S.matchPrints || [];
    var submittedToday = 0, approvedToday = 0, weeklyWins = 0, weeklyMaps = {}, weeklyPrints = 0, weeklyKills = 0;
    var spinsToday = (S.spins || []).filter(function (sp) { return sp && sp.at && dayKey(sp.at) === dk; }).length;
    prints.forEach(function (m) {
      if (!m) return;
      var at = m.approvedAt || m.at || 0;
      var mineOwner = (m.owner || '') === nick;
      var f = (m.analysis && m.analysis.fields) || {};
      var award = (m.awards || []).filter(function (a) { return a && a.nick === nick; })[0];
      if (mineOwner && m.status !== 'processing' && dayKey(m.at || now) === dk) submittedToday++;
      if (m.status === 'approved') {
        if (dayKey(at) === dk && (award || mineOwner)) approvedToday++;
        if (weekKey(at) === wk && (award || mineOwner)) {
          if (award && f.result === 'win') weeklyWins++;
          if (award) weeklyKills += Number(award.kills) || 0;
          if (f.map) weeklyMaps[f.map] = true;
        }
      }
      if (mineOwner && m.status !== 'processing' && weekKey(m.at || now) === wk) weeklyPrints++;
    });
    var ms = S.missions || {};
    var dailyClaimed = (ms.daily && ms.daily.day === dk && Array.isArray(ms.daily.claimed)) ? ms.daily.claimed : [];
    var weeklyClaimed = (ms.weekly && ms.weekly.week === wk && Array.isArray(ms.weekly.claimed)) ? ms.weekly.claimed : [];
    var progressMap = {
      bonus: U.isSameDay(S.lastBonusDate, now) ? 1 : 0,
      print: submittedToday,
      approved: approvedToday,
      spin: spinsToday,
      wins: weeklyWins,
      maps: Object.keys(weeklyMaps).length,
      prints: weeklyPrints,
      kills: weeklyKills
    };
    function build(scope) {
      return cfg[scope].map(function (c) {
        var raw = Number(progressMap[c.id]) || 0;
        var claimedList = scope === 'daily' ? dailyClaimed : weeklyClaimed;
        var prog = Math.min(c.target, raw);
        return {
          id: c.id, scope: scope, label: c.label, hint: c.hint,
          progress: prog, rawProgress: raw, target: c.target, reward: c.reward,
          claimed: claimedList.indexOf(c.id) !== -1, reached: prog >= c.target
        };
      });
    }
    return { day: dk, week: wk, daily: build('daily'), weekly: build('weekly') };
  }

  function missionCard(S, scope) {
    var weekly = scope === 'weekly';
    var title = weekly ? 'Missões semanais' : 'Missões diárias';
    var subIcon = weekly ? 'calendar' : 'clock';
    var subBadge = weekly ? 'Renova toda semana' : 'Renova todo dia';
    if (!(S.session && S.session.nick)) {
      return '<article class="card mission-card">' +
        cardHead(title, subIcon, { right: U.badge(subBadge, 'muted') }) +
        '<div class="empty">' + icon('target') + '<strong>Entre para cumprir as ' + (weekly ? 'missões semanais' : 'missões diárias') + '</strong><span>Faça login para acompanhar o progresso e resgatar recompensas em FG.</span><button class="btn btn--primary btn--sm" type="button" data-action="login-required" data-feature="participar das missões" style="margin-top:8px">' + icon('user') + 'Entrar</button></div>' +
      '</article>';
    }
    var board = missionBoard(S);
    // Missões já resgatadas saem da lista (diárias e semanais): ficam só as que ainda faltam.
    var list = (weekly ? board.weekly : board.daily).filter(function (m) { return !m.claimed; });
    function row(m) {
      var pct = Math.round((m.progress / m.target) * 100);
      var btn = '';
      if (m.claimed) btn = U.badge('Resgatada', 'online', 'check');
      else if (m.reached) btn = '<button class="btn btn--gold btn--sm" type="button" data-action="claim-mission" data-id="' + m.id + '" data-scope="' + scope + '">' + icon('gift') + 'Resgatar +' + U.fmt(m.reward) + ' FG</button>';
      else btn = '<span class="mission-row__reward">+' + U.fmt(m.reward) + ' FG</span>';
      return '<div class="mission-row' + (m.claimed ? ' is-claimed' : (m.reached ? ' is-ready' : '')) + '">' +
        '<div class="mission-row__main">' +
          '<div class="mission-row__title">' + esc(m.label) + '</div>' +
          '<div class="mission-row__hint">' + esc(m.hint) + '</div>' +
          '<div class="mission-row__bar">' + U.progress(pct, { sm: true, label: m.label }) + '<span>' + m.progress + '/' + m.target + '</span></div>' +
        '</div>' +
        '<div class="mission-row__end">' + btn + '</div>' +
      '</div>';
    }
    return '<article class="card mission-card">' +
      cardHead(title, subIcon, { right: U.badge(subBadge, 'muted') }) +
      (list.length ? list.map(row).join('') :
        '<div class="empty">' + icon('check-circle') + '<strong>Todas as missões ' + (weekly ? 'semanais' : 'diárias') + ' foram resgatadas</strong><span>' + (weekly ? 'As próximas missões semanais aparecem na próxima semana.' : 'As próximas missões diárias aparecem amanhã.') + '</span></div>') +
    '</article>';
  }

  function sidebarMissionCard(S) {
    if (S.session && S.session.nick) {
      var board = missionBoard(S);
      var allDaily = board.daily.length > 0 && board.daily.every(function (m) { return m.claimed; });
      return missionCard(S, allDaily ? 'weekly' : 'daily');
    }
    return missionCard(S, 'daily');
  }

  function weeklyHighlights(S) {
    var from = Date.now() - 7 * 86400000;
    var by = {}, maps = {}, count = 0;
    (S.matchPrints || []).forEach(function (m) {
      if (!m || m.status !== 'approved') return;
      var at = m.approvedAt || m.at || 0;
      if (at < from) return;
      var f = (m.analysis && m.analysis.fields) || {};
      if (!f.map) return;
      count++;
      var win = f.result === 'win';
      var mo = maps[f.map] || (maps[f.map] = { map: f.map, matches: 0, wins: 0 });
      mo.matches++; if (win) mo.wins++;
      var seenNick = {};
      (m.awards || []).forEach(function (a) {
        if (!a || !a.nick) return;
        var o = by[a.nick] || (by[a.nick] = { nick: a.nick, points: 0, wins: 0, fg: 0, matches: 0 });
        o.points += Number(a.pts) || 0; if (win) o.wins++; o.fg += Number(a.fg) || 0;
        if (!seenNick[a.nick]) { seenNick[a.nick] = true; o.matches++; }
      });
    });
    var players = Object.keys(by).map(function (k) { return by[k]; });
    var topPlayer = players.slice().sort(function (a, b) { return (b.points - a.points) || (b.wins - a.wins); })[0] || null;
    var topWins = players.slice().filter(function (x) { return x.wins > 0; }).sort(function (a, b) { return (b.wins - a.wins) || (b.points - a.points); })[0] || null;
    // Quem mais jogou partidas na semana (tenta ser diferente do jogador da semana).
    var matchList = players.slice().filter(function (x) { return x.matches > 0; })
      .sort(function (a, b) { return (b.matches - a.matches) || (b.points - a.points) || (b.wins - a.wins); });
    var topMatches = matchList[0] || null;
    if (topPlayer && topMatches && topMatches.nick === topPlayer.nick && matchList.length > 1) topMatches = matchList[1];
    var mapList = Object.keys(maps).map(function (k) { return maps[k]; });
    var topMap = mapList.slice().sort(function (a, b) { return (b.matches - a.matches) || (b.wins - a.wins); })[0] || null;
    var bestMap = mapList.slice().filter(function (x) { return x.matches > 0; }).sort(function (a, b) { return ((b.wins / b.matches) - (a.wins / a.matches)) || (b.wins - a.wins) || (b.matches - a.matches); })[0] || null;
    var rm = (S.adminData && S.adminData.rankMove) || {};
    var prev = rm.prev || {}, seen = rm.seen || {};
    var topRise = Object.keys(seen).map(function (n) { return { nick: n, from: prev[n], to: seen[n] }; })
      .filter(function (x) { return x.from != null && x.to != null && x.from > x.to; })
      .map(function (x) { return { nick: x.nick, delta: x.from - x.to, to: x.to }; })
      .sort(function (a, b) { return b.delta - a.delta; })[0] || null;
    var playersRanked = players.slice().sort(function (a, b) {
      return (b.points - a.points) || (b.wins - a.wins) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
    });
    return { count: count, topPlayer: topPlayer, topWins: topWins, topMatches: topMatches, topRise: topRise, topMap: topMap, bestMap: bestMap, playersRanked: playersRanked };
  }

  function highlightsCard(S) {
    var hl = weeklyHighlights(S);
    // Mídia dos cards de pessoa: foto quadrada do perfil; sem foto => brasão do clã na moldura.
    function mediaPerson(nick, badgeIcon) {
      var photo = memberPhoto(nick) || '';
      var badge = '<span class="hl-tile__medal" aria-hidden="true">' + icon(badgeIcon) + '</span>';
      if (photo) {
        return '<span class="hl-tile__media hl-tile__media--person">' +
          '<span class="hl-tile__frame">' +
            '<img class="hl-tile__photo" src="' + esc(photo) + '" alt="Foto de ' + esc(nick) + '" width="128" height="128" loading="lazy" decoding="async">' +
            badge +
          '</span>' +
        '</span>';
      }
      return '<span class="hl-tile__media hl-tile__media--person hl-tile__media--crest">' +
        '<span class="hl-tile__frame hl-tile__frame--crest">' +
          '<img class="hl-tile__crest" src="assets/img/logo-fanatic.png" alt="Brasão FANATIC" width="128" height="128" loading="lazy" decoding="async">' +
          badge +
        '</span>' +
      '</span>';
    }
    // Mídia dos cards de mapa: imagem oficial do mapa (ou fallback com iniciais).
    function mediaMap(mapName, badgeIcon) {
      var art = mapArt(mapName);
      var badge = '<span class="hl-tile__medal hl-tile__medal--map" aria-hidden="true">' + icon(badgeIcon) + '</span>';
      if (art) {
        return '<span class="hl-tile__media hl-tile__media--map">' +
          '<span class="hl-tile__mapwrap">' +
            '<img class="hl-tile__map" src="' + esc(art) + '" alt="Mapa ' + esc(mapName) + '" loading="lazy" decoding="async">' +
            '<span class="hl-tile__mapshade" aria-hidden="true"></span>' +
            badge +
          '</span>' +
        '</span>';
      }
      return '<span class="hl-tile__media hl-tile__media--map hl-tile__media--mapfallback">' +
        '<span class="hl-tile__mapwrap" style="--h:' + mapHue(mapName) + '">' +
          '<span class="hl-tile__mapinitials">' + esc(String(mapName || '?').trim().slice(0, 2).toUpperCase()) + '</span>' +
          badge +
        '</span>' +
      '</span>';
    }
    function tile(kind, iconName, label, value, sub, attrs, tone, cta) {
      var tl = tone || 'neon';
      var badgeIcon = kind === 'map' ? iconName : (tl === 'gold' ? 'crown' : (iconName === 'swords' ? 'swords' : 'flame'));
      var mem = kind === 'person' ? memberByNick(value) : null;
      var valueInner = (mem ? U.memberPrefixIcons(mem, { size: 16 }) : '') + '<span class="hl-tile__valtext">' + esc(value) + '</span>';
      var inner = '<span class="hl-tile__aura" aria-hidden="true"></span>' +
        '<span class="hl-tile__kicker">' + icon(iconName) + '<span>' + esc(label) + '</span></span>' +
        (kind === 'map' ? mediaMap(value, badgeIcon) : mediaPerson(value, badgeIcon)) +
        '<span class="hl-tile__body"><strong class="hl-tile__value' + (kind === 'person' ? ' hl-tile__value--person' : '') + '">' + valueInner + '</strong>' + (sub ? '<span class="hl-tile__sub">' + esc(sub) + '</span>' : '') + '</span>' +
        (attrs ? '<span class="hl-tile__cta"><span>' + esc(cta || 'Ver detalhes') + '</span>' + icon('chevron-right') + '</span>' : '');
      var cls = 'hl-tile hl-tile--' + tl + ' hl-tile--' + (kind === 'map' ? 'map' : 'person') + (attrs ? '' : ' hl-tile--empty');
      return attrs
        ? '<button class="' + cls + '" type="button" ' + attrs + '>' + inner + '</button>'
        : '<div class="' + cls + '">' + inner + '</div>';
    }
    var tiles = '';
    if (hl.topPlayer) {
      tiles += tile('person', 'crown', 'Jogador da semana', hl.topPlayer.nick, U.fmt(hl.topPlayer.points) + ' pts • ' + hl.topPlayer.wins + ' vitória' + (hl.topPlayer.wins === 1 ? '' : 's'), 'data-action="open-member" data-nick="' + esc(hl.topPlayer.nick) + '"', 'gold', 'Ver perfil');
    } else {
      tiles += tile('person', 'crown', 'Jogador da semana', '—', 'Sem partidas nos últimos 7 dias', '', 'gold');
    }
    if (hl.topMatches) {
      tiles += tile('person', 'swords', 'Mais partidas', hl.topMatches.nick, hl.topMatches.matches + ' partida' + (hl.topMatches.matches === 1 ? '' : 's') + ' na semana • ' + hl.topMatches.wins + ' vitória' + (hl.topMatches.wins === 1 ? '' : 's'), 'data-action="open-member" data-nick="' + esc(hl.topMatches.nick) + '"', 'neon', 'Ver perfil');
    } else {
      tiles += tile('person', 'swords', 'Mais partidas', '—', 'Sem partidas nos últimos 7 dias', '', 'neon');
    }
    if (hl.topMap) {
      tiles += tile('map', 'map-pin', 'Mapa mais jogado', hl.topMap.map, hl.topMap.matches + ' partida' + (hl.topMap.matches === 1 ? '' : 's') + ' • ' + hl.topMap.wins + ' vitória' + (hl.topMap.wins === 1 ? '' : 's'), 'data-action="open-map" data-map="' + esc(hl.topMap.map) + '"', 'blue', 'Ver mapa');
    } else {
      tiles += tile('map', 'map-pin', 'Mapa mais jogado', '—', 'Sem partidas nos últimos 7 dias', '', 'blue');
    }
    if (hl.bestMap) {
      var wr = Math.round((hl.bestMap.wins / hl.bestMap.matches) * 100);
      tiles += tile('map', 'target', 'Aproveitamento', hl.bestMap.map, wr + '% de vitórias em ' + hl.bestMap.matches + ' partida' + (hl.bestMap.matches === 1 ? '' : 's'), 'data-action="open-map" data-map="' + esc(hl.bestMap.map) + '"', 'purple', 'Ver mapa');
    } else {
      tiles += tile('map', 'target', 'Aproveitamento', '—', 'Sem partidas nos últimos 7 dias', '', 'purple');
    }
    return '<article class="card highlights-card anim-in" style="--i:2">' +
      cardHead('Destaques da Semana', 'trending-up', { right: U.badge('Últimos 7 dias', 'muted') }) +
      '<div class="hl-grid">' + tiles + '</div>' +
    '</article>';
  }

  function activityFeed(S) {
    var items = [];
    var rm = (S.adminData && S.adminData.rankMove) || {};
    var prev = rm.prev || {}, seen = rm.seen || {};
    Object.keys(seen).forEach(function (n) {
      if (prev[n] != null && seen[n] != null && prev[n] > seen[n]) {
        items.push({ type: 'rank', at: Date.now() - 5000, nick: n, to: seen[n], delta: prev[n] - seen[n] });
      }
    });
    (S.matchPrints || []).filter(function (m) { return m && m.status === 'approved'; })
      .sort(function (a, b) { return (b.approvedAt || b.at || 0) - (a.approvedAt || a.at || 0); })
      .slice(0, 4).forEach(function (m) { items.push({ type: 'match', at: m.approvedAt || m.at || 0, m: m }); });
    items = items.sort(function (a, b) { return b.at - a.at; }).slice(0, 6);
    if (!items.length) {
      return '<div class="empty">' + icon('scan') + '<strong>Nada por aqui ainda</strong><span>Quando uma partida for aprovada ou alguém subir no ranking, a movimentação aparece aqui.</span><a class="btn btn--primary btn--sm" style="margin-top:8px" href="#/temporada">' + icon('upload') + 'Enviar print</a></div>';
    }
    return '<div class="feed-list">' + items.map(function (it) {
      if (it.type === 'rank') {
        return '<button class="feed-item feed-item--gold" type="button" data-action="open-member" data-nick="' + esc(it.nick) + '">' +
          '<span class="feed-item__icon">' + icon('trending-up') + '</span>' +
          '<span class="feed-item__body"><span class="feed-item__title">' + esc(it.nick) + ' subiu para o #' + it.to + '</span><span class="feed-item__meta">+' + it.delta + ' posição' + (it.delta === 1 ? '' : 'ões') + ' no ranking • agora</span></span>' +
          '<span class="feed-item__arrow">' + icon('chevron-right') + '</span>' +
        '</button>';
      }
      var m = it.m, f = (m.analysis && m.analysis.fields) || {};
      var isWin = f.result === 'win', isLoss = f.result === 'loss';
      var score = (f.scoreFanatic != null && f.scoreEnemy != null) ? (f.scoreFanatic + ' × ' + f.scoreEnemy) : '—';
      var top = (m.awards && m.awards[0] && m.awards[0].nick) || '';
      var nAwards = (m.awards || []).length;
      return '<div class="feed-item">' +
        '<span class="feed-item__icon ' + (isWin ? 'is-win' : (isLoss ? 'is-loss' : '')) + '">' + icon(isWin ? 'trophy' : (isLoss ? 'x-circle' : 'scan')) + '</span>' +
        '<span class="feed-item__body"><span class="feed-item__title">' + esc(f.map || 'Partida') + ' <em>' + esc(score) + '</em> — ' + (isWin ? 'Vitória' : (isLoss ? 'Derrota' : 'Partida')) + ' aprovada</span>' +
          '<span class="feed-item__meta">' + U.timeAgo(it.at) + (nAwards ? ' • ' + nAwards + ' jogador' + (nAwards > 1 ? 'es' : '') + ' pontuaram' : '') + (top ? ' • destaque ' + esc(top) : '') + '</span></span>' +
        ((m.thumb || m.hasThumb) ? '<button class="icon-btn" type="button" data-action="view-print-image" data-id="' + esc(m.id) + '" aria-label="Ver print" title="Ver print">' + icon('image') + '</button>' : '') +
      '</div>';
    }).join('') + '</div>';
  }

  function homeEvents(S) {
    var logged = !!(S.session && S.session.nick);
    var now = Date.now();
    var list = [];
    // Promoções da Loja em andamento entram primeiro nos eventos ativos.
    (D.products || []).forEach(function (p) {
      if (!p || p.active === false || (p.petId && D.petsEnabled === false)) return;
      var pr = U.productPromo(p, S);
      if (!pr.running) return;
      var priceTxt = 'de ' + U.fmt(pr.oldPrice || pr.price) + ' por ' + U.fmt(pr.price) + ' FG';
      var whenTxt = pr.mode === 'time'
        ? 'termina em ' + U.promoLeftText(pr.msLeft)
        : 'restam ' + pr.left + ' unidade' + (pr.left === 1 ? '' : 's');
      list.push({ icon: 'percent', tone: 'gold', title: 'Promoção: ' + p.name, text: priceTxt + ' • ' + whenTxt, href: '#/loja', cta: 'Aproveitar' });
    });
    if (logged && !U.isSameDay(S.lastBonusDate, now)) {
      list.push({ icon: 'gift', tone: 'gold', title: 'Bônus diário disponível', text: '+' + U.fmt(bonusAmount(S)) + ' FG esperando por você', action: 'claim-bonus', cta: 'Resgatar' });
    }
    if (logged && !U.isSameDay(S.lastSpinBonusDate, now)) {
      list.push({ icon: 'wheel', tone: 'gold', title: 'Bônus diário de giro', text: 'Resgate 1 giro grátis na Roleta', action: 'claim-spin-bonus', cta: 'Resgatar' });
    }
    var bingo = S.bingo || {};
    if (bingo.status === 'open' || bingo.status === 'running') {
      list.push({ icon: 'bingo', tone: bingo.status === 'running' ? 'neon' : 'gold', title: bingo.status === 'running' ? 'Bingo em andamento' : 'Bingo aberto', text: (bingo.edition && bingo.edition.name) || 'Bingo FANATIC', href: '#/bingo', cta: 'Participar' });
    }
    if (!list.length) return '';
    return '<section class="event-strip anim-in" style="--i:1" aria-label="Eventos ativos">' +
      list.slice(0, 5).map(function (ev) {
        var inner = '<span class="event-chip__icon event-chip__icon--' + ev.tone + '">' + icon(ev.icon) + '</span>' +
          '<span class="event-chip__body"><strong>' + esc(ev.title) + '</strong><small>' + esc(ev.text) + '</small></span>' +
          '<span class="event-chip__cta">' + esc(ev.cta) + icon('chevron-right') + '</span>';
        return ev.href
          ? '<a class="event-chip" href="' + ev.href + '">' + inner + '</a>'
          : '<button class="event-chip" type="button" data-action="' + ev.action + '">' + inner + '</button>';
      }).join('') +
    '</section>';
  }

  function myPerformanceCard(S) {
    if (!(S.session && S.session.nick)) {
      return '<article class="card perf-card anim-in" style="--i:7">' +
        cardHead('Seu desempenho', 'user', { right: U.badge('Entre para acompanhar', 'muted') }) +
        '<div class="empty">' + icon('user') + '<strong>Acompanhe sua evolução na temporada</strong><span>Entre na sua conta para ver posição, pontos, aproveitamento e seus últimos resultados.</span><button class="btn btn--primary btn--sm" type="button" data-action="login-required" data-feature="acompanhar seu desempenho" style="margin-top:8px">' + icon('user') + 'Entrar</button></div>' +
      '</article>';
    }
    var nick = sessionNick(S);
    var row = (D.ranking || []).filter(function (r) { return r.nick === nick; })[0] || {};
    var member = memberInfo(nick) || {};
    var wins = Number(member.wins) || 0;
    var losses = Number(member.losses) || 0;
    var matches = wins + losses;
    var wr = matches ? Math.round((wins / matches) * 100) : 0;
    var rank = row.rank || member.rank || '-';
    var pts = row.points != null ? row.points : (member.points || 0);
    var above = (row && row.rank > 1) ? (D.ranking || []).filter(function (r) { return r.rank === row.rank - 1; })[0] : null;
    var gap = above ? Math.max(0, (Number(above.points) || 0) - (Number(pts) || 0)) : null;
    var myApproved = (S.matchPrints || []).filter(function (m) {
      if (!m || m.status !== 'approved') return false;
      if ((m.owner || '') === nick) return true;
      return (m.awards || []).some(function (a) { return a && a.nick === nick; });
    }).sort(function (a, b) { return (b.approvedAt || b.at || 0) - (a.approvedAt || a.at || 0); }).slice(0, 5);
    var formDots = myApproved.length
      ? '<div class="perf-form">' + myApproved.slice().reverse().map(function (m) {
          var f = (m.analysis && m.analysis.fields) || {};
          var cls = f.result === 'win' ? 'is-win' : (f.result === 'loss' ? 'is-loss' : '');
          var lbl = f.result === 'win' ? 'Vitória' : (f.result === 'loss' ? 'Derrota' : 'Partida');
          return '<span class="perf-dot ' + cls + '" title="' + lbl + (f.map ? ' • ' + esc(f.map) : '') + '"></span>';
        }).join('') + '<span class="perf-form__lbl">Últimos ' + myApproved.length + ' resultado' + (myApproved.length === 1 ? '' : 's') + '</span></div>'
      : '<div class="perf-form"><span class="perf-form__lbl">Sem partidas aprovadas ainda</span></div>';
    return '<article class="card perf-card anim-in" style="--i:7">' +
      cardHead('Seu desempenho', 'user', { right: U.badge('#' + esc(String(rank)) + ' no ranking', 'gold', 'medal') }) +
      '<div class="perf-grid">' +
        '<div class="perf-stat"><span class="perf-stat__l">' + icon('medal') + 'Posição</span><strong class="perf-stat__v gold-value">#' + esc(String(rank)) + '</strong></div>' +
        '<div class="perf-stat"><span class="perf-stat__l">' + icon('target') + 'Pontos</span><strong class="perf-stat__v">' + U.fmt(pts) + '</strong></div>' +
        '<div class="perf-stat"><span class="perf-stat__l">' + icon('trending-up') + 'Aproveitamento</span><strong class="perf-stat__v">' + wr + '%</strong></div>' +
        '<div class="perf-stat"><span class="perf-stat__l">' + icon('gamepad') + 'Partidas</span><strong class="perf-stat__v">' + U.fmt(matches) + '</strong></div>' +
      '</div>' +
      (above && gap != null
        ? '<div class="mh-goal"><div class="progress-head"><span>Distância para o #' + above.rank + ' (' + esc(above.nick) + ')</span><strong>' + U.fmt(gap) + ' pts</strong></div>' + U.progress(Math.max(4, Math.min(100, ((Number(pts) || 0) / Math.max(1, Number(above.points) || 1)) * 100)), { sm: true }) + '</div>'
        : (row && row.rank === 1 ? '<div class="mh-goal mh-goal--top">' + icon('crown') + '<span>Você é o líder da temporada!</span></div>' : '')) +
      formDots +
      '<div class="onboarding-actions">' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="open-member" data-nick="' + esc(nick) + '">' + icon('user') + 'Ver meu perfil</button>' +
        '<a class="btn btn--primary btn--sm" href="#/temporada">' + icon('upload') + 'Enviar print</a>' +
      '</div>' +
    '</article>';
  }

  /* Letreiro (estilo painel de LED) com quem pontuou na última partida enviada.
     Mostra o nick e quantos pontos cada membro ganhou, rolando devagar. */
  function lastMatchTickerHtml(S) {
    var approved = (S.matchPrints || []).filter(function (m) { return m && m.status === 'approved'; });
    if (!approved.length) return '';
    var last = approved.slice().sort(function (a, b) {
      return (Number(b.approvedAt || b.at) || 0) - (Number(a.approvedAt || a.at) || 0);
    })[0];
    var awards = (last && Array.isArray(last.awards) ? last.awards : []).filter(function (a) {
      return a && a.nick && (Number(a.pts) || 0) > 0;
    }).sort(function (a, b) { return (Number(b.pts) || 0) - (Number(a.pts) || 0); });
    if (!awards.length) return '';
    var f = (last.analysis && last.analysis.fields) || {};
    function tickerItemHtml(a, isClone) {
      var pts = Number(a.pts) || 0;
      var mem = memberByNick(a.nick);
      var icons = mem ? U.memberPrefixIcons(mem, { size: 16 }) : '';
      return '<button class="led-ticker__item" type="button" data-action="open-member" data-nick="' + esc(a.nick) + '" title="Ver perfil de ' + esc(a.nick) + '"' + (isClone ? ' tabindex="-1"' : '') + '>' +
        icons + '<span class="led-ticker__nick">' + esc(a.nick) + '</span>' +
        '<b>+' + U.fmt(pts) + ' pt' + (pts === 1 ? '' : 's') + '</b></button>';
    }
    var itemsHtml = awards.map(function (a) { return tickerItemHtml(a, false); }).join('');
    var itemsCloneHtml = awards.map(function (a) { return tickerItemHtml(a, true); }).join('');
    var dur = Math.max(12, awards.length * 4);
    var resultCls = f.result === 'win' ? ' led-ticker--win' : (f.result === 'loss' ? ' led-ticker--loss' : '');
    return '<div class="led-ticker' + resultCls + '" role="group" aria-label="Últimos pontuadores da última partida enviada' + (f.map ? ': ' + esc(f.map) : '') + '">' +
      '<span class="led-ticker__tag">' + icon('crown') + 'Pontuaram</span>' +
      '<div class="led-ticker__screen"><div class="led-ticker__track" style="--led-dur:' + dur + 's">' +
        '<span class="led-ticker__group">' + itemsHtml + '</span>' +
        '<span class="led-ticker__group" aria-hidden="true">' + itemsCloneHtml + '</span>' +
      '</div></div>' +
    '</div>';
  }

  function viewHome(S) {
    var pct = seasonPercent(S);
    var top3 = D.ranking.slice(0, 3);
    var myNick = D.user && D.user.nick;
    var myRow = (D.ranking || []).filter(function (r) { return r.nick === myNick; })[0];
    var myRank = myRow ? myRow.rank : '-';
    var myPts = myRow ? myRow.points : (D.user && D.user.points) || 0;

    var hero =
      '<section class="hero anim-in" style="--i:0" aria-labelledby="heroTitle">' +
        '<img class="hero__bg" src="assets/img/banner-fanatic.jpg" alt="" width="1600" height="900" fetchpriority="high">' +
        '<div class="hero__overlay"></div>' +
        '<div class="hero__content">' +
          '<span class="eyebrow eyebrow--gold">' + icon('flame') + 'Temporada ' + esc(D.season.number) + ' • ' + esc(D.season.name) + '</span>' +
          '<h1 class="hero__title" id="heroTitle">Domine a arena.<br><span>Seja lendário.</span></h1>' +
          '<p class="hero__text">Dispute partidas ranqueadas, suba no ranking, gire a roleta de FG e troque suas conquistas por prêmios exclusivos.</p>' +
          '<div class="hero__actions">' +
            '<a class="btn btn--primary btn--lg" href="#/temporada">' + icon('trophy') + 'Ver temporada</a>' +
          '</div>' +
          '<div class="hero__stats" role="list" aria-label="Resumo da temporada">' +
            '<div class="hero__stat" role="listitem"><span class="hero__stat-l">' + icon('medal') + 'Sua posição</span><strong class="hero__stat-v">#' + esc(String(myRank)) + '</strong></div>' +
            '<div class="hero__stat" role="listitem"><span class="hero__stat-l">' + icon('target') + 'Seus pontos</span><strong class="hero__stat-v">' + U.fmt(myPts) + '</strong></div>' +
            '<div class="hero__stat" role="listitem"><span class="hero__stat-l">' + icon('calendar') + 'Dias restantes</span><strong class="hero__stat-v">' + esc(String(daysLeft(S))) + '</strong></div>' +
          '</div>' +
        '</div>' +
      '</section>';

    var shortcuts =
      '<section class="shortcuts anim-in" style="--i:1" aria-label="Atalhos rápidos">' +
        D.shortcuts.map(function (s) {
          return '<a class="card card--hover shortcut shortcut--' + esc(s.icon || 'link') + '" href="' + s.route + '"' + (s.bg ? ' style="--shortcut-bg:url(\'' + esc(s.bg) + '\')"' : '') + '>' +
            '<span class="shortcut__icon' + (s.tone === 'gold' ? ' shortcut__icon--gold' : '') + '">' + icon(s.icon) + '</span>' +
            '<span class="shortcut__body"><span class="shortcut__title">' + esc(s.title) + '</span><span class="shortcut__text">' + esc(s.text) + '</span></span>' +
            '<span class="shortcut__arrow">' + icon('chevron-right') + '</span>' +
          '</a>';
        }).join('') +
      '</section>';

    var seasonCard =
      '<article class="card season-card anim-in" style="--i:2">' +
        '<div class="card__head">' +
          '<span class="eyebrow eyebrow--neon">' + icon('trophy') + 'Temporada ' + D.season.number + ' • ' + D.season.year + '</span>' +
          U.badge('Ativa', 'online') +
        '</div>' +
        '<h3 class="season-card__title">' + titleWithHighlight(D.season.name, 1) + '</h3>' +
        '<div class="season-card__dates">' + icon('calendar') + '<span>' + D.season.startLabel + ' — ' + D.season.endLabel + '</span></div>' +
        '<p class="season-card__text">Acumule pontos em partidas ranqueadas, suba no ranking geral e conquiste premiações exclusivas.</p>' +
        '<div class="season-card__progress">' + U.progressBlock('Progresso da temporada', pct, Math.round(pct) + '%') + '</div>' +
        '<div class="season-card__timer-label">' + icon('clock') + 'Termina em</div>' +
        U.countdown(S.deadlines.seasonEnd, { label: 'Fim da temporada' }) +
      '</article>';

    var podiumCard =
      '<article class="card anim-in" style="--i:3">' +
        cardHead('Pódio da Temporada', 'crown', { link: { label: 'Classificação', href: '#/temporada' } }) +
        U.podium(top3) +
        '<p class="podium-finished" style="text-align:center">Ranking atualizado em tempo real</p>' +
      '</article>';

    var mapList = mapSummary(S);
    var latest =
      '<article class="card anim-in" style="--i:4">' +
        cardHead('Mapas', 'map-pin', mapList.length ? { right: U.badge(mapList.length + ' mapa' + (mapList.length === 1 ? '' : 's'), 'muted') } : {}) +
        (mapList.length
          ? '<div class="map-list">' + mapList.slice(0, 4).map(function (o) {
              var wr = o.matches ? Math.round((o.wins / o.matches) * 100) : 0;
              return '<button class="map-line" type="button" data-action="open-map" data-map="' + esc(o.map) + '">' +
                '<span class="map-thumb map-thumb--lg' + (mapArt(o.map) ? ' map-thumb--photo' : '') + '" style="--h:' + mapHue(o.map) + '" aria-hidden="true">' + (mapArt(o.map) ? '<img src="' + esc(mapArt(o.map)) + '" alt="" loading="lazy" decoding="async">' : '<span>' + esc(mapInitials(o.map)) + '</span>') + '</span>' +
                '<span class="map-line__body">' +
                  '<span class="map-line__title">' + esc(o.map) + '</span>' +
                  '<span class="map-line__sub">' +
                    '<span class="map-line__j">' + o.matches + ' jogo' + (o.matches === 1 ? '' : 's') + '</span>' +
                    (o.wins ? '<span class="map-line__w">' + o.wins + ' vit' + '&oacute;' + 'ria' + (o.wins === 1 ? '' : 's') + '</span>' : '') +
                    (o.losses ? '<span class="map-line__l">' + o.losses + ' derrota' + (o.losses === 1 ? '' : 's') + '</span>' : '') +
                    (!o.wins && !o.losses ? '<span class="map-line__j">sem resultado</span>' : '') +
                  '</span>' +
                  '<span class="map-line__bar" aria-hidden="true"><span style="width:' + wr + '%"></span></span>' +
                  (o.topNick
                    ? '<span class="map-line__top"><span class="map-line__crown">' + icon('crown') + '</span>' + esc(o.topNick) + '</span>'
                    : '<span class="map-line__top is-empty">Sem Top 1 registrado</span>') +
                '</span>' +
                '<span class="map-line__arrow">' + icon('chevron-right') + '</span>' +
              '</button>';
            }).join('') + '</div>'
          : '<div class="empty">' + icon('scan') + '<strong>Nenhuma partida aprovada ainda</strong><span>Envie o print da partida pela Temporada: o mapa, as vitórias/derrotas e o Top 1 aparecem aqui.</span><a class="btn btn--primary btn--sm" style="margin-top:8px" href="#/temporada">' + icon('upload') + 'Enviar print</a></div>') +
      '</article>';

    var ranking =
      '<article class="card anim-in" style="--i:5">' +
        cardHead('Ranking Geral', 'medal', { link: { label: 'Ranking completo', href: '#/temporada' } }) +
        lastMatchTickerHtml(S) +
        U.rankingTable(D.ranking, { limit: 6, compact: true }) +
      '</article>';

    var approvedPrints = (S.matchPrints || []).filter(function (m) { return m && m.status === 'approved'; });
    var activeMembers = (D.members || []).filter(function (m) { return m && m.status === 'Aprovada'; }).length || (D.members || []).length;


    var recentApproved = approvedPrints.slice().sort(function (a, b) {
      return (b.approvedAt || b.at || 0) - (a.approvedAt || a.at || 0);
    }).slice(0, 4);
    var recentMatches =
      '<article class="card anim-in" style="--i:6">' +
        cardHead('Últimas partidas aprovadas', 'history', { link: { label: 'Ver temporada', href: '#/temporada' } }) +
        (recentApproved.length
          ? '<div class="home-recent">' + recentApproved.map(function (m) {
              var f = (m.analysis && m.analysis.fields) || {};
              var isWin = f.result === 'win';
              var isLoss = f.result === 'loss';
              var score = (f.scoreFanatic != null && f.scoreEnemy != null) ? (f.scoreFanatic + ' × ' + f.scoreEnemy) : '—';
              var top = (m.awards && m.awards[0] && m.awards[0].nick) || '';
              var nAwards = (m.awards || []).length;
              return '<div class="home-recent__row">' +
                '<span class="home-recent__dot ' + (isWin ? 'is-win' : (isLoss ? 'is-loss' : '')) + '"></span>' +
                '<div class="home-recent__main">' +
                  '<div class="home-recent__title">' + esc(f.map || 'Partida') + ' <span class="home-recent__score">' + esc(score) + '</span></div>' +
                  '<div class="home-recent__meta">' + U.timeAgo(m.approvedAt || m.at) + (nAwards ? ' • ' + nAwards + ' jogador' + (nAwards > 1 ? 'es' : '') + ' pontuaram' : '') + (top ? ' • destaque ' + esc(top) : '') + '</div>' +
                '</div>' +
                '<span class="mh-result ' + (isWin ? 'is-win' : (isLoss ? 'is-loss' : '')) + '">' + (isWin ? 'Vitória' : (isLoss ? 'Derrota' : 'Partida')) + '</span>' +
                ((m.thumb || m.hasThumb) ? '<button class="icon-btn" type="button" data-action="view-print-image" data-id="' + esc(m.id) + '" aria-label="Ver print" title="Ver print">' + icon('image') + '</button>' : '') +
              '</div>';
            }).join('') + '</div>'
          : '<div class="empty">' + icon('scan') + '<strong>Nenhuma partida aprovada ainda</strong><span>Envie o print da partida pela Temporada para ver o histórico aqui.</span><a class="btn btn--primary btn--sm" style="margin-top:8px" href="#/temporada">' + icon('upload') + 'Enviar print</a></div>') +
      '</article>';

    var activePremium = (D.premiumPrizes || []).filter(function (x) { return x && x.active !== false; });
    var prizeRows = [];
    PREMIUM_PLACES.forEach(function (place) {
      activePremium.filter(function (x) { return premiumPlace(x).id === place.id; }).forEach(function (x) {
        prizeRows.push({ place: place, p: x });
      });
    });
    var homePrizes =
      '<article class="card anim-in" style="--i:7">' +
        cardHead('Premiações da Temporada', 'gift', { right: U.badge(D.season.number, 'gold', 'trophy'), link: { label: 'Ver todas', href: '#/premiacoes' } }) +
        (prizeRows.length
          ? '<div class="home-prizes">' + prizeRows.slice(0, 6).map(function (x) {
              return '<div class="home-prize">' +
                '<span class="home-prize__place">' + esc(x.place.label) + '</span>' +
                '<span class="home-prize__icon">' + icon(x.p.icon || 'gift') + '</span>' +
                '<span class="home-prize__body"><strong>' + esc(x.p.title || x.p.name || 'Prêmio') + '</strong>' + (x.p.text ? '<small>' + esc(x.p.text) + '</small>' : '') + '</span>' +
                '<span class="home-prize__tag">' + U.badge(x.p.tag || 'Prêmio', x.p.badgeStyle || 'gold', null, x.p) + '</span>' +
              '</div>';
            }).join('') + '</div>'
          : '<div class="empty">' + icon('crown') + '<strong>Nenhum prêmio em destaque ativo</strong><span>Configure em ADM • Premiações.</span></div>') +
      '</article>';

    return hero + homeEvents(S) + onboardingCard(S) + shortcuts + highlightsCard(S) +
      '<div class="grid grid--2">' + latest + ranking + '</div>' +
      '<div class="grid grid--2 home-bottom-row">' + recentMatches + homePrizes + '</div>';
  }

  /* ==========================================================================
     TEMPORADA
     ========================================================================== */
  function matchStatusBadge(st) {
    if (st === 'approved') return U.badge('Aprovada', 'online', 'check-circle');
    if (st === 'rejected') return U.badge('Recusada', 'muted', 'x-circle');
    if (st === 'processing') return U.badge('Analisando', 'gold', 'scan');
    return U.badge('Pendente', 'gold', 'clock');
  }

  /* Parte do FG da partida que pertence ao próprio jogador (não o total dos outros). */
  function printSelfFgShare(m) {
    var selfCanon = D.canonicalNick(D.user.nick);
    var sum = 0;
    ((m && m.awards) || []).forEach(function (w) {
      if (w && D.canonicalNick(w.nick) === selfCanon) sum += Number(w.fg) || 0;
    });
    return round2view(sum);
  }
  function printCreditedToSelf(m) {
    if (!m || !m.credited || typeof m.credited !== 'object') return false;
    var selfCanon = D.canonicalNick(D.user.nick);
    return Object.keys(m.credited).some(function (k) {
      return m.credited[k] && (D.canonicalNick(k) === selfCanon || k === D.user.nick);
    });
  }

  /* Situação do FG de uma partida aprovada (resgate dentro do prazo do ADM). */
  function matchFgInfo(m) {
    var cfg = D.matchFg || {};
    if (!m || m.status !== 'approved') return { state: 'none' };
    var mine = printSelfFgShare(m);
    if (printCreditedToSelf(m)) return { state: 'claimed', amount: mine, auto: true };
    if (m.fgClaimed) return { state: 'claimed', amount: mine, auto: !!m.fgCredited };
    if (!(mine > 0)) return { state: 'none' };
    var until = (m.approvedAt || m.at) + (m.fgWindowMin || cfg.windowMin || 60) * 60000;
    if (Date.now() > until) return { state: 'expired', amount: mine };
    return { state: 'claimable', amount: mine, until: until };
  }

  /* Estatísticas por membro dentro de um período (partidas aprovadas via print). */
  function periodStats(S, fromTs, toTs) {
    var out = {};
    (S.matchPrints || []).forEach(function (m) {
      if (m.status !== 'approved' || !m.awards || !m.awards.length) return;
      var at = m.approvedAt || m.at;
      if (at < fromTs || at > toTs) return;
      var win = m.analysis && m.analysis.fields && m.analysis.fields.result === 'win';
      m.awards.forEach(function (w) {
        var o = out[w.nick] || (out[w.nick] = { nick: w.nick, points: 0, matches: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, fg: 0 });
        o.points += w.pts || 0;
        o.matches += 1;
        if (win) o.wins += 1; else o.losses += 1;
        o.kills += w.kills || 0;
        o.deaths += w.deaths || 0;
        o.assists += w.assists || 0;
      });
    });
    return out;
  }

  function temporadaScoringCard(S) {
    var scoringOn = pointsActive(S);
    var mp = D.matchPoints || { lossPoint: 1, win: {} };
    var mf = D.matchFg || { first: 1, others: 0.25, windowMin: 60 };
    var posTable =
      '<div class="table-wrap scoring-table-wrap"><table class="table table--compact scoring-table">' +
        '<thead><tr><th>Equipe</th>' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (p) { return '<th class="t-right">' + p + 'º</th>'; }).join('') + '</tr></thead>' +
        '<tbody>' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (size) {
          var arr = (mp.win && mp.win[size]) || [];
          return '<tr><td><strong>' + size + 'x' + size + '</strong></td>' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (pos) {
            return pos > size
              ? '<td class="t-right muted">—</td>'
              : '<td class="t-right"><strong class="gold-value">' + (arr[pos - 1] != null ? arr[pos - 1] : 0) + '</strong></td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody>' +
      '</table></div>';
    return '<article class="card scoring-card anim-in" style="--i:6">' +
      cardHead('Como pontuar', 'target', { right: U.badge('Regras da temporada', 'muted') + (scoringOn ? ' ' + U.badge('Pontos em Dobro ativo', 'gold', 'trending-up') : '') }) +
      '<div class="notice notice--gold" style="margin-bottom:10px">' + icon('shield-check') + '<span><strong>Para receber o prêmio é obrigatório usar a TAG FANATIC ou FNTC</strong> no nick durante as partidas.</span></div>' +
      '<div class="adm-subhead" style="margin-top:0">Pontos por posição no placar FANATIC (vitória)</div>' +
      posTable +
      '<p class="txt-xs muted" style="margin-top:8px">' + icon('info') + ' O placar é lido de cima para baixo: o 1º da lista FANATIC recebe os pontos da 1ª coluna. Na derrota, cada jogador elegível recebe <strong>' + (mp.lossPoint != null ? mp.lossPoint : 1) + ' ponto</strong>.</p>' +
      '<p class="txt-xs muted" style="margin-top:6px">' + icon('coins') + ' FG por vitória: <strong>cada jogador do 1º ao 8º recebe ' + U.fmt(mf.others) + ' FG</strong>; derrota não dá FG. Resgate em até ' + U.fmt(mf.windowMin) + ' minutos.</p>' +
      '<p class="txt-xs muted" style="margin-top:6px">' + icon('wheel') + ' A cada <strong>25 vitórias</strong> você ganha <strong>1 giro</strong> na Roleta de FG.</p>' +
    '</article>';
  }

  function viewTemporada(S) {
    var pct = seasonPercent(S);
    var sort = S.rankingSort === 'wins' || S.rankingSort === 'losses' ? S.rankingSort : 'points';
    var key = sort;

    var head = U.pageHead(
      icon('trophy') + 'Temporada ' + D.season.number + ' • ' + D.season.year,
      'Temporada <em>' + esc(D.season.name) + '</em>',
      'Envie o print do placar da partida: o site lê os dados, valida a partida e credita pontos e FG automaticamente.',
      '<button class="btn btn--gold" type="button" data-action="open-print-upload">' + icon('upload') + 'Enviar print da partida</button>'
    );

    var overview =
      '<section class="card season-overview anim-in" style="--i:1">' +
        '<div>' +
          '<span class="eyebrow eyebrow--gold">' + icon('flame') + 'Temporada oficial</span>' +
          '<h2 class="season-overview__title">' + titleWithHighlight(D.season.name, 1) + '</h2>' +
          '<p class="season-overview__text">A temporada mais competitiva da FANATIC Arena. Cada vitória, abate e colocação soma pontos para o ranking geral e libera premiações exclusivas.</p>' +
          U.progressBlock('Progresso da temporada', pct, Math.round(pct) + '% • ' + daysLeft(S) + ' dias restantes') +
          '<div class="season-overview__timer" style="margin-top:14px">' +
            '<span class="season-card__timer-label" style="margin:0">' + icon('clock') + 'Termina em</span>' +
            U.countdown(S.deadlines.seasonEnd, { label: 'Fim da temporada' }) +
          '</div>' +
        '</div>' +
        '<div class="stat-tiles">' +
          U.statTile('users', U.fmt(D.season.participants), 'Participantes') +
          U.statTile('gamepad', U.fmt(D.season.matches), 'Partidas') +
          U.statTile('gift', U.fmt(D.seasonTiers.filter(function (t) { return t.active !== false; }).length), 'Faixas', { gold: true }) +
          U.statTile('calendar', daysLeft(S) + ' dias', 'Dias', { gold: true }) +
        '</div>' +
      '</section>';

    var mid =
      '<div class="grid grid--2">' +
        '<article class="card anim-in" style="--i:2">' +
          cardHead('Pódio da Temporada', 'crown', { right: U.badge('Top 3', 'gold') }) +
          U.podium(D.ranking.slice(0, 3)) +
          '<div class="podium-extra">' +
            '<div class="podium-extra__item"><span>Líder</span><strong>' + esc((D.ranking[0] || {}).nick || '—') + '</strong></div>' +
            '<div class="podium-extra__item"><span>Pontos do líder</span><strong>' + U.fmt((D.ranking[0] || {}).points || 0) + '</strong></div>' +
            '<div class="podium-extra__item"><span>Participantes</span><strong>' + U.fmt(D.season.participants) + '</strong></div>' +
          '</div>' +
          '<p class="podium-finished" style="text-align:center">Ranking atualizado em tempo real</p>' +
        '</article>' +
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Premiações da Temporada', 'gift', { link: { label: 'Ver todas', href: '#/premiacoes' } }) +
          (function () {
            var ativos = D.premiumPrizes.filter(function (p) { return p.active !== false; });
            if (!ativos.length) return '<div class="empty">' + icon('crown') + '<strong>Nenhum prêmio em destaque ativo</strong><span>Configure em ADM • Premiações.</span></div>';
            return PREMIUM_PLACES.map(function (place) {
              var itens = ativos.filter(function (p) { return premiumPlace(p).id === place.id; });
              if (!itens.length) return '';
              return '<div class="premium-group premium-group--compact premium-group--' + place.id + '">' +
                '<div class="premium-group__head"><span class="premium-group__rank">' + place.label + '</span>' + U.badge(itens.length + ' prêmio' + (itens.length > 1 ? 's' : ''), 'muted') + '</div>' +
                itens.map(function (p) {
                  return '<div class="premium-compact-row">' +
                    '<span class="premium-compact-row__icon">' + icon(p.icon) + '</span>' +
                    '<span class="premium-compact-row__title" title="' + esc(p.text) + '">' + esc(p.title) + '</span>' +
                    '<span class="premium-compact-row__tag">' + U.badge(p.tag || 'Prêmio', p.badgeStyle || 'gold', null, p) + '</span>' +
                  '</div>';
                }).join('') +
              '</div>';
            }).join('');
          })() +
        '</article>' +
      '</div>';

    /* ---------- Ranking com filtros de período, ordenação e vínculo com o clã ---------- */
    var period = S.rankingPeriod || 'season';
    var periodChips = [
      { id: 'season', label: 'Temporada' }, { id: 'today', label: 'Hoje' },
      { id: 'week', label: '7 dias' }, { id: 'month', label: '30 dias' }
    ].map(function (c) {
      return '<button class="chip' + (period === c.id ? ' is-active' : '') + '" type="button" data-action="ranking-period" data-period="' + c.id + '" aria-pressed="' + (period === c.id) + '">' + c.label + '</button>';
    }).join('');

    var memberFilter = (S.rankingMemberFilter === 'new' || S.rankingMemberFilter === 'left') ? S.rankingMemberFilter : 'all';
    var notBannedMember = function (m) {
      return !!(m && !(m.role === 'Banido' || m.status === 'Bloqueada' || m.status === 'Suspensa'));
    };
    var isNewClanMember = function (m) {
      if (!m || m.pbClanLeft === true || m.pbNewMember !== true) return false;
      var joined = Number(m.pbClanJoinedAt) || 0;
      return !joined || (Date.now() - joined) < 30 * 86400000;
    };
    var countNewMembers = (D.ranking || []).filter(isNewClanMember).length;
    var countLeftMembers = (D.members || []).filter(function (m) { return m && m.pbClanLeft === true && notBannedMember(m); }).length;
    var memberChips = [
      { id: 'all', label: 'Todos' },
      { id: 'new', label: 'Membros novos' + (countNewMembers ? ' (' + countNewMembers + ')' : '') },
      { id: 'left', label: 'Saíram do clã' + (countLeftMembers ? ' (' + countLeftMembers + ')' : '') }
    ].map(function (c) {
      return '<button class="chip' + (memberFilter === c.id ? ' is-active' : '') + '" type="button" data-action="ranking-member-filter" data-filter="' + c.id + '" aria-pressed="' + (memberFilter === c.id) + '">' + c.label + '</button>';
    }).join('');

    var rankingList;
    var periodNote = '';
    var memberNote = '';
    if (period === 'season') {
      var baseList;
      if (memberFilter === 'left') {
        baseList = (D.members || []).filter(function (m) { return m && m.pbClanLeft === true && notBannedMember(m); });
      } else {
        baseList = (D.ranking || []).filter(function (m) { return memberFilter !== 'new' || isNewClanMember(m); });
      }
      rankingList = baseList.slice().sort(function (a, b) {
        return ((b[key] || 0) - (a[key] || 0)) || ((b.wins || 0) - (a.wins || 0)) || ((b.kills || 0) - (a.kills || 0)) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
      }).map(function (r, i) {
        return Object.assign({}, r, { rank: i + 1 });
      });
      if (memberFilter === 'left') memberNote = '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Mostrando <strong>membros que saíram do clã</strong>. Eles saíram do ranking da temporada e não pontuam mais.</span></div>';
      else if (memberFilter === 'new') memberNote = '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Mostrando apenas os <strong>membros novos</strong> que entraram no clã nos últimos 30 dias.</span></div>';
    } else {
      var nowR = Date.now();
      var fromR = period === 'today' ? new Date().setHours(0, 0, 0, 0)
        : period === 'week' ? nowR - 7 * 86400000 : nowR - 30 * 86400000;
      var aggR = periodStats(S, fromR, nowR + 60000);
      rankingList = (D.members || []).filter(function (m) {
        if (!notBannedMember(m)) return false;
        if (memberFilter === 'left') return m.pbClanLeft === true;
        if (m.pbClanLeft === true) return false;
        return memberFilter !== 'new' || isNewClanMember(m);
      }).map(function (m) {
        var o = aggR[m.nick];
        if (!o) return null;
        return Object.assign({}, m, o, { rank: 0 });
      }).filter(Boolean).sort(function (a, b) {
        return ((b[key] || 0) - (a[key] || 0)) || ((b.wins || 0) - (a.wins || 0)) || ((b.kills || 0) - (a.kills || 0)) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
      }).map(function (r, i) {
        return Object.assign({}, r, { rank: i + 1 });
      });
      if (rankingList.length) periodNote = '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Período calculado a partir das <strong>partidas aprovadas pelo sistema de prints</strong> deste navegador.</span></div>';
      if (memberFilter === 'left') memberNote = '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Mostrando <strong>membros que saíram do clã</strong>.</span></div>';
      else if (memberFilter === 'new') memberNote = '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Mostrando apenas os <strong>membros novos</strong> que entraram no clã nos últimos 30 dias.</span></div>';
    }

    var rankingFull = !!S.rankingFull;
    var rankingShown = rankingFull ? rankingList : rankingList.slice(0, 10);
    var rankingMore = rankingList.length > 10
      ? '<div class="adm-form-actions" style="justify-content:center;margin-top:12px">' +
          '<button class="btn btn--secondary btn--sm" type="button" data-action="toggle-ranking-full">' +
            icon(rankingFull ? 'chevron-up' : 'chevron-down') + (rankingFull ? 'Mostrar menos' : 'Ver todos os ' + rankingList.length + ' jogadores') +
          '</button>' +
        '</div>'
      : '';
    var rankingEmpty = '';
    if (!rankingList.length) {
      var emptyTitleR = memberFilter === 'left' ? 'Nenhum membro saiu do clã' : (memberFilter === 'new' ? 'Nenhum membro novo no clã' : (period === 'season' ? 'Ranking vazio' : 'Nenhuma partida aprovada neste período'));
      var emptySubR = memberFilter === 'left' ? 'Quando um membro sair do clã oficial, ele aparece aqui.'
        : (memberFilter === 'new' ? 'Quando um novo membro entrar no clã, ele aparece aqui por 30 dias.'
          : (period === 'season' ? 'Os membros do clã aparecem aqui.' : 'Envie o print de uma partida para pontuar e aparecer aqui.'));
      rankingEmpty = '<div class="empty" style="margin-top:10px">' + icon(memberFilter === 'left' ? 'log-out' : (memberFilter === 'new' ? 'user' : 'medal')) + '<strong>' + emptyTitleR + '</strong><span>' + emptySubR + '</span></div>';
    }

    var ranking =
      '<article class="card anim-in" style="--i:5">' +
        '<div class="card__head" style="flex-wrap:wrap">' +
          '<h2 class="card__title">' + icon('medal') + '<span>Ranking ' + (period === 'season' ? 'da Temporada' : (period === 'today' ? 'de Hoje' : (period === 'week' ? 'dos últimos 7 dias' : 'dos últimos 30 dias'))) + '</span></h2>' +
          '<div class="chips" role="group" aria-label="Período do ranking">' + periodChips + '</div>' +
        '</div>' +
        '<div class="card__head ranking-tools" style="padding-top:0">' +
          '<div class="chips" role="group" aria-label="Ordenar ranking">' + [
            { id: 'points', label: 'Pontos' }, { id: 'wins', label: 'Vitórias' }, { id: 'losses', label: 'Derrotas' }
          ].map(function (c) {
            return '<button class="chip' + (sort === c.id ? ' is-active' : '') + '" type="button" data-action="sort-ranking" data-sort="' + c.id + '" aria-pressed="' + (sort === c.id) + '">' + c.label + '</button>';
          }).join('') + '</div>' +
          '<input class="input ranking-search" type="search" data-table-search="seasonRanking" placeholder="Buscar membro..." aria-label="Buscar membro no ranking">' +
        '</div>' +
        '<div class="chips ranking-members" role="group" aria-label="Filtrar membros do ranking">' + memberChips + '</div>' +
        '<div data-table-scope="seasonRanking">' +
        (rankingShown.length ? U.rankingTable(rankingShown, { season: true }) : '') +
        rankingEmpty +
        '</div>' +
        rankingMore +
        memberNote +
        periodNote +
      '</article>';

    var payoutNote = S.seasonPayout && S.seasonPayout.season === D.season.number && (S.seasonPayout.paid || S.seasonPayout.pending)
      ? '<div class="notice notice--gold anim-in" style="--i:2">' + icon('check-circle') + '<span><strong>Premiação creditada automaticamente:</strong> ' + U.fmt(S.seasonPayout.total) + ' FG distribuídos para ' + S.seasonPayout.paid + ' membro' + (S.seasonPayout.paid > 1 ? 's' : '') + ' conforme a colocação final da Temporada ' + esc(S.seasonPayout.season) + '.' + (S.seasonPayout.pending ? ' ' + S.seasonPayout.pending + ' prêmio(s) REET/PB Cash registrados para entrega.' : '') + '</span></div>'
      : '';
    return head + overview + payoutNote + mid + ranking;
  }

  /* Linha de um print enviado (usada na Temporada e no painel ADM). */
  function printRowHtml(m, withReview, opts) {
    var a = m.analysis || {};
    var f = a.fields || {};
    var fg = matchFgInfo(m);
    var title = f.map ? esc(f.map) : 'Print ' + esc(String(m.id || '').toUpperCase());
    if (f.scoreFanatic != null && f.scoreEnemy != null) title += ' • ' + f.scoreFanatic + ' x ' + f.scoreEnemy;
    var sub = [];
    if (m.status === 'processing') sub.push('Leitura em andamento' + (a.stage ? ' — ' + esc(a.stage) : ''));
    else if (f.result === 'win') sub.push('Vitória FANATIC');
    else if (f.result === 'loss') sub.push('Derrota FANATIC');
    else sub.push('Resultado não identificado');
    if (f.teamSize) sub.push(f.teamSize + ' jogadores');
    sub.push('Enviado ' + U.timeAgo(m.at));
    if (m.statusNote) sub.push(esc(m.statusNote));

    var end = '';
    if (m.status === 'processing') {
      end = '<div style="width:170px">' +
        '<div class="scan-bar"><span class="scan-bar__txt" data-print-progress-txt="' + esc(m.id) + '">' + Math.round(m.progress || 0) + '%</span>' +
        '<span style="flex:1" data-print-progress-bar="' + esc(m.id) + '">' + U.progress(Math.max(3, m.progress || 3), { sm: true }) + '</span></div>' +
      '</div>';
    } else if (fg.state === 'claimable') {
      end = '<div class="reward-row__end">' +
        '<span class="reward-row__timer" data-fg-claim-timer="' + m.id + '" data-until="' + fg.until + '">' + icon('clock') + '<span class="fg-timer__label">Resgate em</span><span class="fg-timer__clock">' + fgClockText(fg.until - Date.now()) + '</span></span>' +
        '<button class="btn btn--gold btn--sm" type="button" data-action="claim-match-fg" data-id="' + esc(m.id) + '">' + icon('coins') + 'Resgatar +' + U.fmt(fg.amount) + ' FG</button>' +
      '</div>';
    } else if (fg.state === 'claimed') {
      end = fg.amount > 0 ? U.badge('+' + U.fmt(fg.amount) + ' FG ' + (fg.auto ? 'creditado' : 'resgatado'), 'online', 'check') : '';
    } else if (fg.state === 'expired') {
      end = U.badge('Prazo de resgate encerrado', 'muted', 'clock');
    }
    if (withReview) {
      var auxMode = !!(opts && opts.aux);
      end = '<div class="adm-actions">' +
        (m.status === 'approved'
          ? '<button class="btn btn--primary btn--sm" type="button" data-action="correct-print" data-id="' + esc(m.id) + '" title="Reabrir e corrigir esta partida aprovada">' + icon('settings') + 'Corrigir</button>'
          : '<button class="btn btn--secondary btn--sm" type="button" data-action="review-print" data-id="' + esc(m.id) + '">' + icon('eye') + (m.status === 'pending' ? 'Conferir' : 'Abrir') + '</button>') +
        (m.status === 'pending'
          ? '<button class="btn btn--primary btn--sm" type="button" data-action="approve-print" data-id="' + esc(m.id) + '">' + icon('check-circle') + 'Aprovar</button>' +
            '<button class="btn btn--ghost btn--sm" type="button" data-action="reanalyze-print" data-id="' + esc(m.id) + '" title="Ler o print de novo no servidor e conferir em seguida">' + icon('scan') + 'Reanalisar</button>' +
            '<button class="btn btn--ghost btn--sm" type="button" data-action="reject-print" data-id="' + esc(m.id) + '">' + icon('x-circle') + 'Recusar</button>'
          : (m.status === 'approved' && !auxMode
              ? '<button class="btn btn--ghost btn--sm" type="button" data-action="revoke-print" data-id="' + esc(m.id) + '">' + icon('rotate-ccw') + 'Desfazer</button>'
              : '')) +
        (auxMode ? '' : '<button class="btn btn--ghost btn--sm" type="button" data-action="delete-print" data-id="' + esc(m.id) + '" title="Excluir este envio">' + icon('trash') + 'Excluir</button>') +
      '</div>';
    }
    // No painel do membro (lista "Meus envios"), ADM e Auxiliar também podem
    // abrir a correção de uma partida aprovada.
    if (!withReview && m.status === 'approved' && canCorrectPrints()) {
      end += '<div class="adm-actions"' + (end ? ' style="margin-top:6px"' : '') + '>' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="correct-print" data-id="' + esc(m.id) + '" title="Reabrir e corrigir esta partida aprovada">' + icon('settings') + 'Corrigir</button>' +
      '</div>';
    }

    var detail = '';
    if (!withReview && m.analysis && m.status !== 'processing') {
      var awardsByNick = {};
      (m.awards || []).forEach(function (w) { awardsByNick[w.nick] = w; });
      var pl = a.players || [];
      var srcLabel = a.source === 'ia' ? 'IA do servidor' : (a.source === 'ocr' ? 'OCR no navegador' : 'leitura local');
      detail =
        '<details class="print-details" data-print-detail="' + esc(m.id) + '"' + (opts && opts.open ? ' open' : '') + '>' +
          '<summary>' + icon('scan') + 'Análise e resultado</summary>' +
          '<div class="print-details__body">' +
            '<div class="kv-list">' +
              '<div class="kv-row"><span>Mapa</span><span>' + esc(f.map || 'ilegível') + '</span></div>' +
              '<div class="kv-row"><span>Resultado</span><span>' + (f.result === 'win' ? 'Vitória FANATIC' : (f.result === 'loss' ? 'Derrota FANATIC' : 'não identificado')) + '</span></div>' +
              '<div class="kv-row"><span>Placar</span><span>' + (f.scoreFanatic != null && f.scoreEnemy != null ? f.scoreFanatic + ' × ' + f.scoreEnemy : 'não identificado') + '</span></div>' +
              '<div class="kv-row"><span>Lado FANATIC</span><span>' + (f.side === 'left' ? 'Esquerda (vermelho)' : (f.side === 'right' ? 'Direita (azul)' : 'não identificado')) + '</span></div>' +
              '<div class="kv-row"><span>Confiança</span><span>' + (a.confidence != null ? a.confidence + '%' : '—') + ' • ' + srcLabel + '</span></div>' +
            '</div>' +
            (pl.length
              ? '<div class="print-players"><table><thead><tr><th>#</th><th>Jogador FANATIC</th><th>K</th><th>D</th><th>A</th><th>Pts</th><th>FG</th></tr></thead><tbody>' +
                  pl.map(function (p, i) {
                    var w = p.matchedNick ? awardsByNick[p.matchedNick] : null;
                    return '<tr>' +
                      '<td>' + (i + 1) + '</td>' +
                      '<td>' + esc(p.matchedNick || p.readNick || 'não identificado') + (p.matchedNick ? (p.tagMissing ? ' ' + U.badge('sem TAG', 'muted') : '') : ' ' + U.badge('?', 'muted')) + '</td>' +
                      '<td>' + (p.kills != null ? p.kills : '—') + '</td>' +
                      '<td>' + (p.deaths != null ? p.deaths : '—') + '</td>' +
                      '<td>' + (p.assists != null ? p.assists : '—') + '</td>' +
                      '<td>' + (w ? w.pts : '—') + '</td>' +
                      '<td>' + (w ? U.fmt(w.fg) : '—') + '</td>' +
                    '</tr>';
                  }).join('') +
                '</tbody></table></div>'
              : '') +
            (a.issues && a.issues.length
              ? '<div class="print-issues">' + a.issues.map(function (t) { return '<span>' + icon('alert') + ' ' + esc(t) + '</span>'; }).join('') + '</div>'
              : '') +
            (m.status === 'approved'
              ? '<div class="notice notice--gold" style="margin-top:8px">' + icon('check-circle') + '<span><strong>Partida confirmada pelo site.</strong>' + (function () {
                  var myFg = printSelfFgShare(m);
                  if (!(myFg > 0)) return '';
                  return ' +' + U.fmt(myFg) + ' FG ' + (printCreditedToSelf(m) ? 'creditado automaticamente na sua conta.' : (m.fgClaimed ? 'resgatado.' : 'liberado para resgate.'));
                })() + '</span></div>'
              : m.status === 'rejected'
                ? '<div class="notice" style="margin-top:8px">' + icon('x-circle') + '<span><strong>Recusada:</strong> ' + esc(m.rejectNote || 'não aceita') + '</span></div>'
                : '<div class="notice" style="margin-top:8px">' + icon('clock') + '<span><strong>Aguardando conferência do ADM</strong> por dados inconclusivos.</span></div>') +
          '</div>' +
        '</details>';
    }

    return '<div class="print-row">' +
      '<span class="print-row__thumb">' + (m.thumb
        ? '<img src="' + esc(m.thumb) + '" alt="Miniatura do print enviado" loading="lazy" decoding="async">'
        : icon('image') + (m.hasThumb ? '<img alt="Miniatura do print enviado" data-print-thumb="' + esc(m.id) + '" loading="lazy" decoding="async">' : '')) + '</span>' +
      '<div class="print-row__body">' +
        '<div class="print-row__title"><span>' + title + '</span>' + matchStatusBadge(m.status) + (a.confidence != null && m.status !== 'processing' ? U.badge('Leitura ' + a.confidence + '%', a.confidence >= 70 ? 'online' : 'muted', 'scan') : '') + (m.aiVerdict && m.aiVerdict.engine ? U.badge('IA FANATIC', m.aiVerdict.decision === 'reject' ? 'live' : (m.aiVerdict.decision === 'approve' ? 'online' : 'gold'), 'cpu') : '') + (m.review && m.review.by ? U.badge(m.review.by === 'Auxiliar' ? 'Conferida pelo Auxiliar' : 'Conferida pelo ADM', 'gold', 'shield-check') : '') + '</div>' +
        '<div class="print-row__sub">' + sub.join(' • ') + '</div>' +
        (m.status === 'rejected' && m.rejectNote ? '<div class="print-row__desc">Motivo: ' + esc(m.rejectNote) + '</div>' : '') +
        (m.status === 'approved' && m.awards && m.awards.length ? '<div class="print-row__desc">' + m.awards.length + ' jogador' + (m.awards.length > 1 ? 'es' : '') + ' FANATIC pontuado' + (m.awards.length > 1 ? 's' : '') + ' nesta partida.</div>' : '') +
        detail +
      '</div>' +
      '<div class="print-row__end">' + end + '</div>' +
    '</div>';
  }

  function round2view(n) { return Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100; }


  /* ==========================================================================
     PARTIDAS
     ========================================================================== */
  function roomCard(room, S) {
    var st = U.roomStatus(room, room.deadline);
    var joined = (S.joinedRooms || []).indexOf(room.id) !== -1;
    var filled = Math.min(room.slots, room.filled + (joined ? 1 : 0));
    var free = Math.max(0, room.slots - filled);
    var pct = (filled / room.slots) * 100;

    var statusBadge;
    if (st === 'open') statusBadge = joined ? '<span class="badge badge--online">' + icon('check') + 'Inscrito</span>' : '<span class="badge badge--online"><span class="dot dot--online"></span>Aberta</span>';
    else if (st === 'live') statusBadge = '<span class="badge badge--live"><span class="dot dot--gold"></span>Ao vivo</span>';
    else if (st === 'full') statusBadge = U.badge('Sala cheia', 'muted', 'lock');
    else statusBadge = U.badge('Finalizada', 'muted', 'check');

    var foot;
    if (st === 'open') {
      if (joined) {
        foot = '<button class="btn btn--primary" type="button" disabled>' + icon('check') + 'Inscrito na sala</button>' +
               '<button class="btn btn--secondary btn--icon" type="button" data-action="leave-room" data-id="' + room.id + '" aria-label="Sair da sala" title="Sair da sala">' + icon('x') + '</button>';
      } else {
        foot = '<button class="btn btn--primary" type="button" data-action="join-room" data-id="' + room.id + '">' + icon('gamepad') + 'Entrar na sala</button>';
      }
    } else if (st === 'live') {
      foot = '<button class="btn btn--gold" type="button" data-action="watch-room" data-id="' + room.id + '">' + icon('eye') + 'Assistir ao vivo</button>';
    } else if (st === 'full') {
      foot = '<button class="btn btn--secondary" type="button" disabled>' + icon('lock') + 'Sala cheia</button>';
    } else {
      foot = '<span class="badge badge--muted">' + icon('check') + 'Partida encerrada</span>';
    }

    return '<article class="card match-card' + (st === 'live' ? ' match-card--live' : '') + (joined ? ' match-card--joined' : '') + '">' +
      '<div class="match-card__head">' +
        '<span class="match-card__mode">' + icon('crosshair') + esc(room.mode) + '</span>' +
        statusBadge +
      '</div>' +
      '<div class="match-card__map">' + icon('map-pin') + '<b>' + esc(room.map) + '</b><span>•</span><span>' + esc(room.when) + '</span>' +
        (room.custom ? '<span class="badge badge--gold" style="margin-left:auto">Sua sala</span>' : '') +
      '</div>' +
      '<div class="match-card__info">' +
        '<div class="match-card__info-item"><span class="match-card__info-label">Prêmio</span><span class="match-card__info-value gold">' + U.fmt(room.prizeFg) + ' FG</span></div>' +
        '<div class="match-card__info-item"><span class="match-card__info-label">Entrada</span><span class="match-card__info-value">' + (room.entryFg ? U.fmt(room.entryFg) + ' FG' : 'Grátis') + '</span></div>' +
        '<div class="match-card__info-item"><span class="match-card__info-label">Vagas</span><span class="match-card__info-value">' + filled + '/' + room.slots + '</span></div>' +
      '</div>' +
      '<div class="match-card__slots">' +
        '<div class="progress-head"><span>' + esc(room.host) + ' • Sala ' + esc(room.room) + '</span><strong>' + (free > 0 ? free + ' vaga' + (free > 1 ? 's' : '') : 'Lotada') + '</strong></div>' +
        U.progress(pct, { sm: true }) +
      '</div>' +
      (st === 'open' ? '<div class="row row--between"><span class="card__sub" style="margin:0">' + icon('clock') + ' Começa em</span>' + U.countdown(room.deadline, { sm: true, label: 'Início da sala' }) + '</div>' : '') +
      '<div class="match-card__foot">' + foot + '</div>' +
    '</article>';
  }

  function viewPartidas(S) {
    var filter = S.roomFilter || 'all';
    var rooms = getRooms(S);
    var filtered = rooms.filter(function (r) {
      return filter === 'all' || U.roomStatus(r, r.deadline) === filter;
    });

    var head = U.pageHead(
      icon('gamepad') + 'Competitivo',
      'Partidas <em>da Arena</em>',
      'Entre em salas abertas, acompanhe partidas ao vivo e veja o desempenho das suas últimas disputas.',
      '<button class="btn btn--primary" type="button" data-action="open-create-room">' + icon('plus') + 'Criar sala</button>'
    );

    var filters = [
      { id: 'all', label: 'Todas' }, { id: 'open', label: 'Abertas' }, { id: 'live', label: 'Ao vivo' },
      { id: 'full', label: 'Cheias' }, { id: 'finished', label: 'Finalizadas' }
    ];
    var chips = '<div class="chips" role="group" aria-label="Filtrar salas">' + filters.map(function (f) {
      return '<button class="chip' + (filter === f.id ? ' is-active' : '') + '" type="button" data-action="filter-rooms" data-filter="' + f.id + '" aria-pressed="' + (filter === f.id) + '">' + f.label + '</button>';
    }).join('') + '</div>';

    var grid = filtered.length
      ? '<div class="match-grid">' + filtered.map(function (r) { return roomCard(r, S); }).join('') + '</div>'
      : '<div class="card"><div class="empty">' + icon('search') + '<strong>Nenhuma sala encontrada</strong><span>Altere o filtro ou crie uma nova sala para começar.</span></div></div>';

    var historyTable =
      '<article class="card anim-in" style="--i:4">' +
        cardHead('Suas últimas partidas', 'clock', { right: U.badge(D.latestMatches.length + ' partidas', 'muted') }) +
        '<div class="table-wrap"><table class="table">' +
          '<thead><tr><th>Modo</th><th class="hide-sm">Mapa</th><th>Resultado</th><th class="t-right hide-xs">Abates</th><th class="t-right">FG</th><th class="hide-sm">Quando</th></tr></thead>' +
          '<tbody>' + D.latestMatches.map(function (m) {
            var win = m.status === 'win';
            return '<tr>' +
              '<td><strong class="white">' + esc(m.mode) + '</strong></td>' +
              '<td class="hide-sm">' + esc(m.map) + '</td>' +
              '<td>' + U.badge(m.result, win ? 'online' : 'muted') + '</td>' +
              '<td class="t-right hide-xs">' + m.kills + '</td>' +
              '<td class="t-right">' + (m.fg ? '<span class="fg-value">+' + U.fmt(m.fg) + '<span class="fg-mark" aria-hidden="true">FG</span></span>' : '<span class="muted">—</span>') + '</td>' +
              '<td class="hide-sm muted txt-sm">' + esc(m.time) + '</td>' +
            '</tr>';
          }).join('') + '</tbody>' +
        '</table></div>' +
      '</article>';

    return head +
      '<div class="toolbar anim-in" style="--i:1">' + chips + '<span class="txt-sm muted">' + filtered.length + ' sala' + (filtered.length === 1 ? '' : 's') + ' encontrada' + (filtered.length === 1 ? '' : 's') + '</span></div>' +
      '<div class="anim-in" style="--i:2">' + grid + '</div>' +
      historyTable;
  }

  /* ==========================================================================
     BRASILEIRÃO
     ========================================================================== */
  function viewBrasileirao(S) {
    var L = D.league;

    var head = U.pageHead(
      icon('flag') + 'Liga oficial',
      'Brasileirão <em>FANATIC</em>',
      'Acompanhe a Série Ouro: classificação, próximos confrontos, resultados e a corrida pela artilharia.',
      U.badge(L.round, 'gold', 'calendar')
    );

    var hero =
      '<section class="league-hero anim-in" style="--i:1">' +
        '<img class="league-hero__bg" src="assets/img/art-02.jpg" alt="" width="900" height="506" loading="lazy">' +
        '<span class="eyebrow eyebrow--gold">' + icon('flame') + L.split + '</span>' +
        '<h2 class="league-hero__title">Brasileirão <span>FANATIC</span></h2>' +
        '<p class="league-hero__text">Oito equipes de elite disputam o título do split. Os quatro primeiros avançam aos playoffs e os dois últimos deixam a Série Ouro.</p>' +
        '<div class="league-hero__meta">' +
          U.badge('8 equipes', 'muted', 'users') + U.badge('Top 4 → Playoffs', 'online', 'trophy') + U.badge('Rodada 14 de 18', 'gold', 'calendar') +
        '</div>' +
      '</section>';

    var tableRows = L.teams.map(function (t) {
      var zoneCls = t.zone === 'leader' ? 'zone-leader' : (t.zone === 'playoff' ? 'zone-playoff' : (t.zone === 'out' ? 'zone-out' : ''));
      return '<tr class="' + zoneCls + '">' +
        '<td><span class="cell-rank' + (t.pos === 1 ? ' rank-1' : (t.pos <= 3 ? ' rank-' + t.pos : '')) + '">' + t.pos + '</span></td>' +
        '<td><div class="team-cell"><span class="team-tag team-tag--' + t.tone + '">' + esc(t.tag) + '</span><span class="team-cell__name">' + esc(t.name) + '</span></div></td>' +
        '<td class="t-right"><strong class="gold-value">' + t.pts + '</strong></td>' +
        '<td class="t-right hide-sm">' + t.j + '</td>' +
        '<td class="t-right hide-sm">' + t.v + '</td>' +
        '<td class="t-right hide-xs">' + (t.sg > 0 ? '+' : '') + t.sg + '</td>' +
      '</tr>';
    }).join('');

    var table =
      '<article class="card anim-in" style="--i:2">' +
        cardHead('Classificação', 'trophy', { right: U.badge('Série Ouro', 'gold', 'medal') }) +
        '<div class="table-wrap"><table class="table">' +
          '<thead><tr><th style="width:34px">#</th><th>Equipe</th><th class="t-right">P</th><th class="t-right hide-sm">J</th><th class="t-right hide-sm">V</th><th class="t-right hide-xs">SG</th></tr></thead>' +
          '<tbody>' + tableRows + '</tbody>' +
        '</table></div>' +
        '<div class="zone-legend" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--c-border-dark)">' +
          '<span><i class="zone-bar zone-bar--gold"></i>Líder</span>' +
          '<span><i class="zone-bar"></i>Playoffs (1º–4º)</span>' +
          '<span><i class="zone-bar zone-bar--gray"></i>Zona de saída (7º–8º)</span>' +
        '</div>' +
      '</article>';

    var nextMatches =
      '<article class="card anim-in" style="--i:3">' +
        cardHead('Próximos confrontos', 'calendar', { right: U.badge('Rodada 15', 'muted') }) +
        '<div>' + L.nextMatches.map(function (m) {
          return '<div class="vs-row">' +
            '<div class="vs-team"><span class="team-tag">' + esc(m.homeTag) + '</span><span class="vs-team__name">' + esc(m.home) + '</span></div>' +
            '<div class="vs-center">' + (m.live ? '<span class="badge badge--live"><span class="dot dot--gold"></span>Ao vivo</span>' : '<span class="vs-center__x">VS</span><span class="vs-center__time">' + esc(m.when) + '</span>') + '</div>' +
            '<div class="vs-team vs-team--right"><span class="team-tag">' + esc(m.awayTag) + '</span><span class="vs-team__name">' + esc(m.away) + '</span></div>' +
          '</div>';
        }).join('') + '</div>' +
      '</article>';

    var results =
      '<article class="card anim-in" style="--i:4">' +
        cardHead('Últimos resultados', 'check-circle', { right: U.badge('Rodada 14', 'muted') }) +
        '<div>' + L.results.map(function (r) {
          return '<div class="score-row">' +
            '<span class="score-row__team' + (r.hs > r.as ? ' is-winner' : '') + '">' + esc(r.home) + '</span>' +
            '<span class="score-row__score"><b>' + r.hs + '</b> × <b>' + r.as + '</b></span>' +
            '<span class="score-row__team score-row__team--right' + (r.as > r.hs ? ' is-winner' : '') + '">' + esc(r.away) + '</span>' +
          '</div>';
        }).join('') + '</div>' +
      '</article>';

    var scorers =
      '<article class="card anim-in" style="--i:5">' +
        cardHead('Artilharia', 'target', { right: U.badge('Gols na Série Ouro', 'muted') }) +
        '<div class="list">' + L.scorers.map(function (p, i) {
          return '<div class="list-row">' +
            '<span class="cell-rank' + (i === 0 ? ' rank-1' : '') + '" style="width:22px">' + (i + 1) + '</span>' +
            U.avatar(p.initials, p.tone, { size: 34, photo: memberPhoto(p.name) }) +
            '<div class="list-row__body"><div class="list-row__title">' + esc(p.name) + '</div><div class="list-row__sub">' + esc(p.team) + '</div></div>' +
            '<div class="list-row__end"><span class="gold-value" style="font-size:16px">' + p.goals + '</span><span class="txt-xs muted" style="font-family:var(--f-alt);letter-spacing:.08em;text-transform:uppercase">gols</span></div>' +
          '</div>';
        }).join('') + '</div>' +
      '</article>';

    return head + hero + table +
      '<div class="grid grid--2">' + nextMatches + results + '</div>' +
      scorers;
  }

  /* ==========================================================================
     ROLETA
     ========================================================================== */
  function viewRoleta(S) {
    var R = D.roulette;
    var logged = !!(S.session && S.session.nick);
    var active = logged && goldActive(S);
    var baseSpins = logged ? ((D.user && D.user.spinsTotal) || 0) : 0;
    var totalWon = logged ? S.spins.reduce(function (acc, s) { return acc + s.prize; }, 0) : 0;
    var best = logged ? S.spins.reduce(function (m, s) { return Math.max(m, s.prize); }, 0) : 0;

    var head = U.pageHead(
      icon('wheel') + 'Jogos & prêmios',
      'Roleta <em>de FG</em>',
      'Use seus giros bônus e concorra a prêmios em FG na hora. Quanto maior o prêmio, menor a chance — mas a sorte está do seu lado.',
      U.badge('Prêmio máximo: ' + U.fmt(maxPrize()) + ' FG', 'gold', 'crown')
    );

    var prizesSorted = R.segments.slice().sort(function (a, b) { return b.value - a.value; });
    var prizesHtml = '<div class="prize-grid">' + prizesSorted.map(function (p) {
      var gold = p.value >= 500;
      return '<div class="prize">' +
        '<span class="prize__swatch' + (gold ? ' prize__swatch--gold' : (p.color === '#191919' ? ' prize__swatch--dark' : '')) + '" style="background:' + (gold ? 'var(--c-gold)' : p.color) + '"></span>' +
        '<span class="prize__value">' + U.fmt(p.value) + ' FG</span>' +
      '</div>';
    }).join('') + '</div>';

    var history = S.spins.length
      ? S.spins.slice(0, 6).map(function (s) {
          return '<div class="history-row">' +
            '<span class="history-row__icon">' + icon('coins') + '</span>' +
            '<span class="history-row__label">' + (s.doubled ? 'Prêmio em dobro (Gold em Dobro)' : 'Giro na roleta') + '</span>' +
            '<span class="history-row__value">+' + U.fmt(s.prize) + ' FG</span>' +
            '<span class="history-row__time">' + U.timeAgo(s.at) + '</span>' +
          '</div>';
        }).join('')
      : '<div class="empty">' + icon('wheel') + '<strong>Nenhum giro ainda</strong><span>Gire a roleta para começar seu histórico de prêmios.</span></div>';

    var wheelCard =
      '<article class="card wheel-card anim-in" style="--i:1">' +
        '<div class="card__head">' +
          '<h2 class="card__title card__title--neon">' + icon('wheel') + '<span>Roleta FANATIC</span></h2>' +
          (logged ? U.badge(U.fmt(S.bonusSpins) + ' giro' + (S.bonusSpins === 1 ? '' : 's') + ' disponível' + (S.bonusSpins === 1 ? '' : 'is'), 'gold', 'wheel') : U.badge('Entre para jogar', 'muted', 'lock')) +
        '</div>' +
        '<div class="wheel-stage">' +
          '<span class="wheel-pointer" aria-hidden="true"><svg viewBox="0 0 36 42" fill="currentColor"><path d="M18 42 2 10a3 3 0 0 1 2.7-4.3h26.6A3 3 0 0 1 34 10L18 42Z"/><circle cx="18" cy="14" r="4.2" fill="#0A0A0A"/></svg></span>' +
          '<div class="wheel is-resetting" id="wheel" style="background:' + wheelBackground(R.segments) + ';transform:rotate(' + (S.wheelRotation || 0) + 'deg)" role="img" aria-label="Roleta de prêmios em FG">' +
            '<div class="wheel__lines"></div>' +
            '<div class="wheel__labels">' + wheelLabels(R.segments) + '</div>' +
          '</div>' +
          '<div class="wheel__hub" aria-hidden="true"><b>FG</b><small>Roleta</small></div>' +
        '</div>' +
        '<div class="wheel-actions">' +
          (logged
            ? '<button class="btn btn--primary btn--lg" type="button" id="spinBtn" data-action="spin-wheel"' + (S.spinning || S.bonusSpins <= 0 ? ' disabled' : '') + '>' + icon('rotate-ccw') + (S.spinning ? 'Girando...' : (S.bonusSpins > 0 ? 'Girar com giro bônus (' + U.fmt(S.bonusSpins) + ')' : 'Sem giros disponíveis')) + '</button>' +
              '<p class="wheel-actions__note"><b>Giros bônus disponíveis:</b> ' + U.fmt(S.bonusSpins) + '. Ganhe giros comprando na Loja, em eventos do ADM, em sorteios ou em conquistas. Prêmio creditado na hora.' + (active ? ' <b>Gold em Dobro ativo:</b> prêmios em FG dobrados!' : '') + '</p>'
            : '<button class="btn btn--gold btn--lg" type="button" data-action="login-required" data-feature="girar a roleta">' + icon('user') + 'Entrar para girar</button>' +
              '<p class="wheel-actions__note">Entre na sua conta para ver seus giros e concorrer aos prêmios. Visitantes podem acompanhar a roleta.</p>') +
        '</div>' +
      '</article>';

    var side =
      '<div class="stack">' +
        '<article class="card anim-in" style="--i:2">' +
          cardHead('Prêmios da roleta', 'gift', { right: U.badge(R.segments.length + ' faixas', 'muted') }) +
          prizesHtml +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Cada giro usa <strong>1 giro bônus</strong> (não desconta FG). O prêmio é creditado automaticamente no seu saldo.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Seus giros', 'clock') +
          (logged
            ? '<div class="stat-tiles stat-tiles--mini stat-tiles--2" style="margin-bottom:12px">' +
                U.statTile('wheel', U.fmt(baseSpins + S.spins.length), 'Giros') +
                U.statTile('gift', U.fmt(S.bonusSpins), 'Giros bônus') +
                U.statTile('coins', U.fmt(totalWon), 'Total ganho', { gold: true }) +
                U.statTile('crown', U.fmt(best), 'Maior prêmio', { gold: true }) +
              '</div>' +
              history
            : '<div class="empty">' + icon('lock') + '<strong>Entre para ver seus giros</strong><span>Giros, prêmios ganhos e histórico ficam na sua conta.</span><button class="btn btn--primary btn--sm" style="margin-top:8px" type="button" data-action="login-required" data-feature="ver seus giros">' + icon('user') + 'Entrar ou criar conta</button></div>') +
        '</article>' +
      '</div>';

    return head + '<div class="roulette-grid">' + wheelCard + side + '</div>';
  }

  /* ==========================================================================
     PREMIAÇÕES
     ========================================================================== */
  function achievementCard(a, info) {
    var pct = (info.progress / info.goal) * 100;
    var cls = info.claimed ? 'ach--claimed' : (info.unlocked ? 'ach--unlocked' : 'ach--locked');
    var status, foot;
    if (info.claimed) {
      status = U.badge('Resgatada', 'online', 'check');
      foot = '<span class="ach__reward">' + icon('coins') + '+' + U.fmt(a.reward) + ' FG</span><span class="badge badge--online">' + icon('check') + 'Resgatada</span>';
    } else if (info.unlocked) {
      status = U.badge('Disponível', 'gold', 'sparkles');
      foot = '<span class="ach__reward">' + icon('coins') + '+' + U.fmt(a.reward) + ' FG</span>' +
        '<button class="btn btn--gold btn--sm" type="button" data-action="claim-achievement" data-id="' + a.id + '">' + icon('gift') + 'Resgatar</button>';
    } else {
      status = U.badge(info.progress + '/' + info.goal, 'muted');
      foot = '<span class="ach__reward">' + icon('coins') + '+' + U.fmt(a.reward) + ' FG</span><span class="txt-xs muted num">' + U.fmt(info.rawProgress) + ' / ' + U.fmt(info.goal) + '</span>';
    }
    return '<div class="ach ' + cls + '">' +
      '<div class="ach__head">' +
        '<span class="ach__icon">' + icon(info.unlocked ? a.icon : 'lock') + '</span>' +
        status +
      '</div>' +
      '<div class="ach__name">' + esc(a.name) + '</div>' +
      '<div class="ach__desc">' + esc(a.desc) + '</div>' +
      (!info.unlocked ? U.progress(pct, { sm: true, gold: true }) : '') +
      '<div class="ach__foot">' + foot + '</div>' +
    '</div>';
  }

  function viewPremiacoes(S) {
    var logged = !!(S.session && S.session.nick);
    var activeAchievements = D.achievements.filter(function (a) { return a.active !== false; });
    var activePremium = D.premiumPrizes.filter(function (p) { return p.active !== false; });
    var items = activeAchievements.map(function (a) { return { a: a, info: U.achievementInfo(a, S) }; });
    var unlocked = items.filter(function (x) { return x.info.unlocked; }).length;
    var claimable = items.filter(function (x) { return x.info.unlocked && !x.info.claimed; }).length;

    var head = U.pageHead(
      icon('gift') + 'Conquistas & recompensas',
      'Central de <em>Premiações</em>',
      'Desbloqueie conquistas jogando, resgate recompensas em FG e acompanhe os prêmios exclusivos da temporada.',
      (logged && claimable ? '<button class="btn btn--gold" type="button" data-action="claim-all">' + icon('gift') + 'Resgatar ' + claimable + ' prêmio' + (claimable > 1 ? 's' : '') + '</button>' : '') +
      (logged ? (activeAchievements.length ? U.badge(unlocked + '/' + activeAchievements.length + ' desbloqueadas', 'gold', 'medal') : U.badge('Novas em breve', 'gold', 'gift')) : U.badge('Acesso do membro', 'muted', 'lock'))
    );

    var premium =
      '<article class="card card--gold prz-card anim-in" style="--i:1">' +
        cardHead('Prêmios por colocação', 'crown', { right: U.badge('Temporada ' + D.season.number, 'gold', 'trophy') }) +
        '<div class="premium-board">' + PREMIUM_PLACES.map(function (place) {
          var items = activePremium.filter(function (p) { return premiumPlace(p).id === place.id; });
          var placeIcon = place.id === 'top1' ? 'crown' : (place.id === 'top2' ? 'medal' : (place.id === 'top3' ? 'star' : 'users'));
          return '<section class="premium-tier premium-tier--' + place.id + '">' +
            (place.id === 'top1' ? '<img class="premium-tier__art" src="assets/img/premios/elenco-premios.png" alt="" width="300" height="332" loading="lazy" decoding="async" aria-hidden="true">' : '') +
            '<div class="premium-tier__head">' +
              '<span class="premium-tier__rank">' + icon(placeIcon) + '<span>' + esc(place.label) + '</span></span>' +
            '</div>' +
            (items.length
              ? '<div class="premium-tier__list">' + items.map(function (p) {
                  return '<div class="premium-tier__prize">' +
                    '<span class="premium-tier__ico">' + icon(p.icon) + '</span>' +
                    '<div class="premium-tier__body">' +
                      '<div class="premium-tier__title">' + esc(p.title) + '</div>' +
                      '<div class="premium-tier__text">' + esc(p.text) + '</div>' +
                    '</div>' +
                  '</div>';
                }).join('') + '</div>'
              : '<div class="premium-tier__empty">' + icon('plus') + '<span>Nenhum prêmio cadastrado para esta colocação.</span></div>') +
          '</section>';
        }).join('') + '</div>' +
      '</article>';

    var achievements = logged
      ? '<article class="card anim-in" style="--i:2">' +
          cardHead('Suas conquistas', 'medal', { right: activeAchievements.length ? '<span class="txt-sm muted">' + unlocked + ' de ' + activeAchievements.length + ' concluídas</span>' : U.badge('Em breve', 'gold', 'gift') }) +
          (items.length
            ? '<div class="ach-grid">' + items.map(function (x) { return achievementCard(x.a, x.info); }).join('') + '</div>'
            : '<div class="empty">' + icon('medal') + '<strong>Nenhuma conquista ativa</strong><span>Em breve novas conquistas disponíveis para os membros.</span></div>') +
        '</article>'
      : '<article class="card anim-in" style="--i:2">' +
          cardHead('Suas conquistas', 'medal') +
          '<div class="empty">' + icon('lock') + '<strong>Entre para ver suas conquistas</strong><span>O progresso e as recompensas são de cada conta.</span>' +
            '<button class="btn btn--primary btn--sm" style="margin-top:8px" type="button" data-action="login-required" data-feature="ver suas conquistas">' + icon('user') + 'Entrar ou criar conta</button>' +
          '</div>' +
        '</article>';

    return head + premium + achievements;
  }

  /* ==========================================================================
     LOJA
     ========================================================================== */
  function productCard(p, S) {
    if (p.petId && D.petsEnabled === false) return '';
    var owned = !p.consumable && S.ownedItems.indexOf(p.id) !== -1;
    var isPet = !!p.petId;
    var petEquipped = isPet && owned && S.equippedPet === p.petId;
    var boostOn = (p.effect === 'points-double' && pointsActive(S)) || (p.effect === 'fg-double' && goldActive(S));
    var boostLabel = p.effect === 'fg-double' ? 'Ativo • 2x FG' : 'Ativo • 2x pontos';
    var promo = U.productPromo(p, S);
    var fgMark = U.fgMark();
    var mediaCls = p.media === 'gold' ? ' product__media--gold' : (p.media === 'art' ? ' product__media--art' : '');
    var themeCls = p.category ? ' product__media--' + String(p.category).replace(/[^a-z0-9_-]/gi, '') : '';
    var petCls = isPet ? ' product__media--pet' : '';
    var curMark = fgMark;
    var buyCls = p.media === 'gold' ? 'btn--gold' : 'btn--primary';
    var gainBadges = [];
    if (isPet) gainBadges.push('<span class="product__gain product__gain--pet">' + icon('paw') + 'Mascote 3D incluído</span>');
    if (p.effect === 'spin') gainBadges.push('<span class="product__gain product__gain--effect">' + icon('wheel') + 'Ganha +1 giro bônus na Roleta</span>');
    else if (p.effect === 'fg-double') gainBadges.push('<span class="product__gain product__gain--effect">' + icon('sparkles') + 'Ativa FG em dobro por 24h</span>');
    else if (p.effect === 'points-double') gainBadges.push('<span class="product__gain product__gain--effect">' + icon('trending-up') + 'Ativa Pontos em dobro por 24h</span>');
    var gainsHtml = gainBadges.length ? '<div class="product__gains">' + gainBadges.join('') + '</div>' : '';
    var oldPriceHtml = promo.active
      ? (promo.running && promo.showOld ? '<span class="product__old">' + U.fmt(promo.oldPrice) + '</span>' : '')
      : (p.oldPrice ? '<span class="product__old">' + U.fmt(p.oldPrice) + '</span>' : '');
    var promoStrip = '';
    if (promo.running) {
      if (promo.mode === 'time') {
        promoStrip = '<div class="product__promo product__promo--time">' +
          '<span class="product__promo-label">' + icon('clock') + 'Termina em</span>' +
          '<strong class="product__promo-clock" data-promo-until="' + promo.endsAt + '">' + U.promoLeftText(promo.msLeft) + '</strong>' +
        '</div>';
      } else {
        var pctSold = promo.limit ? Math.min(100, Math.round((promo.sold / promo.limit) * 100)) : 0;
        var hot = promo.left <= Math.max(1, Math.round(promo.limit * 0.2));
        promoStrip = '<div class="product__promo product__promo--units">' +
          '<div class="product__promo-row">' +
            '<span class="product__promo-label">' + icon('flame') + 'Restam <strong>' + promo.left + '</strong> de ' + promo.limit + ' un.</span>' +
            (hot ? '<span class="product__promo-hot">Últimas!</span>' : '') +
          '</div>' +
          U.progress(Math.max(3, pctSold), { sm: true }) +
        '</div>';
      }
    }

    return '<article class="card card--hover product' + (isPet ? ' product--pet' : '') + (promo.running ? ' product--promo' : '') + '">' +
      '<div class="product__media' + mediaCls + themeCls + petCls + '">' +
        (isPet
          ? '<span class="product__pet-preview" aria-hidden="true">' + U.petMarkup(p.petId, { size: 144 }) + '</span>'
          : (p.image ? '<img src="' + esc(p.image) + '" alt="" width="440" height="236" loading="lazy">' : '') +
            (p.category === 'reetfps' ? '<img class="product__logo" src="assets/img/logo-reet.png" alt="" aria-hidden="true" loading="lazy">' : '') +
            '<span class="product__watermark" aria-hidden="true">' + icon(p.icon) + '</span>' +
            '<span class="product__glyph">' + icon(p.icon) + '</span>') +
        (p.badge ? '<span class="product__badge">' + U.badge(p.badge, p.badgeStyle || 'gold', null, p) + '</span>' : '') +
        (promo.running ? '<span class="product__promo-flag">' + icon('flame') + 'PROMOÇÃO' + (promo.discount ? ' <b>-' + promo.discount + '%</b>' : '') + '</span>' : '') +
        '<span class="product__cat">' + esc(p.catLabel) + '</span>' +
      '</div>' +
      '<div class="product__body">' +
        '<h3 class="product__name">' + esc(p.name) + '</h3>' +
        '<p class="product__desc">' + esc(p.desc) + '</p>' +
        gainsHtml +
        '<div class="product__price-row' + (promo.running ? ' product__price-row--promo' : '') + '">' +
          '<span class="product__price' + (promo.running ? ' product__price--promo' : '') + '">' + U.fmt(promo.price) + ' ' + curMark + '</span>' +
          oldPriceHtml +
        '</div>' +
        promoStrip +
        (boostOn
          ? '<button class="btn btn--gold btn--sm btn--block" type="button" disabled>' + icon('check') + boostLabel + '</button>'
          : owned && isPet
            ? '<button class="btn ' + (petEquipped ? 'btn--secondary' : 'btn--gold') + ' btn--sm btn--block" type="button" data-action="equip-pet" data-id="' + esc(p.id) + '">' + icon(petEquipped ? 'check' : 'paw') + (petEquipped ? 'Desequipar mascote' : 'Equipar mascote') + '</button>'
            : owned
              ? '<button class="btn btn--secondary btn--sm btn--block" type="button" disabled>' + icon('check') + 'Adquirido</button>'
              : '<button class="btn ' + (promo.running ? 'btn--gold' : buyCls) + ' btn--sm btn--block" type="button" data-action="buy-product" data-id="' + p.id + '">' + icon('cart') + (promo.running ? 'Comprar em promoção' : 'Comprar') + '</button>') +
      '</div>' +
    '</article>';
  }

  function viewLoja(S) {
    var logged = !!(S.session && S.session.nick);
    var petsOn = D.petsEnabled !== false;
    var cat = S.storeCategory || 'all';
    var storeCatsList = D.storeCategories.filter(function (c) { return petsOn || c.id !== 'mascotes'; });
    if (cat !== 'all' && !storeCatsList.some(function (c) { return c.id === cat; })) cat = 'all';
    var products = D.products.filter(function (p) { return p.active !== false && (petsOn || !p.petId) && (cat === 'all' || p.category === cat); });
    var promoCount = products.filter(function (p) { return U.productPromo(p, S).running; }).length;
    if (promoCount > 0) {
      // Itens em promoção aparecem primeiro para se destacar dos demais.
      products = products.slice().sort(function (a, b) {
        return (U.productPromo(b, S).running ? 1 : 0) - (U.productPromo(a, S).running ? 1 : 0);
      });
    }
    var goalPct = Math.min(100, (S.storeSales / D.storeGoal.target) * 100);
    var active = goldActive(S);
    var goldProd = D.products.filter(function (x) { return x.effect === 'fg-double' && x.active !== false; })[0];
    var ptsProd = D.products.filter(function (x) { return x.effect === 'points-double' && x.active !== false; })[0];
    var goldPrice = goldProd ? Number(goldProd.price) || 0 : 0;
    var ptsPrice = ptsProd ? Number(ptsProd.price) || 0 : 0;

    var head = U.pageHead(
      icon('bag') + 'Loja oficial',
      'Loja <em>FANATIC</em>',
      'Pacotes REETFPS, PB Cash, giros na roleta e itens em dobro' + (petsOn ? ' e mascotes 3D' : '') + '. Use seu saldo em FG.',
      (logged
        ? '<div class="balance-chips">' +
            '<span class="balance-chip">' + icon('wallet') + U.fmt(S.fg) + ' ' + U.fgMark() + '</span>' +
          '</div>'
        : U.badge('Entre para comprar', 'muted', 'lock'))
    );

    var banner =
      '<section class="store-banner anim-in" style="--i:1">' +
        '<div>' +
          '<span class="eyebrow eyebrow--gold">' + icon('sparkles') + 'Gold em Dobro</span>' +
          '<h2 class="store-banner__title">Dobre seus <span>ganhos em FG</span></h2>' +
          '<p class="store-banner__text">Ative o multiplicador por 24 horas e receba o dobro de FG nas vitórias, no bônus diário e nos prêmios da roleta.</p>' +
        '</div>' +
        (active
          ? '<span class="badge badge--gold badge--lg">' + icon('check') + 'Gold em Dobro ativo</span>'
          : '<button class="btn btn--gold btn--lg" type="button" data-action="activate-gold">' + icon('sparkles') + 'Ativar' + (goldPrice > 0 ? ' • ' + U.fmt(goldPrice) + ' FG' : ' agora') + '</button>') +
      '</section>';

    var chips = '<div class="chips" role="group" aria-label="Categorias da loja">' + storeCatsList.map(function (c) {
        return '<button class="chip' + (cat === c.id ? ' is-active' : '') + '" type="button" data-action="store-category" data-cat="' + c.id + '" aria-pressed="' + (cat === c.id) + '">' + icon(c.icon) + c.label + '</button>';
      }).join('') + '</div>';

    var pointsOn = pointsActive(S);
    var pointsBanner =
      '<section class="store-banner anim-in" style="--i:1">' +
        '<div>' +
          '<span class="eyebrow eyebrow--gold">' + icon('trending-up') + 'Pontos em Dobro</span>' +
          '<h2 class="store-banner__title">Dobre seus <span>pontos na temporada</span></h2>' +
          '<p class="store-banner__text">Ative o multiplicador por 24 horas e receba o dobro de pontos conquistados nas partidas.</p>' +
        '</div>' +
        (pointsOn
          ? '<span class="badge badge--gold badge--lg">' + icon('check') + 'Pontos em Dobro ativo</span>'
          : '<button class="btn btn--gold btn--lg" type="button" data-action="activate-points">' + icon('trending-up') + 'Ativar' + (ptsPrice > 0 ? ' • ' + U.fmt(ptsPrice) + ' FG' : ' agora') + '</button>') +
      '</section>';

    var grid = '<div class="product-grid">' + products.map(function (p) { return productCard(p, S); }).join('') + '</div>';

    var goal =
      '<article class="card anim-in" style="--i:4">' +
        '<div class="goal-banner">' +
          '<div class="goal-banner__top">' +
            '<h2 class="card__title">' + icon('target') + '<span>' + esc(D.storeGoal.label) + '</span></h2>' +
            '<span class="goal-banner__value">' + Math.round(goalPct) + '%</span>' +
          '</div>' +
          U.progress(goalPct, { lg: true, gold: true, label: 'Meta da loja' }) +
          '<div class="goal-card__foot" style="margin-top:0"><span>' + U.fmt(S.storeSales) + ' de ' + U.fmt(D.storeGoal.target) + ' itens vendidos</span><span>Cada compra conta para a meta da comunidade</span></div>' +
        '</div>' +
      '</article>';

    return head + banner + pointsBanner +
      '<div class="toolbar anim-in" style="--i:2">' + chips + '<span class="toolbar__count">' + (promoCount ? '<span class="badge badge--gold">' + icon('flame') + promoCount + ' em promoção</span>' : '') + '<span class="txt-sm muted">' + products.length + ' ite' + (products.length === 1 ? 'm' : 'ns') + '</span></span></div>' +
      '<div class="anim-in" style="--i:3">' + grid + '</div>' + goal;
  }

  /* ==========================================================================
     SORTEIOS
     ========================================================================== */
  function drawButton(draw, S) {
    var dl = drawDeadline(S, draw);
    var tickets = drawTickets(S, draw.id);
    if (dl <= Date.now()) return '<button class="btn btn--secondary btn--block" type="button" disabled>' + icon('lock') + 'Sorteio encerrado</button>';
    if (draw.ticketFg === 0) {
      if (tickets >= draw.freeTickets) return '<button class="btn btn--secondary btn--block" type="button" disabled>' + icon('check') + 'Bilhete garantido</button>';
      return '<button class="btn btn--primary btn--block" type="button" data-action="join-draw" data-id="' + draw.id + '">' + icon('ticket') + 'Participar grátis</button>';
    }
    return '<button class="btn btn--primary btn--block" type="button" data-action="join-draw" data-id="' + draw.id + '">' + icon('ticket') + (tickets > 0 ? 'Comprar mais um bilhete' : 'Comprar bilhete') + ' • ' + U.fmt(draw.ticketFg) + ' FG</button>';
  }

  function viewSorteios(S) {
    var logged = !!(S.session && S.session.nick);
    // Fonte única: apenas sorteios com prazo em aberto (mesma lista do card
    // "Eventos da Arena" na barra lateral).
    var openDraws = D.draws.filter(function (d) { return drawDeadline(S, d) > Date.now(); });
    var featured = openDraws.filter(function (d) { return d.featured; })[0] || openDraws[0] || null;
    var others = featured ? openDraws.filter(function (d) { return d.id !== featured.id; }) : [];
    var activeCount = openDraws.length;

    var head = U.pageHead(
      icon('ticket') + 'Sorteios & premiações',
      'Sorteios <em>da Arena</em>',
      'Use seus FG para comprar bilhetes, participe de sorteios gratuitos e concorra a prêmios especiais.',
      U.badge(activeCount + ' sorteio' + (activeCount === 1 ? '' : 's') + ' ativo' + (activeCount === 1 ? '' : 's'), 'gold', 'ticket')
    );

    var fTickets = featured ? drawTickets(S, featured.id) : 0;
    var fDl = featured ? drawDeadline(S, featured) : 0;
    var featuredHtml = featured
      ? '<section class="draw-featured anim-in" style="--i:1">' +
          '<img class="draw-featured__bg" src="' + (featured.art || 'assets/img/art-01.jpg') + '" alt="" width="900" height="506" loading="lazy">' +
          '<div class="draw-featured__meta">' +
            U.badge(featured.badge || 'Destaque', featured.badgeStyle || 'gold', featured.badge ? null : 'crown', featured) +
            '<span class="badge badge--online"><span class="dot dot--online"></span>Ativo</span>' +
          '</div>' +
          '<h2 class="draw-featured__title">' + titleWithHighlight(featured.title, 2) + '</h2>' +
          '<p class="draw-featured__text">' + esc(featured.desc) + '</p>' +
          '<div class="draw-featured__row">' +
            '<div>' +
              '<span class="season-card__timer-label" style="margin-bottom:6px">' + icon('clock') + 'Encerra em</span>' +
              U.countdown(fDl, { label: 'Fim do sorteio principal' }) +
            '</div>' +
            '<div class="stack--sm" style="display:flex;flex-direction:column;gap:8px">' +
              (featured.ticketFg === 0
                ? (fTickets >= featured.freeTickets
                    ? '<button class="btn btn--secondary btn--lg" type="button" disabled>' + icon('check') + 'Bilhete garantido</button>'
                    : '<button class="btn btn--primary btn--lg" type="button" data-action="join-draw" data-id="' + featured.id + '">' + icon('ticket') + 'Participar grátis</button>')
                : '<button class="btn btn--primary btn--lg" type="button" data-action="join-draw" data-id="' + featured.id + '">' + icon('ticket') + (fTickets > 0 ? 'Comprar mais um bilhete' : 'Comprar bilhete') + ' • ' + U.fmt(featured.ticketFg) + ' FG</button>') +
              '<span class="txt-sm" style="color:#C9C9C9">' + icon('users') + ' ' + U.fmt(featured.participants + fTickets) + ' participantes' + (logged ? ' • <strong class="gold">Seus bilhetes: ' + fTickets + '</strong>' : '') + '</span>' +
              (logged && fTickets
                ? '<span class="ticket-nums">' +
                    ((S.ticketNumbers || {})[featured.id] || []).slice(0, 8).map(function (n) { return '<span class="ticket-num">#' + n + '</span>'; }).join('') +
                    (((S.ticketNumbers || {})[featured.id] || []).length > 8
                      ? '<span class="ticket-num">+' + (((S.ticketNumbers || {})[featured.id] || []).length - 8) + '</span>'
                      : '') +
                  '</span>'
                : '') +
            '</div>' +
          '</div>' +
        '</section>'
      : '<div class="empty anim-in" style="--i:1">' + icon('ticket') + '<strong>Nenhum sorteio aberto agora</strong><span>Quando um sorteio for aberto, ele aparece aqui e no card "Eventos da Arena".</span></div>';

    var cards = others.length ? '<div class="draw-grid anim-in" style="--i:2">' + others.map(function (d) {
      var dl = drawDeadline(S, d);
      var tickets = drawTickets(S, d);
      var mediaCls = d.tone === 'gold' ? ' draw-card__media--gold' : '';
      return '<article class="card draw-card">' +
        '<div class="draw-card__media' + mediaCls + '">' +
          (d.art ? '<img src="' + esc(d.art) + '" alt="" width="600" height="260" loading="lazy">' : '') +
          (d.badge ? '<span class="draw-card__badge">' + U.badge(d.badge, d.badgeStyle || 'gold', null, d) + '</span>' : '') +
          '<span class="draw-card__glyph' + (d.tone === 'gold' ? ' draw-card__glyph--gold' : '') + '">' + icon(d.icon) + '</span>' +
        '</div>' +
        '<div class="draw-card__body">' +
          '<h3 class="draw-card__title">' + esc(d.title) + '</h3>' +
          '<div class="draw-card__prize">' + esc(d.prizeLabel) + '</div>' +
          '<p class="txt-sm muted">' + esc(d.desc) + '</p>' +
          '<div class="draw-card__meta">' +
            '<span>' + icon('users') + U.fmt(d.participants + tickets) + ' participantes</span>' +
            (logged ? '<span>' + icon('ticket') + 'Seus bilhetes: ' + tickets + '</span>' : '') +
          '</div>' +
          '<div class="draw-card__timer"><span>' + icon('clock') + (dl > Date.now() ? 'Encerra em' : 'Encerrado') + '</span>' + (dl > Date.now() ? U.countdown(dl, { sm: true, label: 'Fim do sorteio' }) : '') + '</div>' +
          drawButton(d, S) +
        '</div>' +
      '</article>';
    }).join('') + '</div>' : '';

    /* Meus bilhetes comprados (só sorteios que continuam abertos) */
    var myTickets = logged
      ? Object.keys(S.tickets || {}).filter(function (k) {
          var dd = D.draws.filter(function (x) { return x.id === k; })[0];
          return dd && S.tickets[k] > 0 && drawDeadline(S, dd) > Date.now();
        }).map(function (k) {
          var dd = D.draws.filter(function (x) { return x.id === k; })[0];
          return { id: k, draw: dd, qty: S.tickets[k], price: dd ? Number(dd.ticketFg) || 0 : 0 };
        })
      : [];
    var ticketsQty = myTickets.reduce(function (a, t) { return a + t.qty; }, 0);
    var ticketsTotal = myTickets.reduce(function (a, t) { return a + t.qty * t.price; }, 0);
    var myTicketsCard = logged
      ? '<article class="card anim-in" style="--i:3">' +
          cardHead('Meus bilhetes', 'ticket', { right: U.badge(ticketsQty + ' bilhete' + (ticketsQty === 1 ? '' : 's') + ' • ' + U.fmt(ticketsTotal) + ' FG', 'gold') }) +
          (myTickets.length
            ? '<div class="table-wrap"><table class="table">' +
                '<thead><tr><th>Sorteio</th><th>Números</th><th class="t-right">Bilhetes</th><th class="t-right hide-sm">Preço</th><th class="t-right">Total</th><th class="t-right">Situação</th></tr></thead>' +
                '<tbody>' + myTickets.map(function (t) {
                  var nums = (S.ticketNumbers || {})[t.id] || [];
                  var res = (S.drawResults || {})[t.id];
                  var situacao = res
                    ? (res.winner === D.user.nick ? U.badge('Você ganhou!', 'gold', 'trophy') : U.badge('Encerrado', 'muted', 'check'))
                    : (t.draw && drawDeadline(S, t.draw) > Date.now() ? U.badge('Em aberto', 'online', 'clock') : U.badge('Encerrado', 'muted', 'check'));
                  return '<tr>' +
                    '<td>' + (t.draw ? esc(t.draw.title) : '<span class="muted">Sorteio removido</span>') + '</td>' +
                    '<td>' + (nums.length
                      ? nums.slice(0, 6).map(function (n) { return '<span class="ticket-num">#' + n + '</span>'; }).join('') +
                        (nums.length > 6 ? '<span class="ticket-num" title="' + esc(nums.join(', ')) + '">+' + (nums.length - 6) + '</span>' : '')
                      : '<span class="muted">—</span>') + '</td>' +
                    '<td class="t-right"><strong class="gold-value">' + t.qty + '</strong></td>' +
                    '<td class="t-right hide-sm">' + U.fmt(t.price) + ' FG</td>' +
                    '<td class="t-right">' + U.fmt(t.qty * t.price) + ' FG</td>' +
                    '<td class="t-right">' + situacao + '</td>' +
                  '</tr>';
                }).join('') + '</tbody>' +
              '</table></div>'
            : '<div class="empty">' + icon('ticket') + '<strong>Nenhum bilhete ainda</strong><span>Compre um bilhete em qualquer sorteio aberto e ele aparece aqui.</span></div>') +
        '</article>'
      : '';

    var drawResultsList = Object.keys(S.drawResults || {}).map(function (id) {
      var res = S.drawResults[id];
      var dd = D.draws.filter(function (x) { return x.id === id; })[0];
      return {
        name: res.winner, initials: String(res.winner).slice(0, 2).toUpperCase(), tone: 'gold',
        draw: dd ? dd.title : 'Sorteio', prize: res.prize || (dd ? dd.prizeLabel : ''), date: 'Sorteado agora'
      };
    });
    var winners =
      '<article class="card anim-in" style="--i:3">' +
        cardHead('Ganhadores recentes', 'trophy', { right: U.badge('Últimos resultados', 'muted') }) +
        '<div class="list">' + drawResultsList.concat(D.drawWinners).map(function (w) {
          return '<div class="list-row">' +
            U.avatar(w.initials, w.tone, { size: 34, ring: 'gold', photo: memberPhoto(w.name) }) +
            '<div class="list-row__body"><div class="list-row__title">' + esc(w.name) + '</div><div class="list-row__sub">' + esc(w.draw) + ' • ' + esc(w.date) + '</div></div>' +
            '<div class="list-row__end"><span class="gold-value" style="font-size:13.5px">' + esc(w.prize) + '</span></div>' +
          '</div>';
        }).join('') + '</div>' +
      '</article>';

    var steps =
      '<article class="card anim-in" style="--i:4">' +
        cardHead('Como funcionam os sorteios', 'info') +
        '<div class="stack--sm" style="display:flex;flex-direction:column;gap:10px">' +
          '<div class="step"><div class="step__num">' + icon('ticket') + '01</div><div class="step__title">Adquira seus bilhetes</div><div class="step__text">Sorteios gratuitos liberam 1 bilhete por membro. Nos demais, cada bilhete custa FG e pode ser comprado quantas vezes quiser.</div></div>' +
          '<div class="step"><div class="step__num">' + icon('clock') + '02</div><div class="step__title">Aguarde o encerramento</div><div class="step__text">O contador mostra o tempo restante de cada sorteio. Os bilhetes ficam registrados na sua conta automaticamente.</div></div>' +
          '<div class="step"><div class="step__num">' + icon('trophy') + '03</div><div class="step__title">Ganhadores anunciados</div><div class="step__text">O sorteio é realizado ao vivo na arena e o prêmio é creditado na conta do ganhador em até 24 horas.</div></div>' +
        '</div>' +
      '</article>';

    return head + featuredHtml + cards + myTicketsCard + '<div class="grid grid--2">' + winners + steps + '</div>';
  }

  /* ==========================================================================
     BINGO
     ========================================================================== */
  function bingoLetter(n) {
    n = Number(n) || 0;
    return n <= 15 ? 'B' : n <= 30 ? 'I' : n <= 45 ? 'N' : n <= 60 ? 'G' : 'O';
  }

  function bingoStatusBadge(st) {
    if (st === 'running') return U.badge('Sorteio em andamento', 'online', 'wheel');
    if (st === 'paused') return U.badge('Aguardando o Master', 'gold', 'lock');
    if (st === 'finished') return U.badge('Finalizado', 'gold', 'trophy');
    if (st === 'open') return U.badge('Inscrições abertas', 'online', 'ticket');
    return U.badge('Aguardando edição', 'muted', 'clock');
  }

  /* Cartela 5x5 (B/I/N/G/O). Casa central = logo FANATIC. */
  function bingoCardHtml(cells, marked, opts) {
    opts = opts || {};
    marked = marked || [];
    var heads = ['B', 'I', 'N', 'G', 'O'];
    var html = '<div class="bingo-card" role="table" aria-label="Cartela de bingo">';
    html += heads.map(function (h) { return '<span class="bingo-card__head">' + h + '</span>'; }).join('');
    cells.forEach(function (n) {
      if (n === 0) {
        html += '<span class="bingo-card__cell is-free is-marked" aria-label="Casa livre FANATIC"><img class="bingo-card__logo" src="assets/img/logo-fanatic.png" alt="FANATIC"></span>';
        return;
      }
      var on = marked.indexOf(n) !== -1;
      if (opts.interactive) {
        html += '<button class="bingo-card__cell' + (on ? ' is-marked' : '') + '" type="button" data-action="bingo-mark" data-n="' + n + '" data-bingo-cell="' + n + '" aria-pressed="' + on + '">' + n + '</button>';
      } else {
        html += '<span class="bingo-card__cell' + (on ? ' is-marked' : '') + '">' + n + '</span>';
      }
    });
    return html + '</div>';
  }

  function bingoPrizeLabel(ed) {
    ed = ed || {};
    if (ed.prizeType === 'spins') return U.fmt(ed.prizeQty) + ' giro' + (Number(ed.prizeQty) === 1 ? '' : 's') + ' na Roleta';
    if (ed.prizeType === 'reet') return 'REETFPS 1 dia' + (Number(ed.prizeQty) > 1 ? ' ×' + ed.prizeQty : '');
    if (ed.prizeType === 'other') return ed.prizeLabel || 'Prêmio especial';
    return U.fmt(ed.prizeQty) + ' FG';
  }

  function bingoCheckDataView(pc) {
    if (!pc) return null;
    var numbers = pc.card.filter(function (n) { return n !== 0; });
    var correct = pc.marked.filter(function (n) { return pc.drawn.indexOf(n) !== -1; });
    var wrong = pc.marked.filter(function (n) { return pc.drawn.indexOf(n) === -1; });
    var missing = numbers.filter(function (n) { return pc.marked.indexOf(n) === -1; });
    var notDrawn = numbers.filter(function (n) { return pc.drawn.indexOf(n) === -1; });
    return { correct: correct, wrong: wrong, missing: missing, notDrawn: notDrawn, valid: !missing.length && !wrong.length && !notDrawn.length };
  }

  function viewBingo(S) {
    var b = S.bingo || {};
    var ed = b.edition || {};
    var st = b.status || 'idle';
    var drawn = b.drawn || [];
    var myNick = D.user.nick;
    var logged = !!(S.session && S.session.nick);
    var card = logged ? ((b.cards || {})[myNick] || null) : null;
    var allowed = Array.isArray(b.allowed) ? b.allowed : D.members.filter(function (m) { return m.status === 'Aprovada'; }).map(function (m) { return m.nick; });
    var canPlay = allowed.indexOf(myNick) !== -1;
    var last = drawn.length ? drawn[drawn.length - 1] : null;
    var last6 = drawn.slice(-6).reverse();
    var marked = card ? card.marked : [];
    var checksLeft = Math.max(0, 2 - ((b.checksUsed || {})[myNick] || 0));
    var displayBall = b.animating && b.animBall != null ? b.animBall : last;
    var prog = Math.round((drawn.length / 75) * 100);
    var cardsCount = Object.keys(b.cards || {}).length;

    var head = U.pageHead(
      icon('bingo') + 'Jogos & prêmios',
      'Bingo <em>FANATIC</em>',
      'Escolha sua cartela, marque os números sorteados manualmente e complete os 24 números para gritar BINGO.',
      U.badge('Edição: ' + (b.edition ? b.edition.name : 'Bingo FANATIC'), 'gold', 'bingo')
    );

    var banner =
      '<section class="card bingo-banner anim-in" style="--i:1">' +
        '<div class="bingo-banner__main">' +
          '<span class="eyebrow eyebrow--gold">' + icon('bingo') + 'Edição ' + esc(b.edition ? b.edition.name : 'Bingo FANATIC') + '</span>' +
          '<h2 class="bingo-banner__title">Bingo FANATIC</h2>' +
          '<div class="row" style="gap:6px;flex-wrap:wrap">' + bingoStatusBadge(st) +
            U.badge(cardsCount + ' cartela' + (cardsCount === 1 ? '' : 's'), 'muted', 'users') +
            U.badge(b.mode === 'manual' ? 'Sorteio manual' : 'Automático ' + (b.ballEvery || 5) + 's', 'muted', 'clock') +
            (b.winner ? U.badge('Ganhador: ' + b.winner, 'gold', 'trophy') : '') +
          '</div>' +
        '</div>' +
        '<div class="bingo-banner__prize"><span>' + icon('gift') + ' Prêmio da edição</span><strong>' + esc(bingoPrizeLabel(ed)) + '</strong></div>' +
        '<div class="bingo-banner__actions">' +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="toggle-bingo-sound">' + icon(S.bingoSound ? 'check' : 'x') + (S.bingoSound ? 'Som ativado' : 'Som desativado') + '</button>' +
            (!logged
              ? '<button class="btn btn--gold" type="button" data-action="login-required" data-feature="jogar bingo">' + icon('user') + 'Entrar para jogar</button>'
              : card
                ? U.badge('Cartela recebida', 'online', 'check')
                : st === 'open'
                  ? (canPlay
                      ? '<button class="btn btn--gold" type="button" data-action="open-bingo-card">' + icon('bingo') + 'Escolher minha cartela</button>'
                      : '<button class="btn btn--secondary" type="button" disabled>' + icon('lock') + 'Participação não liberada</button>')
                  : '<button class="btn btn--secondary" type="button" disabled>' + icon('lock') + 'Inscrições encerradas</button>') +
          '</div>' +
        '</div>' +
      '</section>';

    var pendingNotice = b.pendingCheck
      ? '<div class="notice notice--gold anim-in" style="--i:2">' + icon('scan') + '<span><strong>Cartela em conferência:</strong> ' + esc(b.pendingCheck.nick) + ' pediu BINGO. A conferência é automática...</span></div>'
      : '';

    var globe =
      '<article class="card bingo-globe-card anim-in" style="--i:2">' +
        cardHead('Globo de sorteio', 'wheel') +
        '<div class="bingo-globe' + (b.animating ? ' is-animating' : (st === 'running' ? ' is-spinning' : '')) + '">' +
          '<div class="bingo-globe__cage" aria-hidden="true">' +
            [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(function (i) {
              return '<span class="bingo-globe__dot" style="--i:' + i + '"></span>';
            }).join('') +
          '</div>' +
          '<span class="bingo-ball bingo-ball--lg' + (displayBall ? ' bingo-ball--' + bingoLetter(displayBall) : '') + (b.animating ? ' is-revealing' : '') + '">' +
            (displayBall ? '<small>' + bingoLetter(displayBall) + '</small><b>' + displayBall + '</b>' : icon('bingo')) +
          '</span>' +
        '</div>' +
        '<div class="bingo-globe__last"><span>Última bola</span><strong>' + (last ? bingoLetter(last) + '–' + last : '—') + '</strong></div>' +
        '<div class="bingo-globe__history">' +
          (last6.length ? last6.map(function (n) { return '<span class="bingo-chip' + (n === last ? ' is-last' : '') + '">' + bingoLetter(n) + '-' + n + '</span>'; }).join('') : '<span class="txt-xs muted">Nenhuma bola sorteada</span>') +
        '</div>' +
      '</article>';

    var balls =
      '<article class="card anim-in" style="--i:3">' +
        cardHead('Painel das bolas', 'target', { right: U.badge(drawn.length + ' de 75', 'muted') }) +
        U.progress(prog, { gold: true, label: 'Bolas sorteadas' }) +
        '<div class="row" style="justify-content:space-between;margin:8px 0 12px;font-size:11px;color:var(--c-gray)"><span>' + drawn.length + ' sorteadas</span><span>' + (75 - drawn.length) + ' faltando</span></div>' +
        '<div class="bingo-balls">' +
          ['B', 'I', 'N', 'G', 'O'].map(function (L, col) {
            return '<div class="bingo-balls__row">' +
              '<span class="bingo-balls__letter">' + L + '</span>' +
              [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(function (k) {
                var n = col * 15 + k;
                return '<span class="bingo-balls__n' + (drawn.indexOf(n) !== -1 ? ' is-drawn' : '') + (n === last ? ' is-last' : '') + '">' + (n < 10 ? '0' + n : n) + '</span>';
              }).join('') +
            '</div>';
          }).join('') +
        '</div>' +
        '<div class="bingo-legend"><span class="bingo-legend__dot"></span>Bola sorteada <span class="bingo-legend__dot bingo-legend__dot--last"></span>Última bola</div>' +
      '</article>';

    var cardPanel =
      '<article class="card anim-in" style="--i:4">' +
        cardHead('Minha cartela', 'bingo', { right: card ? '<span class="txt-sm muted" data-bingo-mark-count>' + marked.length + '/24 marcadas</span>' : U.badge('Sem cartela', 'muted') }) +
        (card
          ? bingoCardHtml(card.cells, marked, { interactive: true }) +
            '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Marque <strong>manualmente</strong> os números sorteados. As marcações são salvas na hora.</span></div>' +
            '<button class="btn btn--gold btn--block" type="button" style="margin-top:8px" data-action="request-bingo"' + (st !== 'running' || b.pendingCheck || checksLeft <= 0 ? ' disabled' : '') + '>' +
              icon('star') + 'BINGO! (' + checksLeft + ' pedido' + (checksLeft === 1 ? '' : 's') + ' restante' + (checksLeft === 1 ? '' : 's') + ')' +
            '</button>'
          : logged
            ? '<div class="empty">' + icon('bingo') + '<strong>Você ainda não tem cartela</strong><span>Escolha uma das 4 cartelas disponíveis quando a edição estiver aberta.</span></div>'
            : '<div class="empty">' + icon('lock') + '<strong>Entre para jogar</strong><span>A cartela, as marcações e o prêmio ficam na sua conta.</span><button class="btn btn--primary btn--sm" style="margin-top:8px" type="button" data-action="login-required" data-feature="jogar bingo">' + icon('user') + 'Entrar ou criar conta</button></div>') +
      '</article>';

    var lastCheck = b.lastCheck;
    var checkNote = lastCheck
      ? '<div class="notice' + (lastCheck.result === 'paid' ? ' notice--gold' : '') + ' anim-in" style="--i:5">' + icon(lastCheck.result === 'paid' ? 'trophy' : (lastCheck.result === 'invalid' ? 'x-circle' : 'check-circle')) +
          '<span><strong>Última conferência' + (lastCheck.result === 'paid' ? ' (premiada)' : lastCheck.result === 'invalid' ? ' (inválida)' : '') + ':</strong> ' +
          esc(lastCheck.nick) + ' • ' + esc(U.timeAgo(lastCheck.at)) + ' • ' +
          (lastCheck.result === 'paid' ? 'cartela válida, prêmio entregue.' : lastCheck.result === 'invalid' ? 'cartela incompleta ou com marcações indevidas; o sorteio continuou.' : 'em análise.') +
          '</span></div>'
      : '';

    var history = (b.history || []).length
      ? '<article class="card anim-in" style="--i:6">' +
          cardHead('Rodadas anteriores', 'history', { right: U.badge(b.history.length + ' rodadas', 'muted') }) +
          '<div class="list">' + b.history.slice(0, 6).map(function (h) {
            return '<div class="list-row">' +
              '<span class="history-row__icon">' + icon('trophy') + '</span>' +
              '<div class="list-row__body"><div class="list-row__title">Rodada ' + esc(h.round) + ' • ' + esc(h.winner || 'Sem ganhador') + '</div><div class="list-row__sub">' + esc(h.edition || 'Bingo') + ' • ' + esc(U.timeAgo(h.at)) + ' • ' + esc(h.balls) + ' bolas</div></div>' +
              '<div class="list-row__end"><span class="gold-value" style="font-size:13.5px">' + esc(h.prize) + '</span></div>' +
            '</div>';
          }).join('') + '</div>' +
        '</article>'
      : '';

    return head + banner + pendingNotice + checkNote + '<div class="bingo-layout">' + globe + balls + cardPanel + '</div>' + history;
  }


  /* ==========================================================================
     ÁREA DO MEMBRO
     ========================================================================== */
  /* ==========================================================================
     OBJETIVO DE PATENTE PB — cronograma de XP (painel do membro)
     O membro coloca XP atual, XP da meta e o prazo (ou XP por dia); o site
     calcula o cronograma e acompanha os registros diários de XP.
     ========================================================================== */
  function pbVDateKey(ts) {
    var d = new Date(Number(ts) || Date.now());
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function pbVParseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  function pbVFmtDate(key) {
    var p = String(key || '').split('-');
    if (p.length !== 3) return String(key || '');
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function pbVDayLabel(key, todayKey) {
    if (key === todayKey) return 'Hoje';
    var tk = pbVParseKey(todayKey), dk = pbVParseKey(key);
    if (tk && dk && Math.round((tk.getTime() - dk.getTime()) / 86400000) === 1) return 'Ontem';
    var p = String(key || '').split('-');
    return p.length === 3 ? p[2] + '/' + p[1] : String(key || '');
  }
  function pbStarsOf(plan) {
    var f = plan && Number(plan.fromStars);
    var t = plan && Number(plan.toStars);
    if (!(f >= 1 && f <= 5)) {
      var txtF = String(plan && plan.fromLabel || '');
      var mF = /(\d+)\s*(estrela|★)/i.exec(txtF);
      f = mF ? Number(mF[1]) : ((txtF.match(/★/g) || []).length || 1);
    }
    if (!(t >= 1 && t <= 5)) {
      var txtT = String(plan && plan.toLabel || '');
      var mT = /(\d+)\s*(estrela|★)/i.exec(txtT);
      t = mT ? Number(mT[1]) : ((txtT.match(/★/g) || []).length || 4);
    }
    return { from: Math.max(1, Math.min(5, f || 1)), to: Math.max(1, Math.min(5, t || 4)) };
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
  function pbGoalCurrentPatent(S, plan) {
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
  function pbGoalTargetPatent(plan, fromPat) {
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
  function pbRankBadge(stars, extraCls, label, key) {
    var n = Math.max(1, Math.min(5, parseInt(stars, 10) || 1));
    var pat = pbPatentForGoalRank(n, label, key);
    if (!pat && key && String(key).indexOf('ladder:') === 0 && label) {
      pat = { key: key, name: label, img: '', stars: 0, synthetic: true };
    }
    if (pat && !pat.img) return '';
    if (pat) {
      return '<img class="pb-rank pb-rank--img' + (extraCls ? ' ' + extraCls : '') + '" src="' + esc(pat.img) + '" alt="' + esc(pat.name) + '" title="' + esc(pat.name) + '" width="86" height="86" loading="lazy" decoding="async">';
    }
    var svg = '<svg class="pb-rank__star" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><defs><linearGradient id="pbStarGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8c9"/><stop offset=".46" stop-color="#f4d061"/><stop offset="1" stop-color="#a97612"/></linearGradient></defs><path d="M12 2.05l2.98 6.1 6.7.94-4.9 4.66 1.19 6.64L12 17.24l-5.97 3.15 1.19-6.64L2.32 9.09l6.7-.94L12 2.05z" fill="url(#pbStarGrad)" stroke="#76540c" stroke-width=".55" stroke-linejoin="round"/></svg>';
    var starsHtml = '';
    for (var i = 0; i < n; i++) starsHtml += svg;
    return '<span class="pb-rank pb-rank--' + n + (extraCls ? ' ' + extraCls : '') + '" role="img" aria-label="' + n + ' estrela' + (n > 1 ? 's' : '') + '"><span class="pb-rank__stars">' + starsHtml + '</span></span>';
  }
  function pbStarPick(name, value) {
    var val = Math.max(1, Math.min(5, parseInt(value, 10) || 1));
    var btns = '';
    for (var i = 1; i <= 5; i++) {
      btns += '<button type="button" class="pb-star-pick__btn' + (i <= val ? ' is-on' : '') + '" data-action="pb-star-set" data-star="' + i + '" aria-label="' + i + ' estrela' + (i > 1 ? 's' : '') + '" title="' + i + ' estrela' + (i > 1 ? 's' : '') + '">★</button>';
    }
    return '<div class="pb-star-pick" data-pb-stars="' + esc(name) + '" role="group" aria-label="Escolher estrelas">' +
      '<input type="hidden" name="' + esc(name) + '" value="' + val + '">' + btns + '</div>';
  }
  var PB_STAR_RANKS = { 1: 'General de Brigada', 2: 'General de Divisão', 3: 'General de Exército', 4: 'Marechal', 5: 'Herói de Guerra' };
  function pbRankName(label, stars) {
    var s = String(label || '').trim();
    if (s) return s;
    var n = Math.max(1, Math.min(5, parseInt(stars, 10) || 1));
    return PB_STAR_RANKS[n] || (n + ' estrela' + (n > 1 ? 's' : ''));
  }
  function pbOfficialXpV(S, nick) {
    try {
      var canon = D.canonicalNick ? D.canonicalNick(nick) : nick;
      var nk = String(nick || '').trim().toLowerCase();
      var A = (S && S.adminData && S.adminData.members) || {};
      var key = Object.keys(A).filter(function (k) {
        var mm = A[k];
        var mn = mm && mm.nick ? mm.nick : k;
        var c = D.canonicalNick ? D.canonicalNick(mn) : mn;
        return mn === nick || c === canon || String(mn).toLowerCase() === nk;
      })[0];
      if (key && A[key] && Number(A[key].pbXp) > 0) return Math.round(Number(A[key].pbXp));
      var m = (D.members || []).filter(function (x) {
        if (!x || !x.nick) return false;
        var c = D.canonicalNick ? D.canonicalNick(x.nick) : x.nick;
        return x.nick === nick || c === canon || String(x.nick).toLowerCase() === nk;
      })[0];
      if (m && Number(m.pbXp) > 0) return Math.round(Number(m.pbXp));
    } catch (ePbXpV) { /* segue sem XP oficial */ }
    return 0;
  }

  function pbGoalCard(S) {
    var selfNickGoal = (S.session && S.session.nick) || (D.user && D.user.nick) || '';
    var customPlan = (S.pbGoal && typeof S.pbGoal === 'object' && !S.pbGoal.cleared && S.pbGoal.manual === true && Number(S.pbGoal.targetXp) > 0) ? S.pbGoal : null;
    var autoPlanGoal = !customPlan && U.pbAutoGoal ? U.pbAutoGoal(S, selfNickGoal) : null;
    var plan = customPlan || autoPlanGoal || ((S.pbGoal && typeof S.pbGoal === 'object' && !S.pbGoal.cleared && Number(S.pbGoal.targetXp) > 0) ? S.pbGoal : null);
    var todayKey = pbVDateKey(Date.now());
    var meNick = (D.user && D.user.nick) || (S.session && S.session.nick) || 'Membro';
    var modeField = function (fieldMode, label, inputId, name, placeholder, value, hidden) {
      return '<div class="field" data-pb-field="' + fieldMode + '"' + (hidden ? ' style="display:none"' : '') + '>' +
        '<label class="field__label" for="' + inputId + '">' + esc(label) + '</label>' +
        '<input class="input" id="' + inputId + '" name="' + name + '" type="text" inputmode="numeric" data-xp-format maxlength="17" autocomplete="off" placeholder="' + esc(placeholder) + '" value="' + esc(value) + '"></div>';
    };
    var formHtml = function (p) {
      var isEdit = !!p;
      var patents = D.pbPatents || [];
      var curPat = pbGoalCurrentPatent(S, p);
      var toPat = pbGoalTargetPatent(p, curPat);
      var curKey = curPat ? String(curPat.key || '') : '';
      var toKey = toPat ? String(toPat.key || '') : '';
      var entries = p && Array.isArray(p.entries) ? p.entries : [];
      var sumEntries = entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
      var currentXp = p ? (p.auto
        ? (pbOfficialXpV(S, selfNickGoal) || Math.max(0, Number(p.baseXp) || 0))
        : (Math.max(0, Number(p.baseXp) || 0) + sumEntries)) : 0;
      var mode = p && p.mode === 'perDay' && Number(p.perDayGoal) > 0 ? 'perDay' : 'days';
      if (p && mode === 'days' && !(Number(p.daysGoal) > 0) && Number(p.perDayGoal) > 0) mode = 'perDay';
      var daysVal = p && Number(p.daysGoal) > 0 ? String(p.daysGoal) : '';
      var perVal = p && Number(p.perDayGoal) > 0 ? U.fmt(p.perDayGoal) : '';
      return '<form class="pb-goal-form" data-admin-form="pbgoal" novalidate>' +
        '<div class="pb-goal__setup">' +
          '<div class="pb-goal__setup-ranks">' +
            '<div class="pb-goal__setup-field">' +
              '<span class="field__label">Patente atual</span>' +
              '<div class="pb-goal__pickrow pb-goal__patentpick">' +
                ((curPat && curPat.img) ? '<img class="pb-goal__patentimg" data-pb-patent-img="from" src="' + esc(curPat.img) + '" alt="" width="42" height="42" loading="lazy" decoding="async">' : '') +
                '<select class="select" id="pbFromKey" name="fromKey" data-pb-patent-select="from" aria-label="Patente atual"' + (patents.length ? '' : ' disabled') + '>' + pbPatentOptionsHtml(patents, curKey) + '</select>' +
              '</div>' +
              '<span class="pb-goal__fieldhint">Sincronizada com Minha Patente PB</span>' +
            '</div>' +
            '<div class="pb-goal__setup-field">' +
              '<span class="field__label">Patente meta</span>' +
              '<div class="pb-goal__pickrow pb-goal__patentpick">' +
                ((toPat && toPat.img) ? '<img class="pb-goal__patentimg" data-pb-patent-img="to" src="' + esc(toPat.img) + '" alt="" width="42" height="42" loading="lazy" decoding="async">' : '') +
                '<select class="select" id="pbToKey" name="toKey" data-pb-patent-select="to" aria-label="Patente meta"' + (patents.length ? '' : ' disabled') + '>' + pbPatentOptionsHtml(patents, toKey, toPat ? toPat.name : '') + '</select>' +
              '</div>' +
              '<span class="pb-goal__fieldhint">Escolha livremente a patente que quer alcançar</span>' +
            '</div>' +
          '</div>' +
          '<div class="pb-goal__setup-xp">' +
            '<div class="form-grid">' +
              fld('XP atual', '<input class="input" id="pbBaseXp" name="baseXp" type="text" inputmode="numeric" data-xp-format maxlength="17" placeholder="Ex.: 11.894.274" value="' + esc(isEdit ? U.fmt(currentXp) : '') + '" autocomplete="off" required>', { id: 'pbBaseXp' }) +
              fld('XP da meta', '<input class="input" id="pbTargetXp" name="targetXp" type="text" inputmode="numeric" data-xp-format maxlength="17" placeholder="Ex.: 52.212.918" value="' + esc(p && Number(p.targetXp) > 0 ? U.fmt(p.targetXp) : '') + '" autocomplete="off" required>', { id: 'pbTargetXp' }) +
              fld('Calcular com base em', '<select class="select" id="pbPlanMode" name="planMode" data-pb-mode>' +
                '<option value="days"' + (mode === 'days' ? ' selected' : '') + '>Prazo em dias</option>' +
                '<option value="perDay"' + (mode === 'perDay' ? ' selected' : '') + '>XP por dia</option>' +
              '</select>', { id: 'pbPlanMode' }) +
              modeField('days', 'Prazo (dias)', 'pbDaysGoal', 'daysGoal', 'Ex.: 30', daysVal, mode !== 'days') +
              modeField('perDay', 'XP por dia', 'pbPerDayGoal', 'perDayGoal', 'Ex.: 500.000', perVal, mode !== 'perDay') +
            '</div>' +
            '<div class="pb-goal-form__actions">' +
              '<button class="btn btn--gold" type="submit">' + icon('target') + (isEdit ? 'Salvar meta' : 'Calcular cronograma') + '</button>' +
              '<span class="pb-goal__hint">Os pontos de milhar aparecem sozinhos ao digitar. Preencha o prazo <strong>ou</strong> o XP por dia (valor inicial de referência: depois o site usa a sua média diária registrada).</span>' +
            '</div>' +
            (sumEntries > 0 ? '<p class="pb-goal__hint">Você já registrou <strong>' + U.fmt(sumEntries) + ' XP</strong> em ' + entries.length + ' dia(s); ao editar, o XP atual mantém esses registros.</p>' : '') +
          '</div>' +
        '</div>' +
      '</form>';
    };
    if (!plan || !(Number(plan.targetXp) > 0)) {
      return '<article class="card pb-goal anim-in" style="--i:2" id="pbGoalCard">' +
        '<div class="card__head pb-goal__head">' +
          '<h2 class="card__title">' + icon('target') + '<span>Objetivo de Patente PB</span></h2>' +
          '<div class="pb-goal__badges">' + U.badge('Monte seu cronograma de XP', 'gold', 'flag') + '</div>' +
        '</div>' +
        '<p class="pb-goal__lead">Escolha a <strong>patente atual</strong> (sincronizada com <strong>Minha Patente PB</strong>) e a <strong>patente meta</strong> que você quer alcançar, coloque o <strong>XP atual</strong> e o <strong>XP da meta</strong> e defina o <strong>prazo em dias</strong> ou quanto pretende fazer por dia. Depois você só vai registrando o XP diário: o site calcula sua <strong>média diária</strong> e ajusta sozinho a previsão e a meta diária.</p>' +
        formHtml(null) +
      '</article>';
    }
    /* ---- plano existente: calcula o cronograma ---- */
    var entries = Array.isArray(plan.entries) ? plan.entries.filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) && Number(e.xp) > 0; }).slice() : [];
    var sumEntries = entries.reduce(function (s, e) { return s + (Number(e.xp) || 0); }, 0);
    var baseXp = Math.max(0, Number(plan.baseXp) || 0);
    var targetXp = Math.max(0, Number(plan.targetXp) || 0);
    var selfNickPb = (S.session && S.session.nick) || (D.user && D.user.nick) || '';
    var officialPbXp = pbOfficialXpV(S, selfNickPb);
    var manualXp = baseXp + sumEntries;
    var currentXp = Math.max(manualXp, officialPbXp);
    var remaining = Math.max(0, targetXp - currentXp);
    var journey = Math.max(1, targetXp - baseXp);
    var pct = remaining <= 0 ? 100 : Math.max(0, Math.min(100, ((currentXp - baseXp) / journey) * 100));
    var startKey = pbVDateKey(plan.startAt || plan.createdAt || Date.now());
    var startD = pbVParseKey(startKey), todayD = pbVParseKey(todayKey);
    var elapsedDays = (startD && todayD) ? Math.max(0, Math.round((todayD.getTime() - startD.getTime()) / 86400000)) : 0;
    var distinct = {};
    entries.forEach(function (e) { distinct[e.date] = true; });
    var loggedDays = Object.keys(distinct).length;
    var avgLogged = loggedDays ? (sumEntries / loggedDays) : 0;
    var daysGoal = Math.max(0, parseInt(plan.daysGoal, 10) || 0);
    var perDayGoal = Math.max(0, Number(plan.perDayGoal) || 0);
    var mode = (plan.mode === 'perDay' && perDayGoal > 0) ? 'perDay' : 'days';
    if (mode === 'days' && daysGoal <= 0 && perDayGoal > 0) mode = 'perDay';
    var todayEntry = entries.filter(function (e) { return e.date === todayKey; })[0];
    var todayXp = todayEntry ? (Number(todayEntry.xp) || 0) : 0;
    entries.sort(function (a, b) { return String(a.date) < String(b.date) ? 1 : (String(a.date) > String(b.date) ? -1 : 0); });
    var stars = pbStarsOf(plan);
    var fromPat = pbGoalCurrentPatent(S, plan);
    var toPat = pbGoalTargetPatent(plan, fromPat);
    var fromName = fromPat ? String(fromPat.name || '') : pbRankName(plan.fromLabel, stars.from);
    var toName = toPat ? String(toPat.name || '') : pbRankName(plan.toLabel, stars.to);
    var fromStarsShown = fromPat ? (Number(fromPat.stars) || 0) : stars.from;
    var toStarsShown = toPat ? (Number(toPat.stars) || 0) : stars.to;
    var status = { label: 'Comece hoje', tone: 'muted', icon: 'flag' };
    var info = [];
    if (officialPbXp > 0) info.push('XP oficial do Point Blank: <strong>' + U.fmt(officialPbXp) + ' XP</strong> (sincronizado automaticamente)');
    var daysLeft = 0, needPerDay = 0, daysNeed = 0, plannedPerDay = 0;
    var hasActualPace = loggedDays > 0 && avgLogged > 0;
    var avgRounded = hasActualPace ? Math.round(avgLogged) : 0;
    var estDays = 0, estFinishTxt = '';
    var baseFrom = (todayD ? todayD.getTime() : Date.now());
    var dynamicGoal = 0;
    if (remaining <= 0) {
      status = { label: 'Meta batida!', tone: 'online', icon: 'check-circle' };
      info.push('Você alcançou <strong>' + U.fmt(targetXp) + ' XP</strong> (' + esc(toName) + ')!');
    } else if (mode === 'days' && daysGoal > 0) {
      plannedPerDay = journey / daysGoal;
      daysLeft = Math.max(0, daysGoal - elapsedDays);
      needPerDay = Math.ceil(remaining / Math.max(1, daysLeft));
      dynamicGoal = needPerDay;
      var finishKey = pbVDateKey((startD ? startD.getTime() : Date.now()) + daysGoal * 86400000);
      estDays = Math.ceil(remaining / Math.max(1, (hasActualPace ? avgLogged : plannedPerDay)));
      estFinishTxt = pbVFmtDate(pbVDateKey(baseFrom + estDays * 86400000));
      info.push('Plano de <strong>' + daysGoal + ' dias</strong> (média de <strong>' + U.fmt(Math.ceil(plannedPerDay)) + ' XP/dia</strong> • data alvo <strong>' + pbVFmtDate(finishKey) + '</strong>)');
      if (daysLeft > 0) info.push('Meta diária para bater o prazo: <strong>' + U.fmt(needPerDay) + ' XP/dia</strong> (' + daysLeft + ' dia' + (daysLeft === 1 ? '' : 's') + ' restante' + (daysLeft === 1 ? '' : 's') + ')');
      else info.push('<strong>Prazo encerrado</strong> — faltam ' + U.fmt(remaining) + ' XP');
      if (hasActualPace) info.push('Sua média: <strong>' + U.fmt(avgRounded) + ' XP/dia</strong> em ' + loggedDays + ' dia' + (loggedDays === 1 ? '' : 's') + ' registrado' + (loggedDays === 1 ? '' : 's') + ' → previsão <strong>' + estDays + ' dia' + (estDays === 1 ? '' : 's') + '</strong> (' + estFinishTxt + ')');
      else info.push('Sem registros ainda — previsão de <strong>' + estDays + ' dia' + (estDays === 1 ? '' : 's') + '</strong> pela média do plano (' + estFinishTxt + ')');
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
      estFinishTxt = pbVFmtDate(pbVDateKey(baseFrom + estDays * 86400000));
      if (hasActualPace) {
        info.push('Sua média: <strong>' + U.fmt(avgRounded) + ' XP/dia</strong> em ' + loggedDays + ' dia' + (loggedDays === 1 ? '' : 's') + ' registrado' + (loggedDays === 1 ? '' : 's') + ' • meta diária automática de <strong>' + U.fmt(dynamicGoal) + ' XP/dia</strong>');
        info.push('Previsão: <strong>' + estDays + ' dia' + (estDays === 1 ? '' : 's') + '</strong> (' + estFinishTxt + ') no seu ritmo atual');
        status = { label: 'No seu ritmo', tone: 'online', icon: 'trending-up' };
      } else {
        info.push('Sem registros ainda — usando o ritmo inicial de <strong>' + U.fmt(perDayGoal) + ' XP/dia</strong>');
        info.push('Previsão: <strong>' + estDays + ' dia' + (estDays === 1 ? '' : 's') + '</strong> (' + estFinishTxt + ')');
      }
    } else {
      dynamicGoal = hasActualPace ? Math.max(1, Math.round(avgLogged)) : 0;
      if (hasActualPace) {
        estDays = Math.ceil(remaining / dynamicGoal);
        estFinishTxt = pbVFmtDate(pbVDateKey(baseFrom + estDays * 86400000));
        info.push('Sua média: <strong>' + U.fmt(avgRounded) + ' XP/dia</strong> → previsão <strong>' + estDays + ' dia' + (estDays === 1 ? '' : 's') + '</strong> (' + estFinishTxt + ')');
      }
      info.push('Defina um prazo em "Editar meta" para calcular o XP por dia.');
    }
    var metrics = [];
    metrics.push({ ico: 'target', label: 'Falta', val: U.fmt(remaining) + ' XP', gold: remaining <= 0 });
    if (mode !== 'perDay' || !(perDayGoal > 0)) {
      metrics.push({ ico: 'gauge', label: 'Sua média', val: hasActualPace ? U.fmt(avgRounded) + ' XP/dia' : '—' });
    }
    if (mode === 'perDay' && perDayGoal > 0) {
      metrics.push({ ico: 'trending-up', label: 'Meta diária', val: remaining <= 0 ? '—' : U.fmt(dynamicGoal) + ' XP/dia' });
    } else if (mode === 'days' && daysGoal > 0) {
      metrics.push({ ico: 'trending-up', label: 'Meta diária', val: remaining <= 0 ? '—' : U.fmt(daysLeft > 0 ? needPerDay : remaining) + ' XP/dia' });
    } else {
      metrics.push({ ico: 'trending-up', label: 'Meta diária', val: '—' });
    }
    metrics.push({ ico: 'calendar', label: 'Previsão', val: remaining <= 0 ? 'Meta batida' : (estDays + ' dia' + (estDays === 1 ? '' : 's')), gold: true });
    metrics.push({ ico: 'coins', label: 'Registrado', val: U.fmt(sumEntries) + ' XP' });
    if (plan.auto) {
      metrics = [
        { ico: 'target', label: 'Falta para ' + toName, val: U.fmt(remaining) + ' XP', gold: remaining <= 0 },
        { ico: 'shield', label: 'Patente atual', val: fromName },
        { ico: 'star', label: 'Próxima patente', val: toName, gold: true },
        { ico: 'coins', label: plan.xpEstimated ? 'XP mínimo da patente' : 'XP oficial', val: U.fmt(plan.xpEstimated ? currentXp : officialPbXp) + ' XP' }
      ];
      status = remaining <= 0
        ? { label: 'Patente máxima', tone: 'online', icon: 'check-circle' }
        : { label: 'Meta automática', tone: 'online', icon: 'target' };
      info = [
        'Meta automática sincronizada com o Point Blank oficial: <strong>' + esc(fromName) + '</strong> → <strong>' + esc(toName) + '</strong>',
        plan.xpEstimated
          ? 'XP público indisponível no PB (personagem inativo) • usando o XP mínimo da patente atual: <strong>' + U.fmt(currentXp) + ' XP</strong> • faltam <strong>' + U.fmt(remaining) + ' XP</strong> para a próxima patente'
          : 'XP oficial: <strong>' + U.fmt(officialPbXp) + ' XP</strong> • faltam <strong>' + U.fmt(remaining) + ' XP</strong> para a próxima patente'
      ];
    }
    var scenarios = [];
    if (remaining > 0 && !plan.auto) {
      if (hasActualPace) {
        scenarios.push('<span class="pb-goal__scenario pb-goal__scenario--mine"><strong>Seu ritmo (' + U.fmt(avgRounded) + ')</strong><em>' + estDays + ' dia' + (estDays === 1 ? '' : 's') + '</em></span>');
      }
      [100000, 300000, 500000, 1000000].forEach(function (rate) {
        var dd = Math.ceil(remaining / rate);
        var rateLabel = rate >= 1000000 ? '1 mi' : Math.round(rate / 1000) + ' mil';
        scenarios.push('<span class="pb-goal__scenario"><strong>' + rateLabel + '/dia</strong><em>' + dd + ' dia' + (dd === 1 ? '' : 's') + '</em></span>');
      });
    }
    var scenariosHtml = scenarios.length
      ? '<div class="pb-goal__scenarios"><span class="pb-goal__scenarios-label">' + icon('trending-up') + 'Simulação de prazo:</span>' + scenarios.join('') + '</div>'
      : '';
    var metricsHtml = '<div class="pb-goal__metrics">' + metrics.map(function (m) {
      return '<div class="pb-goal__metric' + (m.gold ? ' pb-goal__metric--gold' : '') + '">' +
        '<span class="pb-goal__metric-ico">' + icon(m.ico) + '</span>' +
        '<span class="pb-goal__metric-body"><span class="pb-goal__metric-label">' + esc(m.label) + '</span><strong class="pb-goal__metric-val">' + esc(m.val) + '</strong></span>' +
      '</div>';
    }).join('') + '</div>';
    var listHtml = entries.length
      ? '<div class="pb-goal__entries">' + entries.slice(0, 10).map(function (e) {
          return '<div class="pb-goal__entry' + (e.date === todayKey ? ' is-today' : '') + '">' +
            '<span class="pb-goal__entry-date">' + esc(pbVDayLabel(e.date, todayKey)) + (e.date !== todayKey ? ' • ' + esc(pbVFmtDate(e.date).slice(0, 5)) : '') + '</span>' +
            '<strong class="pb-goal__entry-xp">+' + U.fmt(e.xp) + ' XP</strong>' +
            '<button class="icon-btn" type="button" data-action="pblog-del" data-date="' + esc(e.date) + '" aria-label="Remover registro de XP de ' + esc(pbVFmtDate(e.date)) + '" title="Remover registro">' + icon('trash') + '</button>' +
          '</div>';
        }).join('') + (entries.length > 10 ? '<p class="pb-goal__hint">Mostrando os 10 registros mais recentes de ' + entries.length + '.</p>' : '') + '</div>'
      : '<div class="empty" style="margin-top:12px">' + icon('calendar') + '<strong>Nenhum XP registrado ainda</strong><span>Registre o XP que você fez hoje para o cronograma acompanhar seu ritmo.</span></div>';
    return '<article class="card pb-goal anim-in" style="--i:2" id="pbGoalCard">' +
      '<div class="card__head pb-goal__head">' +
        '<h2 class="card__title">' + icon('target') + '<span>Objetivo de Patente PB</span></h2>' +
        '<div class="pb-goal__badges">' + U.badge(status.label, status.tone, status.icon) + '</div>' +
      '</div>' +
      '<div class="pb-goal__pbcard">' +
        '<div class="pb-goal__pbhead">' +
          '<div class="pb-goal__pbcurrent">' +
            pbRankBadge(fromStarsShown, '', fromName, fromPat ? fromPat.key : plan.fromKey) +
            '<div class="pb-goal__pbwho">' +
              '<strong class="pb-goal__pbnick">' + esc(meNick) + '</strong>' +
              '<span class="pb-goal__pbrname">' + esc(fromName) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="pb-goal__pbgoalbox">' +
            '<span class="pb-goal__pbgoallabel">Patente meta</span>' +
            '<div class="pb-goal__pbgoalrow">' +
              pbRankBadge(toStarsShown, 'pb-rank--sm', toName, toPat ? toPat.key : plan.toKey) +
              '<strong class="pb-goal__pbgoalname">' + esc(toName) + '</strong>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="pb-goal__xpbar" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso de XP até a meta"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
        '<div class="pb-goal__xprow">' +
          '<span class="pb-goal__xplabel">EXP TOTAL</span>' +
          '<span class="pb-goal__xpnum"><strong>' + U.fmt(currentXp) + '</strong> / ' + U.fmt(targetXp) + ' <em>(' + Math.round(pct) + '%)</em></span>' +
        '</div>' +
      '</div>' +
      metricsHtml +
      '<p class="pb-goal__plan">' + info.join(' • ') + '</p>' +
      scenariosHtml +
      (plan.auto
        ? '<p class="pb-goal__hint">Meta automática: a patente atual, o XP oficial e a próxima patente vêm do Point Blank oficial e são atualizados todos os dias na sincronização das 04:30. Para escolher outra meta ou registrar XP manualmente, clique em <strong>Personalizar meta</strong>.</p>' +
          '<div class="notice notice--gold" style="margin-top:12px">' + icon('check-circle') + '<span><strong>Meta automática ativa:</strong> seu XP e sua patente são sincronizados do Point Blank oficial. Não precisa registrar XP manualmente — o progresso atualiza sozinho.</span></div>'
        : '<p class="pb-goal__hint">Previsão automática: a <strong>média diária</strong> é calculada pelo XP que você registra e define a <strong>meta diária</strong> e a <strong>previsão de dias</strong> (ex.: 300 mil/dia = mais dias; 1 milhão/dia = menos dias). No modo Prazo, a meta diária é o que falta dividido pelos dias restantes; no modo XP por dia, o ritmo acompanha sua média automaticamente.</p>' +
          '<div class="pb-goal__log">' +
            '<div class="pb-goal__log-head">' +
              '<h3>' + icon('calendar') + 'Registrar XP diário</h3>' +
              '<span>' + (todayXp > 0 ? 'Hoje: <strong>+' + U.fmt(todayXp) + ' XP</strong>' : 'Hoje ainda não registrado') + '</span>' +
            '</div>' +
            '<form class="pb-goal__log-form" data-admin-form="pblog" novalidate>' +
              '<div class="field"><label class="field__label" for="pbLogDate">Dia</label><input class="input" id="pbLogDate" name="xpDate" type="date" value="' + esc(todayKey) + '" max="' + esc(todayKey) + '"></div>' +
              '<div class="field"><label class="field__label" for="pbLogXp">XP ganho no dia</label><input class="input" id="pbLogXp" name="xpAmount" type="text" inputmode="numeric" data-xp-format maxlength="17" placeholder="Ex.: 800.000" autocomplete="off" required></div>' +
              '<button class="btn btn--gold" type="submit">' + icon('plus') + 'Registrar XP</button>' +
            '</form>' +
            listHtml +
          '</div>') +
      '<div class="pb-goal__foot">' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="pbgoal-edit">' + icon('settings') + (plan.auto ? 'Personalizar meta' : 'Editar meta') + '</button>' +
        (plan.auto ? '' : '<button class="btn btn--ghost btn--sm" type="button" data-action="pbgoal-clear">' + icon('trash') + 'Limpar meta</button>') +
      '</div>' +
    '</article>';
  }

  /* Escolha da patente PB do membro (aparece no perfil e no ranking do site). */
  function pbPatentCard(S) {
    var list = D.pbPatents || [];
    var selKey = String(S.pbRank || (D.user && D.user.pbRank) || '').trim().toLowerCase();
    var sel = U.pbPatentInfo(selKey);
    var account = (S.session && S.session.nick) || (D.user && D.user.nick) || '';
    var foldKey = String(D.canonicalNick ? D.canonicalNick(account) : account).toLowerCase() || 'membro';
    var savedOpen = null;
    try { savedOpen = localStorage.getItem('fanaticArenaV2.pbPickOpen.' + foldKey); } catch (eFold) { }
    var isOpen = savedOpen !== '0';
    return '<article class="card fold-card pb-patent-pick anim-in" style="--i:2" id="pbPatentCard">' +
      '<details class="fold-card__details" data-pb-pick-fold="' + esc(foldKey) + '"' + (isOpen ? ' open' : '') + '>' +
        '<summary class="fold-card__summary">' +
          '<span class="card__title fold-card__title">' + icon('shield') + '<span>Minha Patente PB</span></span>' +
          '<span class="fold-card__meta">' +
            (sel ? U.badge('Exibindo: ' + sel.name, 'gold', 'star') : U.badge('Nenhuma escolhida', 'muted', 'star')) +
            '<span class="fold-card__chev">' + icon('chevron-down') + '</span>' +
          '</span>' +
        '</summary>' +
        '<div class="fold-card__body">' +
          '<p class="pb-goal__lead">Escolha a patente do jogo que vai aparecer junto do seu nome no ranking e no seu perfil. ' + (sel ? 'A patente <strong>' + esc(sel.name) + '</strong> está sendo exibida.' : 'Selecione uma das patentes disponíveis abaixo.') + '</p>' +
          '<div class="pb-patent-grid" role="list">' + list.map(function (p) {
            var on = !!(sel && sel.key === p.key);
            return '<button class="pb-patent-opt' + (on ? ' is-on' : '') + '" role="listitem" type="button" data-action="set-pb-patent" data-key="' + esc(p.key) + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(p.name) + '">' +
              '<span class="pb-patent-opt__imgwrap"><img src="' + esc(p.img) + '" alt="" width="64" height="64" loading="lazy" decoding="async">' +
                (on ? '<span class="pb-patent-opt__check">' + icon('check') + '</span>' : '') +
              '</span>' +
              '<span class="pb-patent-opt__name">' + esc(p.name) + '</span>' +
            '</button>';
          }).join('') + '</div>' +
          (sel ? '<div class="pb-goal__foot"><button class="btn btn--ghost btn--sm" type="button" data-action="set-pb-patent" data-key="">' + icon('x') + 'Remover patente do ranking</button></div>' : '') +
          '<p class="pb-goal__hint">Mais patentes serão adicionadas em breve. Cada membro escolhe a sua livremente e ela aparece no ranking do site.</p>' +
        '</div>' +
      '</details>' +
    '</article>';
  }

  function viewMembro(S) {
    var u = D.user;
    var matches = u.matches || 0;
    var winRate = matches ? (u.wins / matches) * 100 : 0;
    var winRateTxt = winRate.toFixed(1).replace('.', ',') + '%';
    var ledgerIcon = { bonus: 'gift', roleta: 'wheel', loja: 'bag', conquista: 'medal', sorteio: 'ticket', sistema: 'sparkles', admin: 'settings' };
    var giros = (u.spinsTotal || 0) + S.spins.length;

    var head = U.pageHead(
      icon('user') + 'Minha conta',
      'Área do <em>Membro</em>',
      'Acompanhe seu perfil, progresso, extrato de FG, itens e benefícios ativos, prêmios e conquistas desbloqueadas.',
      '<a class="btn btn--secondary" href="#/loja">' + icon('bag') + 'Ir para a Loja</a>'
    );

    var selPbProfile = U.pbPatentInfo(S.pbRank || u.pbRank || '');
    var profile =
      '<section class="card profile-card anim-in" style="--i:1">' +
        U.avatar(u.initials, 'gold', { size: 82, cls: 'avatar--ring', photo: u.photo || null }) +
        '<div class="profile-card__info">' +
          '<div class="profile-card__name">' + (U.isBannedMember(u) ? U.banTag({ size: 24 }) : '') + (selPbProfile ? U.pbPatentIcon(selPbProfile.key, { size: 24 }) : '') + '<span class="profile-card__nick">' + esc(u.nick) + '</span>' + U.badge(u.plan, 'gold', 'crown') + U.badge('Verificado', 'online', 'badge-check') + '</div>' +
          '<div class="profile-card__tag">' + esc(u.tag) + ' • ' + esc(u.team) + ' • Membro desde ' + esc(u.since) + (u.patente ? ' • Patente ' + esc(U.patenteFull(u.patente)) : '') + '</div>' +
          '<div class="profile-card__level">' + U.progressBlock('Aproveitamento em partidas', winRate, winRateTxt + ' • ' + U.fmt(u.wins) + 'V / ' + U.fmt(u.losses) + 'D') + '</div>' +
        '</div>' +
        '<div class="profile-card__actions">' +
          '<button class="btn btn--secondary" type="button" data-action="edit-profile">' + icon('settings') + 'Editar perfil</button>' +
          '<button class="btn btn--outline" type="button" data-action="change-nick">' + icon('user') + 'Alterar nick</button>' +
          '<button class="btn btn--outline" type="button" data-action="change-password">' + icon('lock') + 'Alterar senha</button>' +
          '<a class="btn btn--outline" href="#/premiacoes">' + icon('medal') + 'Minhas conquistas</a>' +
        '</div>' +
      '</section>';

    var stats =
      '<div class="stat-tiles stat-tiles--4 stat-tiles--dense anim-in" style="--i:2">' +
        U.statTile('gamepad', U.fmt(u.matches), 'Partidas') +
        U.statTile('trophy', U.fmt(u.wins), 'Vitórias', { gold: true }) +
        U.statTile('trending-down', U.fmt(u.losses), 'Derrotas') +
        U.statTile('percent', winRateTxt, 'Aproveitamento') +
      '</div>' +
      '<div class="stat-tiles stat-tiles--4 stat-tiles--dense anim-in" style="--i:2">' +
        U.statTile('star', U.fmt(u.points), 'Pontos', { gold: true }) +
        U.statTile('target', U.fmt(u.kills), 'Kills') +
        U.statTile('users', U.fmt(u.assists), 'Assistências') +
        U.statTile('x-circle', U.fmt(u.deaths), 'Mortes') +
      '</div>' +
      '<div class="stat-tiles stat-tiles--4 stat-tiles--dense anim-in" style="--i:2">' +
        U.statTile('wallet', U.fmt(S.fg) + ' FG', 'Saldo FG', { gold: true }) +
        U.statTile('shield', (function () {
          var pbSelfPat = u.pbRank ? U.pbPatentInfo(u.pbRank) : null;
          if (pbSelfPat) return '<span title="' + esc(pbSelfPat.name) + '">' + esc(pbSelfPat.name) + '</span>';
          return u.patente ? '<span title="' + esc(U.patenteFull(u.patente)) + '">' + esc(U.patenteName(u.patente)) + '</span>' : '—';
        })(), (function () {
          var pbSelfPat2 = u.pbRank ? U.pbPatentInfo(u.pbRank) : null;
          return pbSelfPat2 ? 'Patente PB' : (u.patente ? 'Patente ' + esc(String(u.patente).toUpperCase()) : 'Patente PB');
        })(), { cls: 'stat-tile--patente' }) +
        U.statTile('wheel', U.fmt(giros), 'Giros totais') +
        U.statTile('gift', U.fmt(S.bonusSpins), 'Giros bônus') +
      '</div>';

    var ledger = '<article class="card anim-in" style="--i:3">' +
      cardHead('Extrato de FG', 'wallet', { right: U.badge(U.fmt(S.fg) + ' FG disponíveis', 'gold', 'coins') }) +
      (S.ledger.length
        ? S.ledger.slice(0, 8).map(function (t) {
            var neg = t.amount < 0;
            var unit = 'FG';
            return '<div class="history-row">' +
              '<span class="history-row__icon">' + icon(ledgerIcon[t.type] || 'coins') + '</span>' +
              '<div class="grow"><div class="history-row__label">' + esc(t.label) + '</div><div class="history-row__time">' + U.timeAgo(t.at) + '</div></div>' +
              '<span class="history-row__value"' + (neg ? ' style="color:var(--c-gray)"' : '') + '>' + (neg ? '−' : '+') + U.fmt(Math.abs(t.amount)) + ' ' + unit + '</span>' +
            '</div>';
          }).join('')
        : '<div class="empty">' + icon('wallet') + '<strong>Nenhuma movimentação ainda</strong><span>Suas recompensas e compras aparecerão aqui.</span></div>') +
      '</article>';

    /* Meus itens = benefícios ativos e itens permanentes. Compras de REETFPS e
       PB Cash são entregas manuais (KEY/PIX) e ficam somente em "Meus prêmios". */
    var untilText = function (ts) {
      var s = Math.max(0, Math.floor((Number(ts) - Date.now()) / 1000));
      var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
      if (h >= 24) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
      return (h ? h + 'h ' : '') + m + 'min';
    };
    var owned = (S.ownedItems || []).map(function (id) { return D.products.filter(function (p) { return p.id === id; })[0]; })
      .filter(function (p) { return p && p.category !== 'reetfps' && p.category !== 'pbcash' && (D.petsEnabled !== false || !p.petId); });
    var activeItems = [];
    if (goldActive(S)) activeItems.push({ icon: 'sparkles', name: 'FG em Dobro', detail: 'Multiplicador 2x de FG • termina em ' + untilText(S.goldDoubleUntil) });
    if (pointsActive(S)) activeItems.push({ icon: 'trending-up', name: 'Pontos em Dobro', detail: 'Multiplicador 2x de pontos em partidas • termina em ' + untilText(S.pointsDoubleUntil) });
    var activeRows = activeItems.map(function (it) {
      return '<div class="list-row">' +
        '<span class="history-row__icon">' + icon(it.icon) + '</span>' +
        '<div class="list-row__body"><div class="list-row__title">' + esc(it.name) + '</div><div class="list-row__sub">Benefício ativo • ' + esc(it.detail) + '</div></div>' +
        U.badge('Ativo', 'gold', 'clock') +
      '</div>';
    }).join('');
    var permanentRows = owned.map(function (p) {
      if (p.petId) {
        var equipped = S.equippedPet === p.petId;
        return '<div class="list-row list-row--pet">' +
          '<span class="list-row__pet">' + U.petMarkup(p.petId, { size: 66 }) + '</span>' +
          '<div class="list-row__body"><div class="list-row__title">' + esc(p.name) + '</div><div class="list-row__sub">Mascote 3D • ' + (equipped ? 'equipado no seu nick no ranking' : 'guardado na sua conta') + '</div></div>' +
          '<button class="btn ' + (equipped ? 'btn--secondary' : 'btn--gold') + ' btn--sm" type="button" data-action="equip-pet" data-id="' + esc(p.id) + '">' + icon(equipped ? 'check' : 'paw') + (equipped ? 'Desequipar' : 'Equipar') + '</button>' +
        '</div>';
      }
      return '<div class="list-row">' +
        '<span class="history-row__icon">' + icon(p.icon) + '</span>' +
        '<div class="list-row__body"><div class="list-row__title">' + esc(p.name) + '</div><div class="list-row__sub">' + esc(p.catLabel) + ' • Item permanente da Loja</div></div>' +
        U.badge('Adquirido', 'online', 'check') +
      '</div>';
    }).join('');
    var itemCount = activeItems.length + owned.length;
    var items = '<article class="card anim-in" style="--i:4">' +
      cardHead('Meus itens', 'bag', { right: U.badge(itemCount + ' ite' + (itemCount === 1 ? 'm' : 'ns'), 'muted') }) +
      (itemCount
        ? '<div class="list">' + activeRows + permanentRows + '</div>'
        : '<div class="empty">' + icon('bag') + '<strong>Nenhum item ou benefício ativo agora</strong><span>Ative FG em Dobro, Pontos em Dobro ou adquira itens na Loja. Compras de REETFPS e PB Cash ficam em "Meus prêmios".</span><a class="btn btn--primary btn--sm" style="margin-top:8px" href="#/loja">' + icon('bag') + 'Explorar a Loja</a></div>') +
      '<div class="notice" style="margin-top:12px">' + icon('info') + '<span><strong>Meus itens</strong>: benefícios ativos e itens permanentes da conta. <strong>Meus prêmios</strong>: entregas da Loja (KEY REETFPS, PIX), Bingo, eventos e prêmios do ADM.</span></div>' +
    '</article>';

    var achBadges = '<article class="card anim-in" style="--i:5">' +
      cardHead('Minhas conquistas', 'medal', { link: { label: 'Ver premiações', href: '#/premiacoes' } }) +
      '<div class="chips">' + D.achievements.filter(function (a) { return a.active !== false; }).map(function (a) {
        var info = U.achievementInfo(a, S);
        if (info.unlocked) {
          return '<span class="badge badge--lg ' + (info.claimed ? 'badge--online' : 'badge--gold') + '">' + icon(a.icon) + esc(a.name) + '</span>';
        }
        return '<span class="badge badge--lg badge--muted">' + icon('lock') + esc(a.name) + '</span>';
      }).join('') + '</div>' +
    '</article>';

    /* ---------- Meus prêmios (Bingo, eventos, entregas do ADM e Loja) ---------- */
    var prizeIcon = { fg: 'coins', spins: 'wheel', reet: 'zap', cash: 'coins', mascot: 'paw', other: 'gift' };
    var myNickPrize = (S.session && S.session.nick) || '';
    var deletedPrizeIds = {};
    (S.storeOrdersDeleted || []).forEach(function (id) { deletedPrizeIds[String(id)] = true; });
    var myStoreOrders = (S.storeOrders || []).filter(function (o) {
      return o && o.buyer && myNickPrize && o.buyer === myNickPrize && !deletedPrizeIds[String(o.id || '')];
    });
    var prizeCount = (S.myPrizes || []).length + myStoreOrders.length;
    var storePrizeRows = myStoreOrders.map(function (o) {
      var isCash = o.category === 'pbcash';
      var delivered = o.status === 'delivered';
      var prizeLabel = isCash ? 'PIX' : 'KEY REETFPS';
      return '<div class="list-row">' +
        '<span class="history-row__icon">' + icon(isCash ? 'coins' : 'zap') + '</span>' +
        '<div class="list-row__body">' +
          '<div class="list-row__title">' + esc(o.name) + ' • ' + (delivered ? esc(prizeLabel) + ' entregue' : 'Aguardando entrega do ADM') + '</div>' +
          '<div class="list-row__sub">Loja FANATIC • ' + (delivered ? 'Entregue ' + esc(U.timeAgo(o.deliveredAt || o.at)) : 'Pedido ' + esc(U.timeAgo(o.at)) + (isCash && o.pixKey ? ' • PIX informado: ' + esc(o.pixKey) : '')) + '</div>' +
          (delivered && o.prize
            ? '<div class="row" style="gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap"><code class="txt-sm" style="word-break:break-all;user-select:all">' + esc(o.prize) + '</code><button class="btn btn--secondary btn--sm" type="button" data-action="copy-text" data-text="' + esc(o.prize) + '">' + icon('copy') + 'Copiar ' + esc(prizeLabel) + '</button></div>'
            : '') +
        '</div>' +
        U.badge(delivered ? 'Entregue' : 'Aguardando ADM', delivered ? 'online' : 'gold', delivered ? 'check' : 'clock') +
      '</div>';
    }).join('');
    var myPrizes = '<article class="card anim-in" style="--i:7">' +
      cardHead('Meus prêmios', 'gift', { right: U.badge(prizeCount + ' prêmio' + (prizeCount === 1 ? '' : 's'), 'gold') }) +
      (prizeCount
        ? '<div class="list">' + storePrizeRows + (S.myPrizes || []).map(function (p) {
            return '<div class="list-row">' +
              '<span class="history-row__icon">' + icon(prizeIcon[p.type] || 'gift') + '</span>' +
              '<div class="list-row__body"><div class="list-row__title">' + esc(p.label) + '</div><div class="list-row__sub">' + esc(p.source) + ' • ' + esc(U.timeAgo(p.at)) + '</div></div>' +
              U.badge(p.delivered ? 'Entregue' : 'Entrega manual', p.delivered ? 'online' : 'gold', p.delivered ? 'check' : 'clock') +
            '</div>';
          }).join('') + '</div>'
        : '<div class="empty">' + icon('gift') + '<strong>Nenhum prêmio ainda</strong><span>Prêmios do Bingo, eventos, Loja e entregas do ADM aparecem aqui.</span></div>') +
    '</article>';

    /* ---------- Meus envios de print + FG a resgatar ---------- */
    var selfCanon = D.canonicalNick(D.user.nick);
    var mineAll = (S.matchPrints || []).filter(function (m) { return (m.owner || '') === D.user.nick || (m.awards || []).some(function (a) { return D.canonicalNick(a.nick) === selfCanon; }); });
    var myPrints = mineAll.slice(0, 8);
    var claimable = mineAll.filter(function (m) { return matchFgInfo(m).state === 'claimable'; });
    var claimTotal = claimable.reduce(function (a, m) { return round2view(a + (matchFgInfo(m).amount || 0)); }, 0);
    var approvedMine = mineAll.filter(function (m) { return m.status === 'approved'; });
    var fgReceived = mineAll.reduce(function (a, m) {
      var info = matchFgInfo(m);
      return info.state === 'claimed' ? round2view(a + (info.amount || 0)) : a;
    }, 0);
    var myPoints = 0;
    approvedMine.forEach(function (m) { (m.awards || []).forEach(function (w) { if (D.canonicalNick(w.nick) === selfCanon) myPoints += w.pts || 0; }); });

    var prints = '<article class="card fold-card anim-in" style="--i:6">' +
      '<details class="fold-card__details">' +
        '<summary class="fold-card__summary">' +
          '<span class="card__title fold-card__title">' + icon('scan') + '<span>Meus envios de print</span></span>' +
          '<span class="fold-card__meta">' +
            U.badge(mineAll.length + ' envio' + (mineAll.length === 1 ? '' : 's'), 'muted') +
            U.badge(approvedMine.length + ' aprovada' + (approvedMine.length === 1 ? '' : 's'), approvedMine.length ? 'gold' : 'muted', 'check-circle') +
            (claimable.length ? U.badge('FG a resgatar', 'gold', 'coins') : '') +
            '<span class="fold-card__chev">' + icon('chevron-down') + '</span>' +
          '</span>' +
        '</summary>' +
        '<div class="fold-card__body">' +
          '<div class="fold-card__actions">' +
            (claimable.length ? '<button class="btn btn--gold btn--sm" type="button" data-action="claim-all-match-fg">' + icon('coins') + 'Resgatar tudo (+' + U.fmt(claimTotal) + ' FG)</button>' : '') +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="open-print-upload">' + icon('upload') + 'Enviar print</button>' +
          '</div>' +
          '<div class="stat-tiles" style="margin-bottom:10px">' +
            U.statTile('image', U.fmt(mineAll.length), 'Prints enviados') +
            U.statTile('check-circle', U.fmt(approvedMine.length), 'Aprovadas', { gold: true }) +
            U.statTile('star', U.fmt(myPoints), 'Pontos ganhos', { gold: true }) +
            U.statTile('coins', U.fmt(fgReceived), 'FG recebido', { gold: true }) +
          '</div>' +
          (myPrints.length
            ? '<div class="print-list">' + myPrints.map(function (m) { return printRowHtml(m, false); }).join('') + '</div>'
            : '<div class="empty">' + icon('image') + '<strong>Nenhum print enviado ainda</strong><span>Envie o print do placar final da partida para pontuar na temporada.</span><button class="btn btn--primary btn--sm" style="margin-top:8px" type="button" data-action="open-print-upload">' + icon('upload') + 'Enviar meu primeiro print</button></div>') +
          '<div class="notice" style="margin-top:12px">' + icon('cpu') + '<span><strong>IA FANATIC ativa:</strong> ela lê o placar de cima para baixo, identifica os nicks FANATIC, o mapa, o resultado e as estatísticas e <strong>aprova ou recusa sozinha</strong> quando confirma resultado, membros do clã e ordem/colocação. O que ficar ilegível vira <strong>null</strong> e vai para conferência do ADM — nada é inventado. O FG aprovado fica disponível para resgate dentro do prazo.</span></div>' +
        '</div>' +
      '</details>' +
    '</article>';

    return head + profile + stats + pbGoalCard(S) + pbPatentCard(S) + prints + '<div class="grid grid--2">' + ledger + items + '</div>' + achBadges + myPrizes;
  }

  /* ==========================================================================
     ÁREA DO AUXILIAR
     ========================================================================== */
  function viewAuxiliar(S) {
    var u = D.user;
    var me = u.nick;
    var wallet = (S.auxWallets || {})[me] || { fg: 100, spins: 100, at: Date.now() };
    var nickKey = D.nickKey || function (n) { return String(n == null ? '' : n).normalize('NFKC').trim().toLowerCase(); };
    function findMember(nick) {
      var k = nickKey(nick);
      return D.members.filter(function (x) { return nickKey(x.nick) === k; })[0] || null;
    }
    // Toda entrada da lista vem de uma conta registrada (contas locais ou a lista
    // do servidor /api/auxiliar/members, que junta accounts+players). O catálogo
    // D.members serve só para foto/cargo — não indica se o membro tem cadastro.
    var recruited = Object.keys(S.accounts || {}).map(function (k) { return S.accounts[k]; })
      .filter(function (a) { return a && a.aux === me; })
      .concat((S.auxRecruited || []).filter(function (a) { return a && a.nick; }))
      .map(function (a) { return Object.assign({}, a, { hasAccount: true }); })
      .filter(function (a, i, arr) {
        return arr.findIndex(function (x) { return nickKey(x.nick) === nickKey(a.nick); }) === i;
      });
    var grants = (S.auxGrants || []).filter(function (g) { return g.from === me; });
    var nextAt = (Number(wallet.at) || Date.now()) + 30 * 86400000;
    var refreshIn = Math.max(0, Math.ceil((nextAt - Date.now()) / 86400000));

    var head = U.pageHead(
      icon('life-buoy') + 'Auxiliar',
      'Área do <em>Auxiliar</em>',
      'Acompanhe os membros que você recrutou e distribua FG e giros com a sua carteira de auxiliar.',
      '<span class="badge badge--online badge--lg"><span class="dot dot--online"></span>Plantão ativo</span>' + U.badge(u.nick, 'gold', 'user')
    );

    var stats = '<div class="stat-tiles stat-tiles--4 anim-in" style="--i:1">' +
      U.statTile('users', String(recruited.length), 'Recrutados') +
      U.statTile('coins', U.fmt(wallet.fg), 'FG carteira', { gold: true }) +
      U.statTile('wheel', U.fmt(wallet.spins), 'Giros carteira', { gold: true }) +
      U.statTile('clock', refreshIn + ' dias', 'Recarga em') +
    '</div>';

    var membersCard = '<article class="card anim-in" style="--i:2">' +
      cardHead('Membros que vieram por você', 'users', { right: U.badge(recruited.length + ' membro' + (recruited.length === 1 ? '' : 's'), 'muted') }) +
      (recruited.length
        ? '<div class="list">' + recruited.map(function (a) {
            var m = findMember(a.nick);
            var joined = a.createdAt ? U.dateTime(new Date(a.createdAt).toISOString().slice(0, 16).replace('T', ' ')) : '—';
            return '<div class="list-row">' +
              U.avatar(String(a.nick).slice(0, 2).toUpperCase(), m ? m.tone : 'green', { size: 34, photo: m ? m.photo : null }) +
              '<div class="list-row__body"><div class="list-row__title">' + esc(a.nick) + '</div>' +
                '<div class="list-row__sub">Recrutado em ' + esc(joined) + '</div></div>' +
              (m || a.hasAccount
                ? '<button class="btn btn--gold btn--sm" type="button" data-action="aux-send" data-nick="' + esc(a.nick) + '">' + icon('send') + 'Enviar</button>'
                : U.badge('Sem cadastro de membro', 'muted', 'lock')) +
            '</div>';
          }).join('') + '</div>'
        : '<div class="empty">' + icon('users') + '<strong>Nenhum membro recrutado ainda</strong><span>Quando alguém se cadastrar escolhendo você como auxiliar, aparece aqui.</span></div>') +
    '</article>';

    var grantsCard = '<article class="card anim-in" style="--i:3">' +
      cardHead('Suas distribuições', 'history', { right: U.badge(grants.length + ' envio' + (grants.length === 1 ? '' : 's'), 'muted') }) +
      (grants.length
        ? '<div class="list">' + grants.slice(0, 8).map(function (g) {
            return '<div class="list-row">' +
              '<span class="history-row__icon">' + icon('send') + '</span>' +
              '<div class="list-row__body"><div class="list-row__title">' + esc(g.to) + '</div><div class="list-row__sub">' + esc(U.timeAgo(g.at)) + '</div></div>' +
              '<div class="list-row__end"><span class="gold-value" style="font-size:13px">' + (g.fg ? U.fmt(g.fg) + ' FG ' : '') + (g.spins ? U.fmt(g.spins) + ' giros' : '') + '</span></div>' +
            '</div>';
          }).join('') + '</div>'
        : '<div class="empty">' + icon('send') + '<strong>Nenhuma distribuição ainda</strong><span>Use "Enviar" em um membro recrutado.</span></div>') +
    '</article>';

    var rules = '<article class="card anim-in" style="--i:4">' +
      cardHead('Regras da carteira de auxiliar', 'shield-check') +
      '<div class="stack--sm" style="display:flex;flex-direction:column;gap:10px">' +
        '<div class="notice">' + icon('wallet') + '<span>Você recebe <strong>100 FG + 100 giros</strong> por ciclo e mais 100 de cada a cada <strong>30 dias</strong> (próxima em ' + refreshIn + ' dias).</span></div>' +
        '<div class="notice notice--gold">' + icon('ban') + '<span>Não é permitido usar esta carteira na <strong>própria conta</strong>. Envie apenas para membros que você recrutou.</span></div>' +
        '<div class="notice">' + icon('shield-check') + '<span>Todo envio vai para o <strong>log do ADM</strong> (quem enviou, para quem, quanto e quando) — evita trapaça.</span></div>' +
      '</div>' +
    '</article>';

    var balancesCard = '<article class="card anim-in" style="--i:5">' +
      cardHead('Saldos dos membros', 'wallet', { right: U.badge(recruited.length + ' membro' + (recruited.length === 1 ? '' : 's'), 'muted') }) +
      (recruited.length
        ? '<div class="adm-mrow-list">' + recruited.map(function (a) {
            var m = findMember(a.nick);
            var role = m ? m.role : 'Membro';
            var tone = m ? m.tone : 'green';
            var fgVal = m ? m.fg : (a.fg != null ? a.fg : 0);
            var spinsVal = m ? m.bonusSpins : (a.spins != null ? a.spins : 0);
            return '<div class="adm-mrow">' +
              '<div class="adm-mrow__main">' +
                U.avatar(String(a.nick).slice(0, 2).toUpperCase(), tone || 'green', { size: 38, photo: m ? m.photo : null, cls: 'adm-mrow__avatar' }) +
                '<div class="adm-mrow__info">' +
                  '<div class="adm-mrow__line1">' + (m ? U.memberPrefixIcons(m, { size: 18 }) : '') + '<span class="adm-mrow__nick adm-mrow__nick--static">' + esc(a.nick) + '</span>' + U.badge(role, role === 'Master' ? 'gold' : (role === 'Auxiliar' ? 'online' : 'muted')) + '</div>' +
                  '<div class="adm-mrow__meta-line">' +
                    '<span class="adm-mrow__meta"><b>FG</b> <span class="fg-value">' + U.fmt(fgVal) + '<span class="fg-mark" aria-hidden="true">FG</span></span></span>' +
                    '<span class="adm-mrow__dot">•</span>' +
                    '<span class="adm-mrow__meta"><b>Giros</b> <strong class="gold-value">' + U.fmt(spinsVal) + '</strong></span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="adm-mrow__actions">' + (m || a.hasAccount
                ? '<button class="btn btn--gold btn--sm" type="button" data-action="aux-send" data-nick="' + esc(a.nick) + '">' + icon('send') + 'Enviar</button>'
                : U.badge('Sem cadastro', 'muted', 'lock')) + '</div>' +
            '</div>';
          }).join('') + '</div>'
        : '<div class="empty">' + icon('wallet') + '<strong>Nenhum saldo para mostrar</strong><span>Os membros recrutados aparecem aqui com o saldo de cada um.</span></div>') +
    '</article>';

    var pendingPrints = (S.matchPrints || []).filter(function (m) { return m && m.status === 'pending'; })
      .slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    var printsCard = '<article class="card anim-in" style="--i:2">' +
      cardHead('Prints pendentes (conferência)', 'scan', { right: U.badge(pendingPrints.length + ' pendente' + (pendingPrints.length === 1 ? '' : 's'), pendingPrints.length ? 'live' : 'muted', 'clock') }) +
      (pendingPrints.length
        ? '<div class="print-list">' + pendingPrints.map(function (m) { return printRowHtml(m, true, { aux: true }); }).join('') + '</div>'
        : '<div class="empty">' + icon('check-circle') + '<strong>Nenhum print pendente</strong><span>Prints que a leitura automática não aprova aparecem aqui para conferência.</span></div>') +
      '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Você pode <strong>reanalisar</strong> (quando a leitura não salvou os jogadores), <strong>conferir a imagem</strong> e <strong>aprovar ou recusar</strong>. Pontos e FG só vão para quem está no placar com brasão FANATIC, igual ao Painel ADM. Você também pode <strong>corrigir partidas já aprovadas</strong> (pelo site ou manualmente) na lista abaixo. Desfazer aprovação e excluir prints continuam só com o Master.</span></div>' +
    '</article>';

    var approvedPrints = (S.matchPrints || []).filter(function (m) { return m && m.status === 'approved'; })
      .slice().sort(function (a, b) { return (b.approvedAt || b.at || 0) - (a.approvedAt || a.at || 0); });
    var recentApproved = approvedPrints.slice(0, 10);
    var approvedPrintsCard = '<article class="card fold-card anim-in" style="--i:6">' +
      '<details class="fold-card__details">' +
        '<summary class="fold-card__summary">' +
          '<span class="card__title fold-card__title">' + icon('check-circle') + '<span>Partidas aprovadas (corrigir)</span></span>' +
          '<span class="fold-card__meta">' +
            U.badge(approvedPrints.length + ' aprovada' + (approvedPrints.length === 1 ? '' : 's'), approvedPrints.length ? 'gold' : 'muted', 'check-circle') +
            (recentApproved.length ? U.badge('Últimas ' + recentApproved.length, 'muted') : '') +
            '<span class="fold-card__chev">' + icon('chevron-down') + '</span>' +
          '</span>' +
        '</summary>' +
        '<div class="fold-card__body">' +
          (recentApproved.length
            ? '<div class="print-list">' + recentApproved.map(function (m) { return printRowHtml(m, true, { aux: true }); }).join('') + '</div>'
            : '<div class="empty">' + icon('scan') + '<strong>Nenhuma partida aprovada ainda</strong><span>Quando uma partida for aprovada (pelo site ou manualmente), ela aparece aqui para você conferir e corrigir se precisar.</span></div>') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Use <strong>Corrigir</strong> para reabrir uma partida já aprovada (automática ou manualmente), ajustar a colocação dos membros, trocar quem entrou/saiu ou mudar o resultado. Os pontos são recalculados e migram de quem saiu para quem entrou; o saldo de FG nunca fica negativo.</span></div>' +
        '</div>' +
      '</details>' +
    '</article>';

    return head + stats + printsCard +
      '<div style="margin-top:14px">' + approvedPrintsCard + '</div>' +
      '<div class="grid grid--2">' + membersCard + grantsCard + '</div>' +
      '<div class="grid grid--2">' + rules + balancesCard + '</div>';
  }

  /* ==========================================================================
     PAINEL ADM
     ========================================================================== */
  function viewAdm(S) {
    var tab = S.admTab || 'overview';
    var logsAdmin = (S.adminData && S.adminData.logs) || [];
    var deletedOrderIds = {};
    (S.storeOrdersDeleted || []).forEach(function (id) { deletedOrderIds[String(id)] = true; });
    var ordersAdmin = (Array.isArray(S.storeOrders) ? S.storeOrders : []).filter(function (o) {
      return o && !deletedOrderIds[String(o.id || '')];
    });
    var pendingOrders = ordersAdmin.filter(function (o) { return o && o.status !== 'delivered'; });
    var deliveredOrders = ordersAdmin.filter(function (o) { return o && o.status === 'delivered'; });
    var pendingPrintsAll = (S.matchPrints || []).filter(function (m) { return m && m.status === 'pending'; });
    var liveLogs = [];
    var seenLogs = {};
    (S.siteLogs || []).concat(logsAdmin).forEach(function (l) {
      if (!l || !l.text) return;
      var lk = l.id ? 'id:' + l.id : 't:' + (l.time || '') + '|' + l.text;
      if (seenLogs[lk]) return;
      seenLogs[lk] = true;
      liveLogs.push(l);
    });
    liveLogs.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });

    var head = U.pageHead(
      icon('dashboard') + 'Administração',
      'Painel <em>ADM</em>',
      'Visão geral da plataforma, gestão de contas e conteúdo. Edite textos, prêmios, saldos, giros e regras — tudo é sincronizado e aparece na hora no site.',
      '<button class="btn btn--secondary" type="button" data-action="adm-export">' + icon('download') + 'Exportar relatório</button>' + U.badge('Acesso total', 'gold', 'shield-check')
    );

    /* ---------- Estatísticas ao vivo (calculadas a partir das contas) ---------- */
    var countRole = function (role) { return D.members.filter(function (m) { return m.role === role; }).length; };
    var nMaster = countRole('Master'), nAux = countRole('Auxiliar'), nMembro = countRole('Membro');
    var sumKey = function (key) { return D.members.reduce(function (acc, m) { return acc + (Number(m[key]) || 0); }, 0); };
    var totalFg = Math.round(sumKey('fg') * 100) / 100;
    var totalMatches = sumKey('matches');
    var totalWins = sumKey('wins');
    var totalPoints = sumKey('points');
    var totalBonusSpins = sumKey('bonusSpins');

    var admStatList = [
      { icon: 'users', label: 'Contas criadas', value: U.fmt(D.members.length), delta: U.fmt(nMembro) + ' membros', tone: 'neon' },
      { icon: 'gamepad', label: 'Partidas registradas', value: U.fmt(totalMatches), delta: U.fmt(totalWins) + ' vitórias', tone: 'neon' },
      { icon: 'coins', label: 'FG nas contas', value: U.fmt(totalFg), delta: nMaster + ' master • ' + nAux + ' aux.', tone: 'gold' },
      { icon: 'medal', label: 'Pontos no ranking', value: U.fmt(totalPoints), delta: 'média de ' + U.fmt(Math.round(totalPoints / Math.max(1, D.members.length))), tone: 'gold' }
    ];

    var stats = '<div class="stat-tiles stat-tiles--adm anim-in" style="--i:1">' + admStatList.map(function (s) {
      var gold = s.tone === 'gold';
      return '<div class="stat-tile adm-stat' + (gold ? ' stat-tile--gold' : '') + '">' +
        '<span class="stat-tile__icon">' + icon(s.icon) + '</span>' +
        '<span class="stat-tile__body"><span class="stat-tile__value">' + esc(s.value) + '</span>' +
        '<span class="stat-tile__label">' + esc(s.label) + '</span>' +
        '<span class="delta-up stat-tile__delta">' + icon('trending-up') + esc(s.delta) + '</span></span>' +
      '</div>';
    }).join('') + '</div>';

    var tabs = [
      { id: 'overview', label: 'Visão geral', icon: 'dashboard' },
      { id: 'orders', label: 'Entregas' + (pendingOrders.length ? ' (' + pendingOrders.length + ')' : ''), icon: 'send' },
      { id: 'members', label: 'Membros & saldos', icon: 'wallet' },
      { id: 'users', label: 'Usuários', icon: 'users' },
      { id: 'store', label: 'Loja', icon: 'bag' },
      { id: 'matches', label: 'Partidas' + (pendingPrintsAll.length ? ' (' + pendingPrintsAll.length + ')' : ''), icon: 'scan' },
      { id: 'draws', label: 'Sorteios', icon: 'ticket' },
      { id: 'bingo', label: 'Bingo', icon: 'bingo' },
      { id: 'awards', label: 'Premiações', icon: 'gift' },
      { id: 'season', label: 'Temporada & roleta', icon: 'trophy' },
      { id: 'achievements', label: 'Conquistas', icon: 'medal' },
      { id: 'players', label: 'Jogadores', icon: 'user' },
      { id: 'logs', label: 'Logs', icon: 'file-text' }
    ];
    var admNav = '<div class="adm-nav anim-in" style="--i:2" role="tablist" aria-label="Seções do painel ADM">' + tabs.map(function (t) {
      return '<button class="chip' + (tab === t.id ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (tab === t.id) + '" data-action="adm-tab" data-tab="' + t.id + '">' + icon(t.icon) + t.label + '</button>';
    }).join('') + '</div>';

    /* ---------- Helpers de listagem / ações ---------- */
    var memberActions = function (nick) {
      return '<div class="adm-actions">' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="view-user" data-nick="' + esc(nick) + '" title="Ver detalhes da conta">' + icon('eye') + 'Ver</button>' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="edit-member" data-nick="' + esc(nick) + '" title="Editar conta">' + icon('settings') + 'Editar</button>' +
        '<button class="btn btn--gold btn--sm" type="button" data-action="add-fg" data-nick="' + esc(nick) + '" title="Adicionar FG">' + icon('plus') + 'FG</button>' +
        '<button class="btn btn--primary btn--sm" type="button" data-action="add-spins" data-nick="' + esc(nick) + '" title="Adicionar giros bônus">' + icon('plus') + 'Giros</button>' +
        '<button class="btn btn--ghost btn--sm" type="button" data-action="delete-member" data-nick="' + esc(nick) + '" title="Excluir conta">' + icon('trash') + 'Excluir</button>' +
      '</div>';
    };

    var patenteCell = function (u) {
      var pbPat = u && u.pbRank ? U.pbPatentInfo(u.pbRank) : null;
      if (pbPat) return '<span title="' + esc(pbPat.name) + '">' + esc(pbPat.name) + '</span>';
      if (!u.patente) return '<span class="muted">—</span>';
      return '<span title="' + esc(U.patenteFull(u.patente)) + '">' + esc(U.patenteName(u.patente)) + '</span>';
    };

    var statusTone = function (status) {
      return status === 'Aprovada' ? 'online' : (status === 'Pendente' ? 'gold' : 'muted');
    };
    var roleTone = function (role) {
      return role === 'Master' ? 'gold' : (role === 'Auxiliar' ? 'online' : (role === 'Banido' ? 'banned' : 'muted'));
    };
    var admMeta = function (label, value) {
      return '<span class="adm-mrow__meta"><b>' + esc(label) + '</b> ' + value + '</span>';
    };
    /* Linha compacta de membro para as listas do ADM (sem tabela larga/espalhada). */
    var admMemberRow = function (u, opts) {
      opts = opts || {};
      var meta = [];
      if (opts.entry !== false) meta.push(admMeta('Entrada', esc(U.dateTime(u.createdAt))));
      if (opts.patente !== false) meta.push(admMeta('Patente', patenteCell(u)));
      if (opts.pbOfficial && Number(u.pbXp) > 0) meta.push(admMeta('PB oficial', (u.pbOfficialRank ? esc(u.pbOfficialRank) + ' • ' : '') + U.fmt(u.pbXp) + ' XP'));
      if (opts.fg) meta.push(admMeta('FG', '<span class="fg-value">' + U.fmt(u.fg) + '<span class="fg-mark" aria-hidden="true">FG</span></span>'));
      if (opts.spins) meta.push(admMeta('Giros bônus', '<strong class="gold-value">' + U.fmt(u.bonusSpins) + '</strong>'));
      var avatarTone = u.tone || (u.role === 'Master' ? 'gold' : 'green');
      var initial = u.initials || String(u.nick || '?').slice(0, 2).toUpperCase();
      var statusHtml = u.status ? U.badge(u.status, statusTone(u.status), u.status === 'Aprovada' ? 'check' : 'clock') : '';
      return '<div class="adm-mrow">' +
        '<div class="adm-mrow__main">' +
          U.avatar(initial, avatarTone, { size: 38, photo: u.photo || null, cls: 'adm-mrow__avatar' }) +
          '<div class="adm-mrow__info">' +
            '<div class="adm-mrow__line1">' +
              U.memberPrefixIcons(u, { size: 18 }) +
              '<button class="adm-mrow__nick" type="button" data-action="view-user" data-nick="' + esc(u.nick) + '" title="Ver detalhes de ' + esc(u.nick) + '">' + esc(u.nick) + '</button>' +
              U.badge(u.role || 'Membro', roleTone(u.role)) +
              statusHtml +
              (u.pbClanLeft ? U.badge('Saiu do clã', 'muted', 'log-out') : (u.pbNewMember ? U.badge('Novo no clã', 'online', 'plus') : '')) +
            '</div>' +
            (meta.length ? '<div class="adm-mrow__meta-line">' + meta.join('<span class="adm-mrow__dot">•</span>') + '</div>' : '') +
          '</div>' +
        '</div>' +
        (opts.actions === false ? '' : '<div class="adm-mrow__actions">' + memberActions(u.nick) + '</div>') +
      '</div>';
    };

    /* ---------- Ações reutilizáveis das listas do editor ADM ---------- */
    var rowActions = function (kind, attr, val, active) {
      var off = active === false;
      var v = esc(String(val));
      return '<div class="adm-actions">' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="toggle-' + kind + '" ' + attr + '="' + v + '" title="' + (off ? 'Ativar' : 'Desativar') + '">' + icon(off ? 'unlock' : 'lock') + (off ? 'Ativar' : 'Desativar') + '</button>' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="edit-' + kind + '" ' + attr + '="' + v + '" title="Editar">' + icon('settings') + 'Editar</button>' +
        '<button class="btn btn--ghost btn--sm" type="button" data-action="delete-' + kind + '" ' + attr + '="' + v + '" title="Remover">' + icon('trash') + 'Remover</button>' +
      '</div>';
    };
    var removedCount = function (kind) {
      var A = S.adminData || {};
      var ov = kind === 'product' ? (A.products || {})
        : kind === 'draw' ? (A.draws || {})
        : kind === 'premium' ? (A.premiumPrizes || {})
        : kind === 'tier' ? (A.seasonTiers || {})
        : (A.achievements || {});
      return Object.keys(ov).filter(function (k) { return ov[k] && ov[k]._deleted; }).length;
    };
    var removedBtn = function (kind) {
      var n = removedCount(kind);
      return n ? '<button class="btn btn--ghost btn--sm" type="button" data-action="restore-removed" data-kind="' + kind + '" title="Restaurar itens removidos">' + icon('rotate-ccw') + 'Restaurar removidos (' + n + ')</button>' : '';
    };
    var offBadge = function (off) {
      return U.badge(off ? 'Inativo' : 'Ativo', off ? 'live' : 'online', off ? 'lock' : 'check');
    };
    var searchField = function (scope, placeholder) {
      return '<div class="field" style="margin-bottom:10px"><input class="input" type="search" data-table-search="' + scope + '" placeholder="' + esc(placeholder || 'Pesquisar...') + '"></div>';
    };

    var usersTable = function (list, withActions) {
      return list.map(function (u) {
        return admMemberRow(u, { entry: true, patente: true, fg: true, spins: false, actions: withActions, pbOfficial: true });
      }).join('');
    };

    var content = '';

    if (tab === 'orders') {
      var fmtStamp = function (ts) {
        if (!ts) return '—';
        try { return new Date(Number(ts)).toLocaleString('pt-BR'); } catch (eStamp) { return String(ts); }
      };
      var orderRow = function (o) {
        var isCash = o.category === 'pbcash';
        var delivered = o.status === 'delivered';
        var prizeLabel = isCash ? 'PIX' : 'KEY REETFPS';
        return '<div class="adm-edit-row" style="align-items:flex-start">' +
          '<span class="shortcut__icon' + (isCash ? ' shortcut__icon--gold' : '') + '">' + icon(isCash ? 'coins' : 'zap') + '</span>' +
          '<div class="adm-edit-row__body">' +
            '<div class="adm-edit-row__title"><span>' + esc(o.name) + '</span>' + U.badge(o.catLabel || (isCash ? 'PB Cash' : 'REETFPS'), isCash ? 'gold' : 'online') + U.badge(delivered ? 'Entregue' : 'Aguardando entrega', delivered ? 'online' : 'gold', delivered ? 'check' : 'clock') + '</div>' +
            '<div class="adm-edit-row__sub">Comprador: <strong>' + esc(o.buyer || '—') + '</strong> • ' + U.fmt(o.price || 0) + ' FG • ' + esc(fmtStamp(o.at)) + ' • Pedido ' + esc(o.id) + '</div>' +
            (isCash && o.pixKey
              ? '<div class="adm-edit-row__desc">Chave PIX informada pelo membro: <code style="word-break:break-all">' + esc(o.pixKey) + '</code> <button class="btn btn--secondary btn--sm" type="button" data-action="copy-text" data-text="' + esc(o.pixKey) + '">' + icon('copy') + 'Copiar</button></div>'
              : '') +
            (delivered
              ? '<div class="notice" style="margin-top:8px">' + icon('check-circle') + '<span>Prêmio enviado por <strong>' + esc(o.deliveredBy || 'ADM') + '</strong> em ' + esc(fmtStamp(o.deliveredAt)) + ': <code style="word-break:break-all;user-select:all">' + esc(o.prize || '') + '</code> <button class="btn btn--secondary btn--sm" type="button" data-action="copy-text" data-text="' + esc(o.prize || '') + '">' + icon('copy') + 'Copiar</button></span></div>'
              : '<form id="deliverOrderForm-' + esc(o.id) + '" data-admin-form="deliverorder" data-id="' + esc(o.id) + '" novalidate style="margin-top:8px">' +
                  '<div class="field"><label class="field__label" for="deliverPrize-' + esc(o.id) + '">' + (isCash ? 'PIX do prêmio (PB Cash)' : 'KEY REETFPS do prêmio') + '</label>' +
                  '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">' +
                    '<input class="input" id="deliverPrize-' + esc(o.id) + '" name="prize" type="text" maxlength="500" required placeholder="' + (isCash ? 'Cole aqui o PIX/ID da transferência' : 'Cole aqui a KEY REETFPS') + '" style="flex:1;min-width:220px" autocomplete="off">' +
                    '<button class="btn btn--gold btn--sm" type="submit">' + icon('send') + 'Enviar prêmio</button>' +
                  '</div></div>' +
                '</form>') +
          '</div>' +
          '<span class="adm-edit-row__end"><button class="btn btn--ghost btn--sm" type="button" data-action="delete-order" data-id="' + esc(o.id) + '" title="Excluir este pedido">' + icon('trash') + 'Excluir</button></span>' +
        '</div>';
      };

      var grantMemberOpts = D.members.slice().sort(function (a, b) {
        return String(a.nick).localeCompare(String(b.nick), 'pt-BR');
      }).map(function (m) {
        return '<option value="' + esc(m.nick) + '">' + esc(m.nick) + ' • ' + esc(m.role) + '</option>';
      }).join('');
      var petsOnAdm = D.petsEnabled !== false;
      var grantPetOpts = Object.keys(D.pets || {}).map(function (id) {
        return '<option value="' + esc(id) + '">' + esc(D.pets[id].name || id) + '</option>';
      }).join('');
      var prizeGrantCard =
        '<article class="card card--gold anim-in" style="--i:3">' +
          cardHead('Adicionar prêmio à conta do membro', 'gift', { right: U.badge('FG • giros • REETFPS • PB Cash' + (petsOnAdm ? ' • mascotes' : ''), 'gold', 'gift') }) +
          '<form id="adminGrantPrizeForm" data-admin-form="grantprize" novalidate>' +
            '<div class="form-grid">' +
              fld('Membro que receberá o prêmio', '<select class="select" id="gpNick" name="nick" required><option value="">Selecione o membro...</option>' + grantMemberOpts + '</select>', { id: 'gpNick' }) +
              fld('Tipo de prêmio', '<select class="select" id="gpType" name="prizeType" data-grant-type>' +
                '<option value="fg">FANATIC Gold (FG)</option>' +
                '<option value="spins">Giros bônus na Roleta</option>' +
                '<option value="reet">REETFPS</option>' +
                '<option value="cash">PB Cash</option>' +
                (petsOnAdm ? '<option value="mascot">Mascote 3D</option>' : '') +
                '<option value="other">Outro prêmio</option>' +
              '</select>', { id: 'gpType' }) +
              fld('Quantidade / valor', '<input class="input" id="gpQty" name="qty" type="number" min="0" step="0.25" inputmode="decimal" value="1">', { id: 'gpQty' }) +
              (petsOnAdm ? fld('Mascote (quando o tipo for Mascote 3D)', '<select class="select" id="gpPet" name="petId">' + grantPetOpts + '</select>', { id: 'gpPet', style: 'display:none', attr: ' data-grant-pet' }) : '') +
              fld('Descrição / observação (opcional)', '<input class="input" id="gpNote" name="note" type="text" maxlength="120" placeholder="Ex.: REETFPS 1 dia, KEY/PIX, motivo do prêmio...">', { full: true, id: 'gpNote' }) +
            '</div>' +
            '<div class="notice" style="margin-top:12px">' + icon('info') + '<span><strong>FG</strong> e <strong>giros bônus</strong>' + (petsOnAdm ? ' e <strong>mascotes 3D</strong>' : '') + ' entram automaticamente na conta do membro' + (petsOnAdm ? ' (o mascote já sai equipado)' : '') + '. <strong>REETFPS</strong>, <strong>PB Cash</strong> e <strong>outros prêmios</strong> ficam registrados em <strong>Meus prêmios</strong> do membro para entrega manual. O crédito aparece quando o membro estiver com o site aberto ou entrar nele.</span></div>' +
            '<div class="adm-form-actions"><button class="btn btn--gold btn--sm" type="submit">' + icon('gift') + 'Adicionar à conta do membro</button></div>' +
          '</form>' +
        '</article>';
      content =
        prizeGrantCard +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Entregas pendentes', 'send', { right: U.badge(pendingOrders.length + ' pendente' + (pendingOrders.length === 1 ? '' : 's'), pendingOrders.length ? 'gold' : 'online', pendingOrders.length ? 'clock' : 'check') }) +
          (pendingOrders.length
            ? '<div class="adm-edit-list">' + pendingOrders.map(orderRow).join('') + '</div>'
            : '<div class="empty">' + icon('check-circle') + '<strong>Nenhuma entrega pendente</strong><span>Compras de REETFPS e PB Cash aparecem aqui para envio manual de KEY ou PIX.</span></div>') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Compras de <strong>REETFPS</strong> recebem a <strong>KEY REETFPS</strong>; compras de <strong>PB Cash</strong> recebem o <strong>PIX</strong> na chave informada pelo membro. Ao enviar, o prêmio aparece em <strong>Meus prêmios</strong> e o membro é notificado.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:5">' +
          cardHead('Entregas concluídas', 'history', { right: U.badge(deliveredOrders.length + ' entregue' + (deliveredOrders.length === 1 ? '' : 's'), 'muted') }) +
          (deliveredOrders.length
            ? '<div class="adm-edit-list">' + deliveredOrders.map(orderRow).join('') + '</div>'
            : '<div class="empty">' + icon('history') + '<strong>Nenhuma entrega concluída ainda</strong><span>As KEYs e PIX enviados ficam registrados aqui e nos logs.</span></div>') +
        '</article>' +
        (function () {
          var prizeIcons = { fg: 'coins', spins: 'wheel', reet: 'zap', cash: 'coins', mascot: 'paw', other: 'gift' };
          var recent = [];
          Object.keys((S.adminData && S.adminData.members) || {}).forEach(function (k) {
            var ov = S.adminData.members[k];
            if (!ov || !Array.isArray(ov.prizeQueue)) return;
            ov.prizeQueue.forEach(function (g) {
              if (g && typeof g === 'object') recent.push(Object.assign({ _nick: ov.nick || k }, g));
            });
          });
          recent.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
          recent = recent.slice(0, 12);
          return '<article class="card anim-in" style="--i:6">' +
            cardHead('Prêmios enviados pelo ADM', 'gift', { right: U.badge(recent.length ? recent.length + ' recente' + (recent.length === 1 ? '' : 's') : 'Nenhum ainda', recent.length ? 'gold' : 'muted', 'gift') }) +
            (recent.length
              ? '<div class="adm-edit-list">' + recent.map(function (g) {
                  var auto = g.type === 'fg' || g.type === 'spins' || g.type === 'mascot';
                  return '<div class="adm-edit-row">' +
                    '<span class="shortcut__icon' + (auto ? '' : ' shortcut__icon--gold') + '">' + icon(prizeIcons[g.type] || 'gift') + '</span>' +
                    '<div class="adm-edit-row__body">' +
                      '<div class="adm-edit-row__title"><span>' + esc(g._nick || '—') + '</span> ' + U.badge(auto ? 'Na conta do membro' : 'Entrega manual', auto ? 'online' : 'gold', auto ? 'check' : 'clock') + '</div>' +
                      '<div class="adm-edit-row__sub">' + esc(g.label || g.type || 'Prêmio') + (g.note ? ' • ' + esc(g.note) : '') + '</div>' +
                      '<div class="adm-edit-row__desc">' + esc(g.source || 'Premiação do ADM') + (g.by ? ' por ' + esc(g.by) : '') + ' • ' + esc(U.timeAgo(g.at)) + '</div>' +
                    '</div>' +
                  '</div>';
                }).join('') + '</div>'
              : '<div class="empty">' + icon('gift') + '<strong>Nenhum prêmio enviado ainda</strong><span>Use o formulário acima para adicionar FG, giros, REETFPS, PB Cash ou mascotes à conta de um membro.</span></div>') +
            '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>FG, giros bônus e mascotes entram automaticamente na conta do membro quando ele abre o site. REETFPS, PB Cash e outros prêmios ficam em <strong>Meus prêmios</strong> do membro para você entregar manualmente.</span></div>' +
          '</article>';
        })();
    } else if (tab === 'users') {
      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Contas cadastradas', 'users', { right: U.badge(D.members.length + ' contas • ' + nMembro + ' membros • ' + nAux + ' auxiliares' + (nMaster ? ' • ' + nMaster + ' master' : ''), 'muted') }) +
          searchField('users', 'Pesquisar conta por nick, cargo ou status...') +
          '<div class="adm-mrow-list" data-table-scope="users">' + usersTable(D.members, true) + '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Use <strong>FG</strong> ou <strong>Giros</strong> para creditar rapidamente, ou <strong>Editar</strong> para alterar cargo, status, patente e estatísticas. A conta logada recebe o saldo/giros direto no próprio saldo; os demais membros recebem o crédito na conta quando abrirem o site (fila de prêmios). Na aba <strong>Entregas</strong> você também adiciona REETFPS, PB Cash e mascotes 3D.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Top membros do ranking', 'medal', { link: { label: 'Ver temporada', href: '#/temporada' } }) +
          U.rankingTable(D.ranking.slice(0, 10), { compact: false }) +
        '</article>';
    } else if (tab === 'members') {
      var balQ = String((S.admSearch || {}).members || '').toLowerCase();
      var balList = D.members.filter(function (m) { return !balQ || (m.nick + ' ' + m.role).toLowerCase().indexOf(balQ) !== -1; });
      var BAL_PER = 10;
      var balPages = Math.max(1, Math.ceil(balList.length / BAL_PER));
      var balPage = Math.min(Math.max(0, Number(S.admMembersPage) || 0), balPages - 1);
      var balanceRows = balList.slice(balPage * BAL_PER, balPage * BAL_PER + BAL_PER).map(function (m) {
        return admMemberRow(m, { entry: false, patente: false, fg: true, spins: true, actions: true });
      }).join('');
      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Saldos e giros dos membros', 'wallet', { right: U.badge(U.fmt(totalFg) + ' FG no total • ' + U.fmt(totalBonusSpins) + ' giros bônus', 'gold', 'coins') }) +
          '<div class="field" style="margin-bottom:10px"><input class="input" type="search" data-list-search="members" value="' + esc((S.admSearch || {}).members || '') + '" placeholder="Pesquisar membro por nick ou cargo..."></div>' +
          '<div class="adm-mrow-list" data-table-scope="members">' + balanceRows + '</div>' +
          '<div class="draw-pager">' +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-members-page" data-page="' + (balPage - 1) + '"' + (balPage <= 0 ? ' disabled' : '') + '>‹ Anterior</button>' +
            '<span class="txt-sm muted">Página ' + (balPage + 1) + ' de ' + balPages + ' • ' + balList.length + ' membro' + (balList.length === 1 ? '' : 's') + (balQ ? ' encontrados' : '') + '</span>' +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-members-page" data-page="' + (balPage + 1) + '"' + (balPage >= balPages - 1 ? ' disabled' : '') + '>Próxima ›</button>' +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span><strong>+ FG</strong> credita FG na conta do membro (registrado em Meus prêmios). <strong>+ Giros</strong> adiciona giros bônus usados primeiro na Roleta. O crédito em outro membro entra quando ele abrir o site ou no próximo poll. Para definir valores exatos, use <strong>Editar</strong>.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Carteiras de distribuição', 'life-buoy', { right: U.badge('Auxiliares e Master • renova a cada 30 dias', 'gold', 'clock') }) +
          '<div class="field" style="margin-bottom:10px"><input class="input" type="search" data-list-search="wallets" value="' + esc((S.admSearch || {}).wallets || '') + '" placeholder="Pesquisar auxiliar..."></div>' +
          '<div class="adm-mrow-list" data-table-scope="wallets">' + D.members.filter(function (a) {
            var wq = String((S.admSearch || {}).wallets || '').toLowerCase();
            return (a.role === 'Auxiliar' || a.role === 'Master') && (!wq || String(a.nick).toLowerCase().indexOf(wq) !== -1);
          }).map(function (a) {
            var w = (S.auxWallets || {})[a.nick] || { fg: 100, spins: 100, at: Date.now() };
            var grants = (S.auxGrants || []).filter(function (g) { return g.from === a.nick; });
            var totalFg = grants.reduce(function (acc, g) { return acc + (Number(g.fg) || 0); }, 0);
            var totalSpins = grants.reduce(function (acc, g) { return acc + (Number(g.spins) || 0); }, 0);
            return '<div class="adm-mrow">' +
              '<div class="adm-mrow__main">' +
                U.avatar(a.initials || String(a.nick).slice(0, 2).toUpperCase(), a.tone || (a.role === 'Master' ? 'gold' : 'green'), { size: 38, photo: a.photo || null, cls: 'adm-mrow__avatar' }) +
                '<div class="adm-mrow__info">' +
                  '<div class="adm-mrow__line1">' + U.memberPrefixIcons(a, { size: 18 }) + '<span class="adm-mrow__nick adm-mrow__nick--static">' + esc(a.nick) + '</span>' + U.badge(a.role, roleTone(a.role)) + '</div>' +
                  '<div class="adm-mrow__meta-line">' +
                    admMeta('Carteira', '<strong class="gold-value">' + U.fmt(w.fg) + ' FG</strong> • ' + U.fmt(w.spins) + ' giros') +
                    admMeta('Recarga', esc(U.timeAgo(w.at))) +
                    admMeta('Distribuído', U.fmt(totalFg) + ' FG • ' + U.fmt(totalSpins) + ' giros') +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="adm-mrow__actions"><button class="btn btn--gold btn--sm" type="button" data-action="aux-wallet-add" data-nick="' + esc(a.nick) + '">' + icon('plus') + 'Saldo</button></div>' +
            '</div>';
          }).join('') + '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('shield-check') + '<span>Cada auxiliar recebe 100 FG + 100 giros e mais 100 de cada a cada 30 dias. Use <strong>Saldo</strong> para creditar a carteira dele. Todo envio aos membros recrutados aparece em <strong>Logs</strong>.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:5">' +
          cardHead('Premiação para membros', 'gift', { right: U.badge('FG • giros • itens', 'gold', 'gift') }) +
          '<form id="adminPrizeForm" data-admin-form="prizedist" novalidate>' +
            '<div class="adm-subhead">Escolha um ou vários membros</div>' +
            '<div class="bingo-members">' + D.members.map(function (m) {
              return '<label class="bingo-member"><input type="checkbox" name="target" value="' + esc(m.nick) + '"> <span>' + esc(m.nick) + '</span></label>';
            }).join('') + '</div>' +
            '<div class="form-grid" style="margin-top:12px">' +
              fld('FG por membro', '<input class="input" id="pdFg" name="fg" type="number" min="0" step="0.25" inputmode="decimal" value="0">', { id: 'pdFg' }) +
              fld('Giros por membro', '<input class="input" id="pdSpins" name="spins" type="number" min="0" step="1" inputmode="numeric" value="0">', { id: 'pdSpins' }) +
              fld('Outro item (opcional)', '<input class="input" id="pdItem" name="item" type="text" maxlength="60" placeholder="Ex.: REETFPS 1 dia, skin...">', { full: true, id: 'pdItem' }) +
            '</div>' +
            '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Os valores são somados ao saldo de cada membro selecionado e ficam registrados no log do ADM.</span></div>' +
            '<div class="adm-form-actions"><button class="btn btn--gold btn--sm" type="submit">' + icon('gift') + 'Distribuir premiação</button></div>' +
          '</form>' +
        '</article>';
    } else if (tab === 'players') {
      var players = D.players || [];
      var nApproved = players.filter(function (p) { return p.origin === 'CONTA_APROVADA'; }).length;
      var nHistory = players.filter(function (p) { return p.origin === 'SEM_CONTA_HISTORICO'; }).length;
      var nCatalog = players.filter(function (p) { return p.origin === 'SEM_CONTA_CATALOGO'; }).length;
      var nLinked = players.filter(function (p) { return p.account; }).length;
      var originBadge = function (o) {
        if (o === 'CONTA_APROVADA') return U.badge('Conta aprovada', 'online', 'check-circle');
        if (o === 'SEM_CONTA_HISTORICO') return U.badge('Sem conta • histórico', 'gold', 'history');
        return U.badge('Sem conta • catálogo', 'muted', 'file-text');
      };
      var playerRows = players.slice().sort(function (a, b) {
        return ((b.member ? 1 : 0) - (a.member ? 1 : 0)) || String(a.nick).localeCompare(String(b.nick), 'pt-BR');
      }).map(function (p) {
        var searchText = [p.nick, p.originalNick, p.key, (p.aliases || []).join(' ')].join(' ').toLowerCase();
        return '<tr data-player-row data-search="' + esc(searchText) + '">' +
          '<td><div class="cell-user">' + U.avatar(p.nick.slice(0, 2).toUpperCase(), p.member ? p.member.tone : 'green', { size: 28, photo: p.member ? p.member.photo : null }) +
            '<div class="cell-user__meta"><span class="cell-user__name">' + esc(p.nick) + '</span><span class="cell-user__tag">' + esc(p.id) + '</span></div></div></td>' +
          '<td class="hide-sm"><span class="txt-xs muted" style="font-family:var(--f-alt);letter-spacing:.03em">' + esc(p.key) + '</span></td>' +
          '<td>' + originBadge(p.origin) + '</td>' +
          '<td>' + (p.account ? U.badge('Conta: ' + p.account, 'gold', 'user') : U.badge('Sem conta', 'muted', 'user')) + '</td>' +
          '<td class="hide-md txt-sm muted">' + (p.aliases && p.aliases.length ? esc(p.aliases.join(', ')) : '—') + '</td>' +
          '<td class="t-right">' + (p.account
            ? '<button class="btn btn--secondary btn--sm" type="button" data-action="edit-member" data-nick="' + esc(p.account) + '">' + icon('settings') + 'Conta</button>'
            : '<button class="btn btn--secondary btn--sm" type="button" data-action="rename-player" data-id="' + esc(p.id) + '">' + icon('hash') + 'Trocar nick</button>') + '</td>' +
        '</tr>';
      }).join('');

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Catálogo de jogadores', 'user', { right: U.badge(players.length + ' jogadores • ' + nLinked + ' com conta', 'gold', 'users') }) +
          '<div class="stat-tiles stat-tiles--mini stat-tiles--4" style="margin-bottom:12px">' +
            U.statTile('users', U.fmt(players.length), 'Jogadores') +
            U.statTile('check-circle', U.fmt(nApproved), 'Conta aprovada', { gold: true }) +
            U.statTile('history', U.fmt(nHistory), 'Sem conta • histórico') +
            U.statTile('file-text', U.fmt(nCatalog), 'Sem conta • catálogo', { gold: true }) +
          '</div>' +
          '<div class="field" style="margin-bottom:10px"><input class="input" type="search" data-player-search placeholder="Buscar por nick, alias ou chave interna (ex.: maiafntc)..."></div>' +
          '<div class="table-wrap"><table class="table">' +
            '<thead><tr><th>Jogador</th><th class="hide-sm">Chave interna</th><th>Origem</th><th>Conta</th><th class="hide-md">Aliases</th><th class="t-right">Ação</th></tr></thead>' +
            '<tbody>' + playerRows + '</tbody>' +
          '</table></div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>O <strong>nick exibido</strong> mantém a grafia exata da origem; a <strong>chave interna</strong> (NFKC + minúsculas) serve só para busca e é única. Um jogador pode existir sem conta de acesso: ele continua no ranking. Digitar um nick não comprova identidade.</span></div>' +
        '</article>';
    } else if (tab === 'matches') {
      var prints = (S.matchPrints || []).slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      var pending = prints.filter(function (m) { return m.status === 'pending'; });
      var processing = prints.filter(function (m) { return m.status === 'processing'; });
      var approvedCount = prints.filter(function (m) { return m.status === 'approved'; }).length;
      var rejectedCount = prints.filter(function (m) { return m.status === 'rejected'; }).length;

      var pendPerPage = 10;
      var pendTotalPages = Math.max(1, Math.ceil(pending.length / pendPerPage));
      var pendPage = Math.min(Math.max(0, Number(S.admPrintPendingPage) || 0), pendTotalPages - 1);
      var pendItems = pending.slice(pendPage * pendPerPage, pendPage * pendPerPage + pendPerPage);
      var pendingList = '<div class="print-list">' + pendItems.map(function (m) { return printRowHtml(m, true); }).join('') +
        (pending.length ? '' : '<div class="empty">' + icon('check-circle') + '<strong>Nenhuma partida aguardando conferência</strong><span>Prints aprovados automaticamente não precisam de revisão.</span></div>') + '</div>' +
        (pending.length > pendPerPage
          ? '<div class="draw-pager">' +
              '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-print-pending-page" data-page="' + (pendPage - 1) + '"' + (pendPage <= 0 ? ' disabled' : '') + '>‹ Anterior</button>' +
              '<span class="txt-sm muted">Página ' + (pendPage + 1) + ' de ' + pendTotalPages + ' • ' + pending.length + ' pendentes</span>' +
              '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-print-pending-page" data-page="' + (pendPage + 1) + '"' + (pendPage >= pendTotalPages - 1 ? ' disabled' : '') + '>Próxima ›</button>' +
            '</div>'
          : '');

      var allPrints = prints.filter(function (m) { return m.status !== 'pending'; });
      var perPage = 10;
      var totalPages = Math.max(1, Math.ceil(allPrints.length / perPage));
      var printPage = Math.min(Math.max(0, Number(S.admPrintPage) || 0), totalPages - 1);
      var pageItems = allPrints.slice(printPage * perPage, printPage * perPage + perPage);
      var allList = '<div class="print-list">' + pageItems.map(function (m) { return printRowHtml(m, true); }).join('') +
        (prints.length ? '' : '<div class="empty">' + icon('image') + '<strong>Nenhum print recebido ainda</strong><span>Os membros enviam pela página da Temporada.</span></div>') + '</div>' +
        (allPrints.length > perPage
          ? '<div class="draw-pager">' +
              '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-print-page" data-page="' + (printPage - 1) + '"' + (printPage <= 0 ? ' disabled' : '') + '>‹ Anterior</button>' +
              '<span class="txt-sm muted">Página ' + (printPage + 1) + ' de ' + totalPages + ' • ' + allPrints.length + ' envios</span>' +
              '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-print-page" data-page="' + (printPage + 1) + '"' + (printPage >= totalPages - 1 ? ' disabled' : '') + '>Próxima ›</button>' +
            '</div>'
          : '');

      /* Tabela de pontos por colocação (editável) + regras de FG */
      var mp = D.matchPoints || { lossPoint: 1, win: {} };
      var mf = D.matchFg || { first: 0.25, others: 0.25, loss: 0, windowMin: 60 };
      var posHead = '<div class="points-table-edit__head">Colocação</div>' +
        [1, 2, 3, 4, 5, 6, 7, 8].map(function (p) { return '<div class="points-table-edit__head">' + p + 'º</div>'; }).join('');
      var rulesRows = [1, 2, 3, 4, 5, 6, 7, 8].map(function (size) {
        var arr = (mp.win && mp.win[size]) || [];
        var cells = [1, 2, 3, 4, 5, 6, 7, 8].map(function (pos) {
          if (pos > size) return '<div class="points-table-edit__head" style="color:#3A3A3A">—</div>';
          var val = arr[pos - 1] != null ? arr[pos - 1] : 0;
          return '<input class="input" type="number" min="0" max="99" step="1" inputmode="numeric" name="w' + size + 'p' + pos + '" value="' + val + '" required aria-label="' + size + ' jogadores, ' + pos + 'º lugar">';
        }).join('');
        return '<div class="points-table-edit__row">' +
          '<span class="points-table-edit__size">' + size + 'x' + size + '</span>' +
          cells +
        '</div>';
      }).join('');

      var rulesForm =
        '<form id="adminMatchRulesForm" data-admin-form="matchrules" novalidate>' +
          '<div class="points-table-edit">' +
            '<div class="points-table-edit__row" style="border-bottom:1px solid rgba(37,37,37,.8)">' + posHead + '</div>' +
            rulesRows +
          '</div>' +
          '<div class="adm-subhead">Derrota e FANATIC GOLD</div>' +
          '<div class="form-grid">' +
            fld('Ponto por derrota (cada jogador elegível)', '<input class="input" id="mrLoss" name="lossPoint" type="number" min="0" max="99" step="1" inputmode="numeric" value="' + (mp.lossPoint != null ? mp.lossPoint : 1) + '" required>', { full: true, id: 'mrLoss' }) +
            fld('FG para o 1º lugar (vitória)', '<input class="input" id="mrFirst" name="fgFirst" type="number" min="0" step="0.05" inputmode="decimal" value="' + (mf.first != null ? mf.first : 1) + '" required>', { id: 'mrFirst' }) +
            fld('FG para o 2º ao 8º (vitória)', '<input class="input" id="mrOthers" name="fgOthers" type="number" min="0" step="0.05" inputmode="decimal" value="' + (mf.others != null ? mf.others : 0.25) + '" required>', { id: 'mrOthers' }) +
            fld('Prazo de resgate do FG (minutos)', '<input class="input" id="mrWindow" name="fgWindow" type="number" min="1" max="1440" step="1" inputmode="numeric" value="' + (mf.windowMin != null ? mf.windowMin : 60) + '" required>', { id: 'mrWindow' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>As regras valem para as <strong>próximas</strong> partidas: cada print aprovado guarda uma cópia da tabela usada, preservando o cálculo de partidas antigas. Derrota não dá FG e a cada <strong>25 vitórias</strong> o jogador recebe 1 giro automaticamente.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar regras de partidas</button></div>' +
        '</form>';

      var learn = S.learning || {};
      var aliasCount = Object.keys(learn.nickAliases || {}).length;
      var learnCard =
        '<article class="card anim-in" style="--i:7">' +
          cardHead('Base de aprendizado (referências verificadas)', 'cpu', { right: U.badge(approvedCount + ' verificadas', 'online', 'check-circle') }) +
          '<div class="kv-list">' +
            '<div class="kv-row"><span>Partidas verificadas</span><span>' + approvedCount + ' aprovadas • ' + rejectedCount + ' recusadas</span></div>' +
            '<div class="kv-row"><span>Correções de nick aprendidas</span><span>' + aliasCount + ' apelido' + (aliasCount === 1 ? '' : 's') + '</span></div>' +
            '<div class="kv-row"><span>Mapas de referência</span><span>' + U.fmt((D.pbMaps || []).length) + ' mapas conhecidos</span></div>' +
            '<div class="kv-row"><span>Em análise agora</span><span>' + processing.length + ' print' + (processing.length === 1 ? '' : 's') + '</span></div>' +
          '</div>' +
          (aliasCount
            ? '<div class="chips" style="margin-top:10px">' + Object.keys(learn.nickAliases).slice(0, 12).map(function (k) {
                return '<span class="chip">' + icon('user') + esc(k) + ' → ' + esc(learn.nickAliases[k]) + '</span>';
              }).join('') + '</div>'
            : '') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Cada correção confirmada pelo ADM vira referência: o leitor passa a reconhecer o nick, o mapa e o padrão do placar nas próximas leituras, reduzindo pendências.</span></div>' +
          (aliasCount ? '<div class="adm-form-actions"><button class="btn btn--ghost btn--sm" type="button" data-action="reset-learning">' + icon('trash') + 'Limpar apelidos aprendidos</button></div>' : '') +
        '</article>';

      /* ---------- IA FANATIC: motor próprio + arquivo de treino ---------- */
      var aiD = S.aiDataset || {};
      var aiLabels = aiD.labels || {};
      var aiDecisions = aiD.decisions || {};
      var aiWithImg = Number(aiD.withImage) || 0;
      var aiGoal = Number(aiD.goal) || 300;
      var aiPct = aiD.goalPct != null ? Number(aiD.goalPct) : Math.min(100, Math.round((aiWithImg / aiGoal) * 100));
      var aiAcc = (aiD.accuracy === null || aiD.accuracy === undefined) ? null : Number(aiD.accuracy);
      var aiRecent = Array.isArray(aiD.recent) ? aiD.recent : [];
      var aiVerdictName = function (dc) { return dc === 'approve' ? 'Aprovou' : (dc === 'reject' ? 'Recusou' : (dc === 'review' ? 'Revisar' : '—')); };
      var aiRecentHtml = aiRecent.length
        ? '<div class="table-wrap"><table class="table">' +
            '<thead><tr><th>Partida</th><th>Decisão da IA</th><th>Rótulo do ADM</th><th>Situação</th></tr></thead>' +
            '<tbody>' + aiRecent.map(function (r) {
              var okAi = (r.decision === 'approve' && r.label === 'aprovada') || (r.decision === 'reject' && r.label === 'recusada');
              var sit = r.decision
                ? (okAi ? U.badge('Bateu', 'online', 'check')
                  : (r.label === 'corrigida' ? U.badge('Corrigida pelo ADM', 'gold', 'settings') : U.badge('Divergiu', 'live', 'alert')))
                : U.badge('Sem decisão da IA', 'muted', 'info');
              return '<tr>' +
                '<td><strong>' + esc(String(r.id || '').toUpperCase()) + '</strong></td>' +
                '<td>' + esc(aiVerdictName(r.decision)) + (r.confidence ? ' <span class="txt-xs muted">' + esc(String(r.confidence)) + '%</span>' : '') + '</td>' +
                '<td>' + esc(r.label || '—') + '</td>' +
                '<td>' + sit + '</td>' +
              '</tr>';
            }).join('') + '</tbody>' +
          '</table></div>'
        : '<div class="empty">' + icon('cpu') + '<strong>Arquivo de treino vazio</strong><span>Envie um print para a IA FANATIC começar a registrar decisões e rótulos.</span></div>';
      var aiStatusTxt = aiWithImg >= aiGoal
        ? 'Meta atingida: já temos exemplos suficientes para iniciar o treino do modelo exclusivo FANATIC.'
        : ('Faltam ' + (aiGoal - aiWithImg) + ' print(s) com imagem para a meta de ' + aiGoal + ' exemplos de treino.');
      var aiRuns = Array.isArray(aiD.recentRuns) ? aiD.recentRuns : [];
      var aiRunsHtml = aiRuns.length
        ? '<div class="adm-subhead" style="margin-top:14px">Últimas rodadas de aprendizado</div>' +
          '<div class="kv-list">' + aiRuns.slice(0, 5).map(function (r) {
            var sm = r.summary || {};
            var lb = sm.labels || {};
            return '<div class="kv-row"><span>Rodada #' + esc(String(r.id || '')) + ' • ' + esc(U.timeAgo(r.at)) + ' • por ' + esc(r.by || 'ADM') + '</span>' +
              '<span>' + (Number(r.count) || 0) + ' print(s) • ' + (lb.aprovada || 0) + ' aprov. • ' + (lb.recusada || 0) + ' recus. • ' + (lb.corrigida || 0) + ' corrig.' + (sm.learnedAliases ? ' • ' + sm.learnedAliases + ' apelido(s)' : '') + '</span></div>';
          }).join('') + '</div>'
        : '';
      var aiCard = '<article class="card anim-in" style="--i:9">' +
        cardHead('IA FANATIC — motor próprio', 'cpu', { right: U.badge('Ativa • aprova/recusa sozinha', 'online', 'check-circle') + U.badge('fanatic-ai-1', 'neon', 'shield-check') }) +
        '<div class="stat-tiles stat-tiles--mini stat-tiles--4" style="margin-bottom:12px">' +
          U.statTile('image', U.fmt(aiWithImg), 'Prints no treino') +
          U.statTile('check-circle', U.fmt(aiLabels.aprovada || 0), 'Aprovadas', { gold: true }) +
          U.statTile('x-circle', U.fmt(aiLabels.recusada || 0), 'Recusadas') +
          U.statTile('settings', U.fmt(aiLabels.corrigida || 0), 'Corrigidas') +
        '</div>' +
        '<div class="kv-list">' +
          '<div class="kv-row"><span>Decisões do motor registradas</span><span>' + (aiDecisions.approve || 0) + ' aprovou • ' + (aiDecisions.reject || 0) + ' recusou • ' + (aiDecisions.review || 0) + ' revisar</span></div>' +
          '<div class="kv-row"><span>Acerto da IA comparado ao ADM</span><span>' + (aiAcc === null ? 'Aguardando decisões da IA…' : ('<strong class="gold-value">' + aiAcc + '%</strong> (' + ((aiD.agreement && aiD.agreement.correct) || 0) + ' de ' + ((aiD.agreement && aiD.agreement.judged) || 0) + ')')) + '</span></div>' +
          '<div class="kv-row"><span>Exemplos rotulados</span><span>' + (aiD.labeled || ((aiLabels.aprovada || 0) + (aiLabels.recusada || 0) + (aiLabels.corrigida || 0))) + '</span></div>' +
        '</div>' +
        U.progressBlock('Exemplos com imagem para treinar o modelo exclusivo', aiPct, aiWithImg + ' de ' + aiGoal, { gold: true }) +
        '<div class="notice" style="margin-top:10px">' + icon('cpu') + '<span><strong>Como a IA FANATIC decide:</strong> aprova sozinha quando há <strong>resultado</strong> (vitória/derrota), <strong>membros do clã</strong> (brasão/TAG) e <strong>ordem/colocação</strong>; recusa sozinha imagem que não é placar, sem resultado, sem membros, jogador repetido, empate ou mais de 8 jogadores. K/D/A, objetivos, headshot, dano e mapa não bloqueiam. ' + esc(aiStatusTxt) + '</span></div>' +
        '<div class="adm-form-actions" style="gap:8px;flex-wrap:wrap">' +
          '<button class="btn btn--primary btn--sm" type="button" data-action="ai-train-batch-open">' + icon('cpu') + 'Aprimorar IA com vários prints</button>' +
          '<button class="btn btn--secondary btn--sm" type="button" data-action="ai-training-sync">' + icon('rotate-ccw') + 'Sincronizar arquivo da IA</button>' +
        '</div>' +
        aiRunsHtml +
        '<div class="adm-subhead" style="margin-top:14px">Últimas decisões da IA × rótulo final</div>' +
        aiRecentHtml +
      '</article>';

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Prints para conferência', 'scan', { right: '<div class="adm-head-actions">' + U.badge(pending.length + ' pendente' + (pending.length === 1 ? '' : 's'), pending.length ? 'live' : 'muted', 'clock') + U.badge(processing.length + ' em análise', 'online', 'cpu') + '</div>' }) +
          pendingList +
          '<div class="notice" style="margin-top:12px">' + icon('cpu') + '<span><strong>IA FANATIC ativa:</strong> ela aprova e recusa os prints sozinha. Só cai aqui quando a IA não consegue confirmar algum dado essencial (leitura ilegível/contradição). Abra <strong>Conferir</strong> para ver o print, os dados lidos e decidir.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Todos os envios', 'history', { right: U.badge(prints.length + ' print' + (prints.length === 1 ? '' : 's'), 'muted') }) +
          allList +
        '</article>' +
        aiCard +
        '<article class="card anim-in" style="--i:5">' +
          cardHead('Pontos por colocação na vitória', 'target', { right: U.badge('Editável', 'gold', 'settings') }) +
          rulesForm +
        '</article>' +
        '<div class="grid grid--2">' +
          learnCard +
          '<article class="card anim-in" style="--i:8">' +
            cardHead('Como o site lê o print', 'cpu') +
            '<div class="stack--sm" style="display:flex;flex-direction:column;gap:10px">' +
              '<div class="step"><div class="step__num">' + icon('scan') + '01</div><div class="step__title">Leitura local do placar</div><div class="step__text">O print é processado no próprio navegador (OCR de pixels). Nicks, números e emblemas são comparados com as referências verificadas da base.</div></div>' +
              '<div class="step"><div class="step__num">' + icon('shield-check') + '02</div><div class="step__title">Validação e antifraude</div><div class="step__text">O site cruza nicks, TAG FANATIC/FNTC, ranking e histórico e assina os dados da partida. A mesma partida não pontua duas vezes, mesmo em resoluções diferentes.</div></div>' +
              '<div class="step"><div class="step__num">' + icon('check-circle') + '03</div><div class="step__title">Aprovação inteligente</div><div class="step__text">Dados essenciais validados: <strong>aprovada</strong> na hora. Algo ilegível vai para conferência do ADM e retorna nulo — nunca inventado. Duplicidade comprovada: <strong>recusada</strong>.</div></div>' +
            '</div>' +
          '</article>' +
        '</div>';
    } else if (tab === 'store') {
      var admPetsOn = D.petsEnabled !== false;
      var admProducts = D.products.filter(function (p) { return admPetsOn || !p.petId; });
      var storeActive = admProducts.filter(function (p) { return p.active !== false; }).length;
      var storeCat = S.admStoreCat || 'all';
      var storeQ = String((S.admSearch || {}).store || '').trim().toLowerCase();
      var storeCats = D.storeCategories.filter(function (c) { return c.id !== 'all' && (admPetsOn || c.id !== 'mascotes'); });
      var storeCatCounts = {};
      admProducts.forEach(function (p) {
        var cid = p.category || 'outros';
        storeCatCounts[cid] = (storeCatCounts[cid] || 0) + 1;
      });
      var storeContainsCat = storeCats.some(function (c) { return c.id === storeCat; });
      if (storeCat !== 'all' && !storeContainsCat && !storeCatCounts[storeCat]) storeCat = 'all';
      var storeMatch = function (p) {
        if (storeCat !== 'all' && (p.category || 'outros') !== storeCat) return false;
        if (!storeQ) return true;
        return (String(p.name || '') + ' ' + String(p.desc || '') + ' ' + String(p.catLabel || '') + ' ' + String(p.id || '')).toLowerCase().indexOf(storeQ) !== -1;
      };
      var storeRow = function (p) {
        var off = p.active === false;
        var ap = U.productPromo(p, S);
        var priceTxt = U.fmt(ap.price) + ' FG';
        var oldTxt = (ap.active ? (ap.running && ap.showOld ? ' • de ' + U.fmt(ap.oldPrice) + ' FG' : '') : (p.oldPrice ? ' • de ' + U.fmt(p.oldPrice) + ' FG' : ''));
        var promoBadge = '';
        if (ap.active) {
          promoBadge = ap.running
            ? U.badge('Promoção' + (ap.discount ? ' -' + ap.discount + '%' : '') + ' • ' + (ap.mode === 'time' ? 'por tempo' : ap.left + '/' + ap.limit + ' un.'), 'gold', 'flame')
            : U.badge('Promoção encerrada', 'muted', 'flame');
        }
        var effectTxt = p.effect === 'spin' ? 'Bônus: +1 giro na Roleta'
          : p.effect === 'fg-double' ? 'Bônus: FG em dobro por 24h'
            : p.effect === 'points-double' ? 'Bônus: Pontos em dobro por 24h'
              : '';
        return '<div class="adm-edit-row adm-edit-row--promo' + (off ? ' is-off' : '') + '">' +
          '<span class="shortcut__icon' + (p.media === 'gold' || p.media === 'art' ? ' shortcut__icon--gold' : '') + '">' + icon(p.icon) + '</span>' +
          '<div class="adm-edit-row__body">' +
            '<div class="adm-edit-row__title"><span>' + esc(p.name) + '</span>' + (p.badge ? U.badge(p.badge, p.badgeStyle || 'gold', null, p) : '') + U.badge(p.catLabel, 'muted') + promoBadge + offBadge(off) + (p.custom ? U.badge('Adicionado por você', 'muted', 'plus') : '') + (p.petId ? U.badge('Mascote 3D', 'gold', 'paw') : '') + '</div>' +
            '<div class="adm-edit-row__sub">' + priceTxt + oldTxt + (effectTxt ? ' • ' + effectTxt : '') + '</div>' +
            '<div class="adm-edit-row__desc">' + esc(p.desc) + '</div>' +
          '</div>' +
          '<div class="adm-edit-row__end">' + rowActions('product', 'data-id', p.id, p.active) + '</div>' +
        '</div>';
      };
      var storeChips = '<div class="chips" style="margin-bottom:10px">' +
        '<button class="chip' + (storeCat === 'all' ? ' is-active' : '') + '" type="button" data-action="adm-store-cat" data-cat="all">' + icon('layers') + 'Todos (' + admProducts.length + ')</button>' +
        storeCats.map(function (c) {
          return '<button class="chip' + (storeCat === c.id ? ' is-active' : '') + '" type="button" data-action="adm-store-cat" data-cat="' + esc(c.id) + '">' + icon(c.icon) + esc(c.label) + ' (' + (storeCatCounts[c.id] || 0) + ')</button>';
        }).join('') +
        (storeCatCounts.outros ? '<button class="chip' + (storeCat === 'outros' ? ' is-active' : '') + '" type="button" data-action="adm-store-cat" data-cat="outros">' + icon('layers') + 'Outros (' + storeCatCounts.outros + ')</button>' : '') +
      '</div>';
      var storeFiltered = admProducts.filter(storeMatch);
      var storeGroups = [];
      if (storeCat === 'all' && !storeQ) {
        storeCats.forEach(function (c) {
          var items = storeFiltered.filter(function (p) { return (p.category || 'outros') === c.id; });
          storeGroups.push({ id: c.id, label: c.label, icon: c.icon, items: items });
        });
        var extras = storeFiltered.filter(function (p) { return !storeCats.some(function (c) { return c.id === p.category; }); });
        if (extras.length) storeGroups.push({ id: 'outros', label: 'Outros', icon: 'layers', items: extras });
      } else {
        var oneCat = storeCats.filter(function (c) { return c.id === storeCat; })[0] || (storeCat === 'outros' ? { id: 'outros', label: 'Outros', icon: 'layers' } : null);
        storeGroups.push({ id: storeCat, label: storeQ ? (oneCat ? oneCat.label : 'Resultado da busca') : (oneCat ? oneCat.label : 'Itens'), icon: oneCat ? oneCat.icon : 'search', items: storeFiltered });
      }
      var storeList = '<div class="adm-edit-list">' + storeGroups.map(function (g) {
        if (!g.items.length && !storeQ) return '';
        var activeCount = g.items.filter(function (p) { return p.active !== false; }).length;
        return '<div class="adm-subhead">' + icon(g.icon || 'bag') + ' ' + esc(g.label) + ' <span class="muted">(' + g.items.length + ' • ' + activeCount + ' ativo' + (activeCount === 1 ? '' : 's') + ')</span></div>' +
          (g.items.length
            ? g.items.map(storeRow).join('')
            : (storeQ ? '' : '<div class="empty" style="margin-bottom:8px">' + icon('bag') + '<strong>Nenhum item nesta categoria</strong><span>Adicione um item ou use outra categoria.</span></div>'));
      }).join('') +
        (admProducts.length ? (storeFiltered.length ? '' : '<div class="empty">' + icon('search') + '<strong>Nenhum item encontrado</strong><span>Tente outro nome ou limpe a busca.</span></div>') : '<div class="empty">' + icon('bag') + '<strong>Nenhum item na Loja</strong><span>Use "Adicionar item" para criar o primeiro.</span></div>') +
      '</div>';

      var goalForm =
        '<form id="adminGoalForm" data-admin-form="goal" novalidate>' +
          '<div class="form-grid">' +
            fld('Título da meta', '<input class="input" id="goalLabel" name="label" type="text" maxlength="60" value="' + esc(D.storeGoal.label) + '" required>', { full: true, id: 'goalLabel' }) +
            fld('Meta (itens vendidos)', '<input class="input" id="goalTarget" name="target" type="number" min="1" step="1" inputmode="numeric" value="' + D.storeGoal.target + '" required>', { id: 'goalTarget' }) +
            fld('Vendidos atualmente', '<input class="input" id="goalSales" name="sales" type="number" min="0" step="1" inputmode="numeric" value="' + Math.round(Number(S.storeSales) || 0) + '" required>', { id: 'goalSales' }) +
          '</div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar meta</button></div>' +
        '</form>';

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Itens da Loja', 'bag', { right: '<div class="adm-head-actions">' + U.badge(storeActive + ' ativos • ' + admProducts.length + ' no total', 'muted') + removedBtn('product') + '<button class="btn btn--primary btn--sm" type="button" data-action="add-product">' + icon('plus') + 'Adicionar item</button></div>' }) +
          '<div class="field" style="margin-bottom:10px"><input class="input" type="search" data-list-search="store" value="' + esc((S.admSearch || {}).store || '') + '" placeholder="Pesquisar item da Loja por nome, descrição ou categoria..."></div>' +
          storeChips +
          storeList +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Os itens estão separados por categoria. Adicione, edite, ative/desative ou remova itens; alterações de preço e descrição aparecem na hora na Loja. No selo, escolha o <strong>modelo</strong> (dourado, neon, verde, suave, cinza ou contorno) e as <strong>cores personalizadas</strong>.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Meta da Loja', 'target', { right: U.badge(U.fmt(S.storeSales) + ' / ' + U.fmt(D.storeGoal.target), 'gold') }) +
          goalForm +
        '</article>';
    } else if (tab === 'draws') {
      var drawsList = '<div class="adm-edit-list">' + D.draws.map(function (d) {
        var dl = drawDeadline(S, d);
        var remaining = Math.max(0, Math.ceil(((dl || Date.now()) - Date.now()) / 60000));
        var remainingTxt = remaining >= 1440
          ? Math.floor(remaining / 1440) + 'd' + (Math.floor((remaining % 1440) / 60) ? ' ' + Math.floor((remaining % 1440) / 60) + 'h' : '')
          : remaining + ' min';
        var ticketTxt = d.ticketFg === 0 ? 'Bilhete grátis (até ' + U.fmt(d.freeTickets) + ' por membro)' : 'Bilhete: ' + U.fmt(d.ticketFg) + ' FG';
        var result = (S.drawResults || {})[d.id] || null;
        return '<div class="adm-edit-row">' +
          '<span class="shortcut__icon' + (d.tone === 'gold' ? ' shortcut__icon--gold' : '') + '">' + icon(d.icon) + '</span>' +
          '<div class="adm-edit-row__body">' +
            '<div class="adm-edit-row__title"><span>' + esc(d.title) + '</span>' + (d.badge ? U.badge(d.badge, d.badgeStyle || 'gold', null, d) : '') +
              (result ? U.badge('Ganhador: ' + result.winner, 'gold', 'trophy') : (dl > Date.now() ? U.badge(remainingTxt + ' restantes', 'online', 'clock') : U.badge('Encerrado', 'muted', 'lock'))) +
              (d.custom ? U.badge('Criado por você', 'muted', 'plus') : '') +
            '</div>' +
            '<div class="adm-edit-row__sub">' + esc(d.prizeLabel) + ' • ' + ticketTxt + ' • ' + U.fmt(d.participants) + ' participantes' + (result ? ' • sorteado em ' + esc(U.dateTime(new Date(result.at).toISOString().slice(0, 16).replace('T', ' '))) : '') + '</div>' +
            '<div class="adm-edit-row__desc">' + esc(d.desc) + '</div>' +
          '</div>' +
          '<div class="adm-edit-row__end"><div class="adm-actions">' +
            '<button class="btn btn--gold btn--sm" type="button" data-action="run-draw" data-id="' + esc(d.id) + '" title="Realizar o sorteio">' + icon('wheel') + (result ? 'Resultado' : 'Sortear') + '</button>' +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="edit-draw" data-id="' + esc(d.id) + '" title="Editar">' + icon('settings') + 'Editar</button>' +
            '<button class="btn btn--ghost btn--sm" type="button" data-action="delete-draw" data-id="' + esc(d.id) + '" title="Excluir">' + icon('trash') + 'Excluir</button>' +
          '</div></div>' +
        '</div>';
      }).join('') + (D.draws.length ? '' : '<div class="empty">' + icon('ticket') + '<strong>Nenhum sorteio</strong><span>Use "Criar sorteio" para abrir o primeiro.</span></div>') + '</div>';

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Sorteios', 'ticket', { right: '<div class="adm-head-actions">' + U.badge(D.draws.length + ' sorteios', 'muted') + removedBtn('draw') + '<button class="btn btn--primary btn--sm" type="button" data-action="add-draw">' + icon('plus') + 'Criar sorteio</button></div>' }) +
          drawsList +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Crie, edite, <strong>realize o sorteio</strong> ou exclua. O ganhador é escolhido entre os participantes e o resultado aparece no painel e na página de Sorteios. Sorteios excluídos podem ser restaurados.</span></div>' +
        '</article>';
    } else if (tab === 'awards') {
      var premiumActive = D.premiumPrizes.filter(function (p) { return p.active !== false; }).length;
      var premiumRow = function (p) {
        var off = p.active === false;
        return '<div class="adm-edit-row' + (off ? ' is-off' : '') + '">' +
          '<span class="shortcut__icon shortcut__icon--gold">' + icon(p.icon) + '</span>' +
          '<div class="adm-edit-row__body">' +
            '<div class="adm-edit-row__title"><span>' + esc(p.title) + '</span>' + U.badge(p.tag || 'Prêmio', p.badgeStyle || 'gold', 'medal', p) + offBadge(off) + (p.custom ? U.badge('Adicionado por você', 'muted', 'plus') : '') + '</div>' +
            '<div class="adm-edit-row__desc">' + esc(p.text) + '</div>' +
          '</div>' +
          '<div class="adm-edit-row__end">' + rowActions('premium', 'data-key', p.key, p.active) + '</div>' +
        '</div>';
      };
      var premiumList = '<div class="adm-edit-list">' + PREMIUM_PLACES.map(function (place) {
        var items = D.premiumPrizes.filter(function (p) { return premiumPlace(p).id === place.id; });
        return '<div class="adm-subhead">' + icon(place.id === 'top1' ? 'crown' : (place.id === 'top2' ? 'medal' : (place.id === 'top3' ? 'star' : 'users'))) + ' ' + place.label + ' <span class="muted">(' + items.length + ')</span></div>' +
          (items.length ? items.map(premiumRow).join('')
            : '<div class="empty" style="margin-bottom:8px">' + icon(place.id === 'top1' ? 'crown' : 'medal') + '<strong>Nenhum prêmio em ' + place.label + '</strong><span>Use "Adicionar prêmio" e escolha esta colocação.</span></div>');
      }).join('') + '</div>';

      var tiersActive = D.seasonTiers.filter(function (t) { return t.active !== false; }).length;
      var tiersList = '<div class="adm-edit-list">' + D.seasonTiers.map(function (t) {
        var off = t.active === false;
        return '<div class="adm-edit-row' + (off ? ' is-off' : '') + '">' +
          '<span class="cell-rank' + (t.top ? ' rank-1' : '') + '" style="width:30px;flex:none">' + esc(t.rank) + '</span>' +
          '<div class="adm-edit-row__body">' +
            '<div class="adm-edit-row__title"><span>' + esc(t.title) + '</span>' + offBadge(off) + (t.custom ? U.badge('Adicionado por você', 'muted', 'plus') : '') + '</div>' +
            '<div class="adm-edit-row__sub">' + tierPrizeLabel(t) + '</div>' +
            '<div class="adm-edit-row__desc">' + esc(t.text) + '</div>' +
          '</div>' +
          '<div class="adm-edit-row__end">' + rowActions('tier', 'data-key', t.key, t.active) + '</div>' +
        '</div>';
      }).join('') + (D.seasonTiers.length ? '' : '<div class="empty">' + icon('coins') + '<strong>Nenhuma faixa de premiação</strong><span>Use "Adicionar faixa" para criar uma nova.</span></div>') + '</div>';

      content =
        '<article class="card card--gold anim-in" style="--i:3">' +
          cardHead('Prêmios da Temporada (destaques)', 'crown', { right: '<div class="adm-head-actions">' + U.badge(premiumActive + ' ativos • ' + D.premiumPrizes.length + ' prêmios', 'gold') + removedBtn('premium') + '<button class="btn btn--primary btn--sm" type="button" data-action="add-premium">' + icon('plus') + 'Adicionar prêmio</button></div>' }) +
          premiumList +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Aparecem no topo da página de Premiações. Adicione, edite título, descrição e selo (modelo e cores), ative/desative ou remova prêmios.</span></div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Premiações por colocação', 'coins', { right: '<div class="adm-head-actions">' + U.badge(tiersActive + ' ativas • ' + D.seasonTiers.length + ' faixas', 'muted') + removedBtn('tier') + '<button class="btn btn--primary btn--sm" type="button" data-action="add-tier">' + icon('plus') + 'Adicionar faixa</button></div>' }) +
          tiersList +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Valem para Premiações, para o resumo da Temporada e para o <strong>pagamento automático no fim da temporada</strong>. A colocação define a faixa: use "1º", "2º", "3º" ou intervalos como "4º–10º" e "11º–50º".</span></div>' +
        '</article>';
    } else if (tab === 'season') {
      var seasonForm =
        '<form id="adminSeasonForm" data-admin-form="season" novalidate>' +
          '<div class="form-grid">' +
            fld('Número da temporada', '<input class="input" id="seNumber" name="number" type="text" maxlength="6" value="' + esc(D.season.number) + '" required>', { id: 'seNumber' }) +
            fld('Ano', '<input class="input" id="seYear" name="year" type="text" maxlength="9" value="' + esc(D.season.year) + '" required>', { id: 'seYear' }) +
            fld('Nome da temporada', '<input class="input" id="seName" name="name" type="text" maxlength="40" value="' + esc(D.season.name) + '" required>', { full: true, id: 'seName' }) +
            fld('Premiação total (FG)', '<input class="input" id="sePrize" name="prizePool" type="number" min="0" step="1" inputmode="numeric" value="' + D.season.prizePool + '" required>', { id: 'sePrize' }) +
            fld('Participantes', '<input class="input" id="seParticipants" name="participants" type="number" min="0" step="1" inputmode="numeric" value="' + D.season.participants + '" required>', { id: 'seParticipants' }) +
            fld('Partidas', '<input class="input" id="seMatches" name="matches" type="number" min="0" step="1" inputmode="numeric" value="' + D.season.matches + '" required>', { id: 'seMatches' }) +
            fld('Dias restantes (contador)', '<input class="input" id="seDays" name="daysLeft" type="number" min="1" max="365" step="1" inputmode="numeric" value="' + daysLeft(S) + '" required>', { id: 'seDays' }) +
            fld('Início (rótulo)', '<input class="input" id="seStart" name="startLabel" type="text" maxlength="30" value="' + esc(D.season.startLabel) + '" required>', { id: 'seStart' }) +
            fld('Término (rótulo)', '<input class="input" id="seEnd" name="endLabel" type="text" maxlength="30" value="' + esc(D.season.endLabel) + '" required>', { id: 'seEnd' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Alterar <strong>Dias restantes</strong> recalcula o contador da temporada a partir de agora. Os rótulos de início/término são textos exibidos.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar temporada</button></div>' +
        '</form>';

      var scoringForm =
        '<form id="adminScoringForm" data-admin-form="scoring" novalidate>' +
          D.scoring.map(function (p, i) {
            return '<div class="adm-inline-row">' +
              '<span class="adm-inline-row__label">' + esc(p.label) + '</span>' +
              fld('Valor', '<input class="input" id="scVal' + i + '" name="value-' + i + '" type="text" maxlength="8" value="' + esc(p.value) + '" required>', { id: 'scVal' + i }) +
              fld('Descrição', '<input class="input" id="scLab' + i + '" name="label-' + i + '" type="text" maxlength="40" value="' + esc(p.label) + '" required>', { id: 'scLab' + i }) +
            '</div>';
          }).join('') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Use o formato <strong>+150</strong>. Quando o item Pontos em Dobro estiver ativo, a página da Temporada dobra automaticamente os valores numéricos.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar pontuação</button></div>' +
        '</form>';

      var rouletteForm =
        '<form id="adminRouletteForm" data-admin-form="roulette" novalidate>' +
          '<div class="form-grid">' +
            fld('Custo por giro (FG)', '<input class="input" id="rlCost" name="cost" type="number" min="1" step="1" inputmode="numeric" value="' + D.roulette.cost + '" required>', { id: 'rlCost' }) +
          '</div>' +
          '<div class="adm-subhead">Faixas, prêmios e chances</div>' +
          D.roulette.segments.map(function (seg, i) {
            return '<div class="adm-inline-row">' +
              '<span class="adm-inline-row__label">Faixa ' + (i + 1) + '</span>' +
              fld('Prêmio (FG)', '<input class="input" id="rlVal' + i + '" name="value-' + i + '" type="number" min="0" step="1" inputmode="numeric" value="' + seg.value + '" required>', { id: 'rlVal' + i }) +
              fld('Chance (%)', '<input class="input" id="rlW' + i + '" name="weight-' + i + '" type="number" min="0" step="1" inputmode="numeric" value="' + seg.weight + '" required>', { id: 'rlW' + i }) +
            '</div>';
          }).join('') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Ao salvar, as chances são recalculadas para somar 100%. O prêmio máximo e o texto da página da Roleta são atualizados automaticamente.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar roleta</button></div>' +
        '</form>';

      var mCfg = missionConfig();
      function missionAdminRow(scope, m, idx) {
        var pre = scope + '-' + m.id;
        return '<div class="mission-admin-row">' +
          '<div class="mission-admin-row__tag">' + icon(scope === 'daily' ? 'clock' : 'calendar') + (scope === 'daily' ? 'Diária ' : 'Semanal ') + (idx + 1) + '</div>' +
          fld('Nome da missão', '<input class="input" id="mc-' + pre + '-label" name="' + pre + '-label" type="text" maxlength="80" value="' + esc(m.label) + '" required>', { id: 'mc-' + pre + '-label' }) +
          fld('Meta', '<input class="input" id="mc-' + pre + '-target" name="' + pre + '-target" type="number" min="1" max="9999" step="1" inputmode="numeric" value="' + m.target + '" required>', { id: 'mc-' + pre + '-target' }) +
          fld('Recompensa (FG)', '<input class="input" id="mc-' + pre + '-reward" name="' + pre + '-reward" type="number" min="0" max="9999" step="0.5" inputmode="decimal" value="' + m.reward + '" required>', { id: 'mc-' + pre + '-reward' }) +
        '</div>';
      }
      var missionsForm =
        '<form id="adminMissionConfigForm" data-admin-form="missionconfig" novalidate>' +
          '<div class="adm-subhead" style="margin-top:0">Missões diárias</div>' +
          mCfg.daily.map(function (m, i) { return missionAdminRow('daily', m, i); }).join('') +
          '<div class="adm-subhead">Missões semanais</div>' +
          mCfg.weekly.map(function (m, i) { return missionAdminRow('weekly', m, i); }).join('') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Aqui você pode <strong>renomear</strong> cada missão, mudar a <strong>meta</strong> (quantidade necessária) e o valor da <strong>recompensa em FG</strong>. As regras de progresso continuam automáticas pelo tipo da missão. Alterações valem para todos os membros e dispositivos; missões já resgatadas não são afetadas.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar missões</button></div>' +
        '</form>';

      var sectionForm =
        '<form id="adminSectionsForm" data-admin-form="sections" novalidate>' +
          '<div class="adm-subhead">Abas do site</div>' +
          '<div class="adm-inline-row">' +
            '<span class="adm-inline-row__label">' + icon('flag') + ' Brasileirão</span>' +
            fld('Situação da aba', '<select class="select" id="secBrasileirao" name="brasileirao"><option value="true"' + (D.sections && D.sections.brasileirao !== false ? ' selected' : '') + '>Ativa (aparece no menu)</option><option value="false"' + (D.sections && D.sections.brasileirao === false ? ' selected' : '') + '>Desativada (oculta)</option></select>', { id: 'secBrasileirao' }) +
          '</div>' +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Desativar a aba remove o Brasileirão do menu e impede o acesso à página. A Temporada, a Roleta, a Loja e as demais abas continuam funcionando.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar abas</button></div>' +
        '</form>';

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Temporada', 'trophy', { right: U.badge('Temporada ' + D.season.number + ' • ' + D.season.year, 'gold') }) +
          seasonForm +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Missões e recompensas', 'target', { right: U.badge('Diárias e semanais • editável', 'gold') }) +
          missionsForm +
        '</article>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Seções do site', 'layers', { right: U.badge(D.sections && D.sections.brasileirao === false ? 'Brasileirão desativado' : 'Todas ativas', D.sections && D.sections.brasileirao === false ? 'muted' : 'online', D.sections && D.sections.brasileirao === false ? 'lock' : 'check') }) +
          sectionForm +
        '</article>' +
        '<div class="grid grid--2">' +
          '<article class="card anim-in" style="--i:4">' +
            cardHead('Como pontuar', 'target', { right: U.badge(D.scoring.length + ' regras', 'muted') }) +
            scoringForm +
          '</article>' +
          '<article class="card anim-in" style="--i:5">' +
            cardHead('Roleta de FG', 'wheel', { right: U.badge('Máx. ' + U.fmt(maxPrize()) + ' FG', 'gold', 'crown') }) +
            rouletteForm +
          '</article>' +
        '</div>';
    } else if (tab === 'achievements') {
      var achActive = D.achievements.filter(function (a) { return a.active !== false; }).length;
      var achList = '<div class="adm-edit-list">' + D.achievements.map(function (a) {
        var info = U.achievementInfo(a, S);
        var off = a.active === false;
        return '<div class="adm-edit-row' + (off ? ' is-off' : '') + '">' +
          '<span class="shortcut__icon' + (info.unlocked ? ' shortcut__icon--gold' : '') + '">' + icon(a.icon) + '</span>' +
          '<div class="adm-edit-row__body">' +
            '<div class="adm-edit-row__title"><span>' + esc(a.name) + '</span>' + U.badge('+' + U.fmt(a.reward) + ' FG', 'gold') + (a.dynamic ? U.badge('Progresso automático', 'muted') : U.badge('Meta ' + U.fmt(a.goal), 'muted')) + offBadge(off) + (a.custom ? U.badge('Adicionado por você', 'muted', 'plus') : '') + '</div>' +
            '<div class="adm-edit-row__desc">' + esc(a.desc) + '</div>' +
          '</div>' +
          '<div class="adm-edit-row__end">' + rowActions('achievement', 'data-id', a.id, a.active) + '</div>' +
        '</div>';
      }).join('') + (D.achievements.length ? '' : '<div class="empty">' + icon('medal') + '<strong>Nenhuma conquista cadastrada</strong><span>Use "Adicionar conquista" para criar uma nova.</span></div>') + '</div>';

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Conquistas', 'medal', { right: '<div class="adm-head-actions">' + U.badge(achActive + ' ativas • ' + D.achievements.length + ' conquistas', 'muted') + removedBtn('achievement') + '<button class="btn btn--primary btn--sm" type="button" data-action="add-achievement">' + icon('plus') + 'Adicionar conquista</button></div>' }) +
          achList +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Adicione, edite, ative/desative ou remova conquistas. As conquistas com <strong>progresso automático</strong> (giros, compras na Loja e sorteios) calculam o avanço pela própria conta. Conquistas inativas somem de Premiações, do menu e das notificações.</span></div>' +
        '</article>';
    } else if (tab === 'bingo') {
      var b = S.bingo || {};
      var ed = b.edition || {};
      var drawn = b.drawn || [];
      var status = b.status || 'idle';
      var allowed = Array.isArray(b.allowed) ? b.allowed : D.members.filter(function (m) { return m.status === 'Aprovada'; }).map(function (m) { return m.nick; });
      var cardsCount = Object.keys(b.cards || {}).length;
      var lc = b.lastCheck || null;
      var lcData = lc ? bingoCheckDataView(lc) : null;
      var bingoMembers = '<div class="bingo-members">' + D.members.map(function (m) {
        return '<label class="bingo-member"><input type="checkbox" name="allowed" value="' + esc(m.nick) + '"' + (allowed.indexOf(m.nick) !== -1 ? ' checked' : '') + '> <span>' + esc(m.nick) + '</span></label>';
      }).join('') + '</div>';

      var cfg =
        '<form id="adminBingoForm" data-admin-form="bingo" novalidate>' +
          '<div class="form-grid">' +
            fld('Nome da edição', '<input class="input" id="bgName" name="name" type="text" maxlength="40" value="' + esc(ed.name || 'Bingo FANATIC') + '" required>', { full: true, id: 'bgName' }) +
            fld('Tipo de premiação', '<select class="select" id="bgType" name="prizeType">' +
              [['fg', 'FANATIC Gold (FG)'], ['spins', 'Giros na Roleta'], ['reet', 'REETFPS 1 dia'], ['other', 'Outro prêmio']].map(function (o) {
                return '<option value="' + o[0] + '"' + ((ed.prizeType || 'fg') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
              }).join('') + '</select>', { id: 'bgType' }) +
            fld('Quantidade do prêmio', '<input class="input" id="bgQty" name="prizeQty" type="number" min="0" step="1" inputmode="numeric" value="' + (Number(ed.prizeQty) || 0) + '" required>', { id: 'bgQty' }) +
            fld('Descrição (para "Outro prêmio")', '<input class="input" id="bgLabel" name="prizeLabel" type="text" maxlength="60" value="' + esc(ed.prizeLabel || '') + '" placeholder="Ex.: Skin exclusiva">', { full: true, id: 'bgLabel' }) +
            fld('Participação', '<select class="select" id="bgPaid" name="paid"><option value="false"' + (!ed.paid ? ' selected' : '') + '>Gratuita</option><option value="true"' + (ed.paid ? ' selected' : '') + '>Paga em FG</option></select>', { id: 'bgPaid' }) +
            fld('Valor da cartela (FG)', '<input class="input" id="bgPrice" name="cardPrice" type="number" min="0" step="1" inputmode="numeric" value="' + (Number(ed.cardPrice) || 0) + '">', { id: 'bgPrice' }) +
            fld('Modo do sorteio', '<select class="select" id="bgMode" name="mode"><option value="auto"' + (b.mode !== 'manual' ? ' selected' : '') + '>Automático</option><option value="manual"' + (b.mode === 'manual' ? ' selected' : '') + '>Manual (ADM)</option></select>', { id: 'bgMode' }) +
            fld('Intervalo entre bolas', '<select class="select" id="bgEvery" name="ballEvery">' +
              [3, 5, 10].map(function (n) { return '<option value="' + n + '"' + (Number(b.ballEvery) === n ? ' selected' : '') + '>' + n + ' segundos</option>'; }).join('') + '</select>', { id: 'bgEvery' }) +
          '</div>' +
          '<div class="adm-subhead">Membros que podem jogar</div>' + bingoMembers +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Somente membros marcados (com conta aprovada) podem participar. Jogar bingo, girar a roleta e resgatar prêmios exige <strong>sessão iniciada</strong>.</span></div>' +
          '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar configuração</button></div>' +
        '</form>';

      var controls =
        '<div class="adm-actions" style="justify-content:flex-start;flex-wrap:wrap">' +
          '<button class="btn btn--primary btn--sm" type="button" data-action="bingo-open">' + icon('ticket') + 'Abrir edição</button>' +
          '<button class="btn btn--gold btn--sm" type="button" data-action="bingo-start">' + icon('wheel') + 'Iniciar sorteio</button>' +
          '<button class="btn btn--secondary btn--sm" type="button" data-action="bingo-next-ball"' + (status !== 'running' || b.animating ? ' disabled' : '') + '>' + icon('plus') + 'Sortear próxima bola</button>' +
          '<button class="btn btn--secondary btn--sm" type="button" data-action="bingo-mode" data-mode="' + (b.mode === 'manual' ? 'auto' : 'manual') + '">' + icon('rotate-ccw') + 'Mudar para ' + (b.mode === 'manual' ? 'automático' : 'manual') + '</button>' +
          '<button class="btn btn--secondary btn--sm" type="button" data-action="bingo-stop">' + icon('check') + 'Encerrar</button>' +
          '<button class="btn btn--ghost btn--sm" type="button" data-action="bingo-cancel">' + icon('trash') + 'Cancelar edição' + (cardsCount ? ' (reembolsar)' : '') + '</button>' +
        '</div>';

      var bingoHistory = (b.history || []).length
        ? '<div class="adm-subhead">Bingos anteriores <span class="muted">(' + b.history.length + ')</span></div>' +
          '<div class="adm-edit-list">' + b.history.map(function (h, i) {
            return '<div class="adm-edit-row">' +
              '<span class="shortcut__icon shortcut__icon--gold">' + icon('trophy') + '</span>' +
              '<div class="adm-edit-row__body">' +
                '<div class="adm-edit-row__title"><span>Rodada ' + esc(h.round) + ' • ' + esc(h.edition || 'Bingo') + '</span>' + U.badge(h.winner || 'Sem ganhador', h.winner ? 'gold' : 'muted', h.winner ? 'trophy' : 'x-circle') + U.badge(esc(h.prize), 'muted') + '</div>' +
                '<div class="adm-edit-row__sub">' + esc(U.timeAgo(h.at)) + ' • ' + esc(h.balls) + ' bolas sorteadas</div>' +
              '</div>' +
              '<div class="adm-edit-row__end"><button class="btn btn--ghost btn--sm" type="button" data-action="delete-bingo-history" data-index="' + i + '" title="Excluir este bingo do histórico">' + icon('trash') + 'Excluir</button></div>' +
            '</div>';
          }).join('') + '</div>' +
          '<div class="adm-form-actions"><button class="btn btn--ghost btn--sm" type="button" data-action="clear-bingo-history">' + icon('trash') + 'Limpar todo o histórico</button></div>'
        : '';

      var checkPanel = lc
        ? '<article class="card anim-in" style="--i:5">' +
            cardHead('Última conferência (automática)', 'scan', { right: U.badge(lc.result === 'paid' ? 'Premiada' : (lc.result === 'invalid' ? 'Inválida' : 'Válida'), lc.result === 'paid' ? 'gold' : (lc.result === 'invalid' ? 'muted' : 'online'), lc.result === 'paid' ? 'trophy' : (lc.result === 'invalid' ? 'x-circle' : 'check-circle')) }) +
            '<div class="kv-list">' +
              '<div class="kv-row"><span>Solicitante</span><span>' + esc(lc.nick) + '</span></div>' +
              '<div class="kv-row"><span>Marcadas</span><span>' + esc(lc.marked.length) + ' de 24</span></div>' +
              '<div class="kv-row"><span>Bolas sorteadas no pedido</span><span>' + esc(lc.drawn.length) + '</span></div>' +
              '<div class="kv-row"><span>Marcações corretas</span><span>' + esc(lcData.correct.length) + '</span></div>' +
              '<div class="kv-row"><span>Marcações indevidas</span><span' + (lcData.wrong.length ? ' style="color:var(--c-gold-light)"' : '') + '>' + (lcData.wrong.length ? esc(lcData.wrong.join(', ')) : '0') + '</span></div>' +
              '<div class="kv-row"><span>Números faltantes</span><span>' + (lcData.missing.length ? esc(lcData.missing.join(', ')) : '0') + '</span></div>' +
              '<div class="kv-row"><span>Ainda não sorteados</span><span>' + (lcData.notDrawn.length ? esc(lcData.notDrawn.join(', ')) : '0') + '</span></div>' +
            '</div>' +
            '<div class="adm-subhead">Cartela original</div>' +
            bingoCardHtml(lc.card, lc.marked) +
            (b.pendingCheck
              ? '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="button" data-action="auto-check-bingo">' + icon('scan') + 'Conferir automaticamente</button></div>'
              : '') +
          '</article>'
        : '';

      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Bingo FANATIC', 'bingo', { right: bingoStatusBadge(status) }) +
          '<div class="stat-tiles stat-tiles--mini stat-tiles--4" style="margin-bottom:12px">' +
            U.statTile('trophy', esc(bingoPrizeLabel(ed)), 'Prêmio', { gold: true }) +
            U.statTile('target', drawn.length + '/75', 'Bolas sorteadas') +
            U.statTile('users', U.fmt(cardsCount), 'Cartelas') +
            U.statTile('check-circle', b.winner || '—', 'Ganhador', { gold: !!b.winner }) +
          '</div>' +
          controls +
          (drawn.length ? '<div class="bingo-globe__history" style="margin-top:12px">' + drawn.slice(-10).reverse().map(function (n) { return '<span class="bingo-chip' + (n === drawn[drawn.length - 1] ? ' is-last' : '') + '">' + bingoLetter(n) + '-' + n + '</span>'; }).join('') + '</div>' : '') +
          bingoHistory +
        '</article>' +
        checkPanel +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Configuração do Bingo', 'settings', { right: U.badge(ed.name || 'Bingo', 'gold', 'bingo') }) +
          cfg +
        '</article>';
    } else if (tab === 'logs') {
      var logList = liveLogs.length ? liveLogs : (D.admLogs || []);
      content =
        '<article class="card anim-in" style="--i:3">' +
          cardHead('Logs do sistema', 'file-text', { right: U.badge(logList.length + ' evento' + (logList.length === 1 ? '' : 's') + ' • Tempo real', 'online', 'check-circle') }) +
          (logList.length
            ? '<div>' + logList.map(function (l) {
                return '<div class="ticket-row">' +
                  '<span class="ticket-row__id">' + esc(l.time || '') + '</span>' +
                  '<div class="ticket-row__body"><div class="ticket-row__title" style="font-weight:500">' + esc(l.text) + '</div></div>' +
                  U.badge(l.level || 'INFO', l.tone === 'gold' ? 'live' : 'online') +
                '</div>';
              }).join('') + '</div>'
            : '<div class="empty">' + icon('file-text') + '<strong>Nenhum log ainda</strong><span>Envios de print, compras da Loja, entregas e logins aparecem aqui.</span></div>') +
          '<div class="notice" style="margin-top:12px">' + icon('info') + '<span>Os logs guardam <strong>quem enviou cada partida</strong>, <strong>quais membros pontuaram</strong>, <strong>quem entrou no site</strong> e todas as compras/entregas da Loja.</span></div>' +
        '</article>';
    } else {
      var maxVal = Math.max.apply(null, D.weeklyActivity.map(function (d) { return d.value; }));
      var bars = '<div class="chart-bars" role="img" aria-label="Atividade semanal: partidas por dia">' + D.weeklyActivity.map(function (d) {
        var isMax = d.value === maxVal;
        return '<div class="bar-col' + (isMax ? ' bar-col--gold' : '') + '">' +
          '<span class="bar-col__val">' + d.value + '</span>' +
          '<span class="bar-col__bar" style="--h:' + d.value + '%"></span>' +
          '<span class="bar-col__label">' + esc(d.day) + '</span>' +
        '</div>';
      }).join('') + '</div>';

      var dist = '<div class="dist-list">' + D.modeDistribution.map(function (m) {
        return U.progressBlock(m.label, m.value, m.value + '%', { gold: m.value === Math.max.apply(null, D.modeDistribution.map(function (x) { return x.value; })) });
      }).join('') + '</div>';

      var adminNoticeRows = '';
      if (pendingPrintsAll.length) {
        adminNoticeRows += '<div class="notice" style="margin-bottom:10px">' + icon('scan') + '<span><strong>' + pendingPrintsAll.length + ' print' + (pendingPrintsAll.length > 1 ? 's' : '') + ' aguardando conferência.</strong> Revise os placares enviados pelos membros na aba Partidas. <button class="btn btn--secondary btn--sm" type="button" data-action="adm-tab" data-tab="matches" style="margin-left:6px">' + icon('scan') + 'Abrir Partidas</button></span></div>';
      }
      if (pendingOrders.length) {
        adminNoticeRows += '<div class="notice notice--gold" style="margin-bottom:10px">' + icon('send') + '<span><strong>' + pendingOrders.length + ' pedido' + (pendingOrders.length > 1 ? 's' : '') + ' da Loja aguardando entrega.</strong> Envie a KEY REETFPS ou o PIX na aba Entregas. <button class="btn btn--gold btn--sm" type="button" data-action="adm-tab" data-tab="orders" style="margin-left:6px">' + icon('send') + 'Abrir Entregas</button></span></div>';
        adminNoticeRows += '<div class="list">' + pendingOrders.slice(0, 4).map(function (o) {
          var cash = o.category === 'pbcash';
          return '<div class="list-row">' +
            '<span class="history-row__icon">' + icon(cash ? 'coins' : 'zap') + '</span>' +
            '<div class="list-row__body"><div class="list-row__title">' + esc(o.buyer || '—') + ' comprou ' + esc(o.name) + '</div><div class="list-row__sub">' + esc(o.catLabel || (cash ? 'PB Cash' : 'REETFPS')) + ' • ' + U.fmt(o.price || 0) + ' FG • ' + esc(U.timeAgo(o.at)) + '</div></div>' +
            U.badge(cash ? 'Enviar PIX' : 'Enviar KEY', 'gold', 'send') +
          '</div>';
        }).join('') + '</div>';
      }
      var adminRecentLogs = liveLogs.slice(0, 6).map(function (l) {
        return '<div class="ticket-row">' +
          '<span class="ticket-row__id">' + esc(l.time || '') + '</span>' +
          '<div class="ticket-row__body"><div class="ticket-row__title" style="font-weight:500">' + esc(l.text) + '</div></div>' +
          U.badge(l.level || 'INFO', l.tone === 'gold' ? 'live' : 'online') +
        '</div>';
      }).join('');
      var adminNoticeCard =
        '<article class="card anim-in" style="--i:5">' +
          cardHead('Notificações do ADM', 'bell', { right: U.badge((pendingOrders.length + pendingPrintsAll.length) ? (pendingOrders.length + pendingPrintsAll.length) + ' pendência' + ((pendingOrders.length + pendingPrintsAll.length) > 1 ? 's' : '') : 'Tudo em dia', (pendingOrders.length + pendingPrintsAll.length) ? 'gold' : 'online', (pendingOrders.length + pendingPrintsAll.length) ? 'clock' : 'check') }) +
          (adminNoticeRows || '<div class="notice" style="margin-bottom:10px">' + icon('check-circle') + '<span>Nenhum pedido aguardando entrega. Novas compras de REETFPS/PB Cash e os últimos logs do site aparecem aqui.</span></div>') +
          (adminRecentLogs || '<div class="empty">' + icon('bell') + '<strong>Sem notificações ainda</strong><span>Logins, envios de print e compras da Loja aparecem aqui em tempo real.</span></div>') +
          '<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">' +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-tab" data-tab="orders">' + icon('send') + 'Entregas</button>' +
            '<button class="btn btn--secondary btn--sm" type="button" data-action="adm-tab" data-tab="logs">' + icon('file-text') + 'Ver todos os logs</button>' +
          '</div>' +
        '</article>';

      content =
        '<div class="grid grid--2 anim-in" style="--i:3">' +
          '<article class="card">' + cardHead('Atividade semanal', 'trending-up', { right: U.badge('Partidas por dia', 'muted') }) + bars + '</article>' +
          '<article class="card">' + cardHead('Distribuição de modos', 'target', { right: U.badge('Últimos 7 dias', 'muted') }) + dist +
            '<div class="notice" style="margin-top:14px">' + icon('info') + '<span>O modo <strong>BR 4x4</strong> lidera com 42% das partidas disputadas na semana.</span></div>' +
          '</article>' +
        '</div>' +
        '<article class="card anim-in" style="--i:4">' +
          cardHead('Contas recentes', 'users', { right: '<button class="card__link" type="button" data-action="adm-tab" data-tab="users">Gerenciar usuários' + icon('arrow-right') + '</button>' }) +
          usersTable(D.recentUsers, true) +
        '</article>' +
        adminNoticeCard +
        '<article class="card anim-in" style="--i:5">' +
          cardHead('Atalhos do editor ADM', 'settings') +
          '<div class="chips">' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="orders">' + icon('gift') + 'Adicionar prêmio / Entregas' + (pendingOrders.length ? ' (' + pendingOrders.length + ')' : '') + '</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="matches">' + icon('scan') + 'Partidas' + (pendingPrintsAll.length ? ' (' + pendingPrintsAll.length + ')' : '') + '</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="members">' + icon('wallet') + 'Saldos & giros</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="store">' + icon('bag') + 'Loja por categorias</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="draws">' + icon('ticket') + 'Sorteios</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="awards">' + icon('gift') + 'Premiações</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="season">' + icon('trophy') + 'Temporada & roleta</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="achievements">' + icon('medal') + 'Conquistas</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="players">' + icon('user') + 'Jogadores</button>' +
            '<button class="chip" type="button" data-action="adm-tab" data-tab="bingo">' + icon('bingo') + 'Bingo</button>' +
          '</div>' +
        '</article>' +
        '<article class="card anim-in" style="--i:6">' +
          cardHead('Meta do Clã (POP XP)', 'crown', { right: U.badge('Nível ' + U.clanLevel((S.clan || {}).xp).level + ((S.clan || {}).rank ? ' • TOP ' + S.clan.rank : ''), 'gold', 'crown') }) +
          '<form id="adminClanForm" data-admin-form="clan" novalidate>' +
            '<div class="form-grid">' +
              fld('Nome do clã', '<input class="input" id="clName" name="name" type="text" maxlength="40" value="' + esc((S.clan || {}).name || D.clan.name) + '" placeholder="Ex.: eQuipeeFANATIC" required>', { id: 'clName' }) +
              fld('Patente / divisão do clã', '<input class="input" id="clRankName" name="rankName" type="text" maxlength="40" value="' + esc((S.clan || {}).rankName || D.clan.rankName) + '" placeholder="Ex.: BlackOps Battalion">', { id: 'clRankName' }) +
              fld('XP atual do clã (POP XP)', '<input class="input" id="clXp" name="xp" type="text" inputmode="numeric" value="' + U.fmt((S.clan || {}).xp || 0) + '" placeholder="Ex.: 112.360.164" required>', { id: 'clXp' }) +
              fld('Posição no ranking do clã', '<input class="input" id="clRank" name="rank" type="number" min="0" step="1" inputmode="numeric" value="' + (Number((S.clan || {}).rank) || 0) + '">', { id: 'clRank' }) +
            '</div>' +
            '<div class="kv-list" style="margin-top:10px">' +
              '<div class="kv-row"><span>Nível atual</span><span>' + U.clanLevel((S.clan || {}).xp).level + '</span></div>' +
              '<div class="kv-row"><span>XP do nível</span><span>' + U.fmt(U.clanLevel((S.clan || {}).xp).cur) + '</span></div>' +
              '<div class="kv-row"><span>Próximo nível</span><span>' + (U.clanLevel((S.clan || {}).xp).next != null ? U.fmt(U.clanLevel((S.clan || {}).xp).next) + ' XP' : 'Máximo') + '</span></div>' +
              '<div class="kv-row"><span>Faltam</span><span>' + U.fmt(U.clanLevel((S.clan || {}).xp).toNext) + ' XP</span></div>' +
            '</div>' +
            '<div class="notice" style="margin-top:10px">' + icon('info') + '<span>Atualize o XP manualmente todo dia. A tabela de níveis vai do 1 (Liberado) ao 51 (310.000.000 XP), com +4.000.000 por nível a partir do 2.</span></div>' +
            '<div class="adm-form-actions"><button class="btn btn--primary btn--sm" type="submit">' + icon('check') + 'Salvar XP do clã</button></div>' +
          '</form>' +
        '</article>';
    }

    return head + stats + admNav + content;
  }

  /* ==========================================================================
     REGISTRO DE VIEWS + HELPERS EXPOSTOS
     ========================================================================== */
  window.FANATIC_VIEWS = {
    inicio: viewHome,
    temporada: viewTemporada,
    brasileirao: viewBrasileirao,
    roleta: viewRoleta,
    premiacoes: viewPremiacoes,
    loja: viewLoja,
    sorteios: viewSorteios,
    bingo: viewBingo,
    membro: viewMembro,
    auxiliar: viewAuxiliar,
    adm: viewAdm
  };

  window.FANATIC_HELPERS = {
    getRooms: getRooms,
    findRoom: findRoom,
    drawDeadline: drawDeadline,
    drawTickets: drawTickets,
    goldActive: goldActive,
    pointsActive: pointsActive,
    bonusAmount: bonusAmount,
    seasonPercent: seasonPercent,
    bingoCardHtml: bingoCardHtml,
    mapSummary: mapSummary,
    mapDetailHtml: mapDetailHtml,
    temporadaScoringCard: temporadaScoringCard,
    missionBoard: missionBoard,
    sidebarMissionCard: sidebarMissionCard,
    weeklyHighlights: weeklyHighlights
  };
})();
