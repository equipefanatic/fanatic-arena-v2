/* ==========================================================================
   FANATIC ARENA 2.0 — UI HELPERS
   Funções puras que geram markup padronizado (cards, badges, pódio, etc.).
   ========================================================================== */
(function () {
  'use strict';

  var icon = window.icon;
  var nf = new Intl.NumberFormat('pt-BR');

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmt(n) { return nf.format(Number(n) || 0); }

  function fgMark() { return '<span class="fg-mark" aria-hidden="true">FG</span>'; }

  function fgValue(n, cls) {
    return '<span class="fg-value' + (cls ? ' ' + cls : '') + '">' + fmt(n) + fgMark() + '</span>';
  }

  function avatar(initials, tone, opts) {
    opts = opts || {};
    var classes = ['avatar'];
    if (tone === 'gold') classes.push('avatar--gold');
    if (opts.ring) classes.push(opts.ring === 'gold' ? 'avatar--ring' : 'avatar--ring-' + opts.ring);
    if (opts.status) classes.push('avatar--status');
    if (opts.photo) classes.push('avatar--photo');
    if (opts.cls) classes.push(opts.cls);
    var style = opts.size ? ' style="--av:' + Number(opts.size) + 'px"' : '';
    var photo = opts.photo
      ? '<img class="avatar__img" src="' + esc(opts.photo) + '" alt="" loading="lazy" onerror="this.remove()">'
      : '';
    return '<span class="' + classes.join(' ') + '"' + style + ' aria-hidden="true">' + esc(initials) + photo + '</span>';
  }

  function safeHex(v) {
    var s = String(v == null ? '' : v).trim();
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : '';
  }

  // O 4º parâmetro aceita { badgeBg, badgeText, badgeBorder } para cores personalizadas do selo.
  function badge(text, variant, iconName, style) {
    style = style || {};
    var rules = [];
    var bg = safeHex(style.badgeBg), tx = safeHex(style.badgeText), bd = safeHex(style.badgeBorder);
    if (bg) { rules.push('background:' + bg); rules.push('background-image:none'); }
    if (tx) { rules.push('color:' + tx); rules.push('text-shadow:none'); }
    if (bd) rules.push('border-color:' + bd);
    return '<span class="badge badge--' + (variant || 'muted') + '"' + (rules.length ? ' style="' + rules.join(';') + '"' : '') + '>' + (iconName ? icon(iconName) : '') + esc(text) + '</span>';
  }

  function countdownParts(deadline) {
    var diff = Math.max(0, Number(deadline || 0) - Date.now());
    var s = Math.floor(diff / 1000);
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    return { d: pad(d), h: pad(h), m: pad(m), s: pad(sec) };
  }

  function countdown(deadline, opts) {
    opts = opts || {};
    var p = countdownParts(deadline);
    var cls = 'countdown' + (opts.sm ? ' countdown--sm' : '') + (opts.gold ? ' countdown--gold' : '');
    var cells = [
      ['d', 'dias'], ['h', 'horas'], ['m', 'min'], ['s', 'seg']
    ].map(function (c) {
      return '<span class="countdown__cell"><span class="countdown__value" data-unit="' + c[0] + '">' + p[c[0]] + '</span><span class="countdown__label">' + c[1] + '</span></span>';
    }).join('');
    return '<div class="' + cls + '" data-deadline="' + Number(deadline || 0) + '" role="timer" aria-label="' + esc(opts.label || 'Tempo restante') + '">' + cells + '</div>';
  }

  function progress(pct, opts) {
    opts = opts || {};
    var val = Math.max(0, Math.min(100, Number(pct) || 0));
    var cls = 'progress' + (opts.gold ? ' progress--gold' : '') + (opts.sm ? ' progress--sm' : '') + (opts.lg ? ' progress--lg' : '') + (opts.muted ? ' progress--muted' : '');
    return '<div class="' + cls + '" role="progressbar" aria-valuenow="' + Math.round(val) + '" aria-valuemin="0" aria-valuemax="100"' + (opts.label ? ' aria-label="' + esc(opts.label) + '"' : '') + '><span class="progress__bar" style="--val:' + val + '%"></span></div>';
  }

  function progressBlock(label, pct, valueText, opts) {
    opts = opts || {};
    return '<div class="progress-block">' +
      '<div class="progress-head"><span>' + esc(label) + '</span><strong>' + esc(valueText != null ? valueText : Math.round(pct) + '%') + '</strong></div>' +
      progress(pct, opts) +
      '</div>';
  }

  function pageHead(eyebrow, titleHtml, desc, actionsHtml) {
    return '<div class="page-head">' +
      '<div class="page-head__main">' +
        '<div class="page-head__eyebrow eyebrow">' + eyebrow + '</div>' +
        '<h1 class="page-title">' + titleHtml + '</h1>' +
        (desc ? '<p class="page-desc">' + desc + '</p>' : '') +
      '</div>' +
      (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') +
    '</div>';
  }

  function statTile(iconName, value, label, opts) {
    opts = opts || {};
    var cls = 'stat-tile' + (opts.gold ? ' stat-tile--gold' : '') + (opts.wide ? ' stat-tile--wide' : '') + (opts.cls ? ' ' + opts.cls : '');
    return '<div class="' + cls + '">' +
      '<span class="stat-tile__icon">' + icon(iconName) + '</span>' +
      '<span class="stat-tile__body"><span class="stat-tile__value">' + value + '</span><span class="stat-tile__label">' + esc(label) + '</span></span>' +
    '</div>';
  }

  /* Mascote 3D / fallback emoji. O sprite e a animação vêm de pets3d.js;
     aqui só montamos o elemento com o tamanho e o tipo de animação. */
  var PET_FALLBACK = {
    dragon3d: { name: 'Dragão 3D FANATIC', animation: 'fly', emoji: '🐉' },
    fenix: { name: 'Fênix 3D FANATIC', animation: 'fly', emoji: '🔥' },
    lobo: { name: 'Lobo 3D FANATIC', animation: 'walk', emoji: '🐺' },
    ursinho: { name: 'Urso de Pelúcia 3D', animation: 'idle', emoji: '🧸' },
    elefante: { name: 'Elefante 3D FANATIC', animation: 'walk', emoji: '🐘' },
    pinguim: { name: 'Pinguim 3D FANATIC', animation: 'walk', emoji: '🐧' },
    gato: { name: 'Gato 3D FANATIC', animation: 'idle', emoji: '😺' },
    ourico: { name: 'Ourinho 3D FANATIC', animation: 'run', emoji: '🦔' },
    coelho: { name: 'Coelho 3D FANATIC', animation: 'jump', emoji: '🐰' },
    raposa: { name: 'Ravena 3D FANATIC', animation: 'fly', emoji: '🦊' },
    pegaso: { name: 'Pégaso 3D FANATIC', animation: 'fly', emoji: '✨' }
  };
  function petInfo(id) {
    var key = String(id == null ? '' : id).trim();
    if (!key) return null;
    var defs = (window.FANATIC_PETS && window.FANATIC_PETS.defs) || {};
    return defs[key] || PET_FALLBACK[key] || null;
  }
  function petMarkup(id, opts) {
    if (window.FANATIC_DATA && window.FANATIC_DATA.petsEnabled === false) return '';
    opts = opts || {};
    var key = String(id == null ? '' : id).trim();
    var info = petInfo(key);
    if (!info) return '';
    var safeId = key.replace(/[^a-z0-9_-]/gi, '');
    if (!safeId) return '';
    var anim = String(info.animation || 'fly').replace(/[^a-z0-9_-]/gi, '') || 'fly';
    var size = Math.max(16, Math.min(220, Math.round(Number(opts.size) || 34)));
    var label = opts.label || (info.name + (opts.owner ? ' de ' + opts.owner : ''));
    var cls = 'pet pet--' + safeId + ' pet--' + anim + (opts.cls ? ' ' + opts.cls : '');
    if (opts.roam) {
      /* No ranking o mascote fica solto pelo card inteiro: o wrapper segura o
         espaco do layout e o sprite viaja por dentro (pets3d.js). */
      return '<span class="pet-roam pet-roam--' + anim + (opts.cls ? ' ' + opts.cls : '') + '" data-pet-roam="' + anim + '" style="--pet-size:' + size + 'px">' +
        '<span class="pet pet--' + safeId + ' pet--' + anim + '" data-pet="' + safeId + '" role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '"></span>' +
      '</span>';
    }
    return '<span class="' + cls + '" style="--pet-size:' + size + 'px" data-pet="' + safeId + '" role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '"></span>';
  }

  function podium(top3) {
    var places = { 1: 'Campeão', 2: 'Vice-campeão', 3: '3º lugar' };
    return '<div class="podium" role="list" aria-label="Pódio da temporada">' + top3.map(function (p) {
      var size = p.rank === 1 ? 68 : (p.rank === 2 ? 54 : 50);
      return '<button class="podium__spot podium__spot--' + p.rank + (isMeNick(p.nick) ? ' is-me' : '') + '" role="listitem" type="button" data-action="open-member" data-nick="' + esc(p.nick) + '" title="Ver histórico de ' + esc(p.nick) + '">' +
        '<div class="podium__avatar-wrap">' +
          (p.rank === 1 ? '<span class="podium__crown">' + icon('crown') + '</span>' : '') +
          avatar(p.initials, p.tone || 'green', { size: size, ring: 'gold', photo: p.photo || null }) +
        '</div>' +
        (p.pet ? petMarkup(p.pet, { size: 84, owner: p.nick, cls: 'podium__pet' }) : '') +
        '<div class="podium__name" title="' + esc(p.nick) + '">' + memberPrefixIcons(p, { size: 18, seal: true }) + '<span>' + esc(p.nick) + '</span></div>' +
        '<div class="podium__pts">' + fmt(p.points) + ' pts</div>' +
        '<div class="podium__base"><span class="podium__rank">' + p.rank + '</span>' + (function(){ var mv=(window.FANATIC_DATA&&window.FANATIC_DATA.rankMove&&window.FANATIC_DATA.rankMove[p.nick])||'same'; var mi=mv==='up'?'<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3M3.5 5.5 6 3l2.5 2.5"/></svg>':(mv==='down'?'<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6M3.5 6.5 6 9l2.5-2.5"/></svg>':'<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 6h6"/></svg>'); var ml=mv==='up'?'Subiu':(mv==='down'?'Desceu':'Mesma posição'); return '<span class="rank-move rank-move--'+mv+'" title="'+ml+'" aria-label="'+ml+'">'+mi+'</span>'; })() + '<span class="podium__place">' + places[p.rank] + '</span></div>' +
      '</button>';
    }).join('') + '</div>';
  }

  function memberNameClass(r) {
    if (!r) return '';
    if (r.role === 'Banido' || r.status === 'Bloqueada' || r.status === 'Suspensa') return ' is-banned';
    if (r.role === 'Master') return ' is-master';
    if (r.role === 'Auxiliar') return ' is-aux';
    return ' is-member';
  }

  function isFntcTag(r) {
    var hay = String((r && r.nick) || '') + ' ' + String((r && r.tag) || '');
    return /FNTC|FANATIC/i.test(hay);
  }
  function fntcSeal(r) {
    if (!isFntcTag(r)) return '';
    return '<span class="fntc-seal" title="Membro FNTC / FANATIC" aria-label="Membro FNTC"><img class="fntc-seal__img" src="assets/img/logo-fanatic.png" alt="" width="14" height="14" loading="lazy" decoding="async"></span>';
  }
  /* Patente do Point Blank escolhida pelo membro no painel dele. */
  function pbPatentInfo(key) {
    var k = String(key == null ? '' : key).trim().toLowerCase();
    if (!k) return null;
    var list = (window.FANATIC_DATA && window.FANATIC_DATA.pbPatents) || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].key === k) return list[i];
    return null;
  }
  function pbPatentBadge(key, opts) {
    opts = opts || {};
    var p = pbPatentInfo(key);
    if (!p) return '';
    var size = opts.size || 20;
    var showName = opts.name === true;
    // Só a imagem da patente (sem anel/caixinha dourada); o nome fica no tooltip e no aria-label.
    return '<span class="pbp-badge' + (opts.cls ? ' ' + opts.cls : '') + '" title="Patente PB: ' + esc(p.name) + '">' +
      '<img class="pbp-badge__img" src="' + esc(p.img) + '" alt="' + esc(p.name) + '" width="' + size + '" height="' + size + '" loading="lazy" decoding="async">' +
      (showName ? '<span class="pbp-badge__name">' + esc(p.name) + '</span>' : '') +
    '</span>';
  }
  /* Ícone da patente PB sozinho (sem nome) para exibir antes do nick do membro. */
  function pbPatentIcon(key, opts) {
    opts = opts || {};
    var p = pbPatentInfo(key);
    if (!p) return '';
    var size = Number(opts.size) > 0 ? Number(opts.size) : 18;
    return '<img class="pbp-ico' + (opts.cls ? ' ' + opts.cls : '') + '" src="' + esc(p.img) + '" alt="" title="Patente PB: ' + esc(p.name) + '" width="' + size + '" height="' + size + '" style="width:' + size + 'px;height:' + size + 'px" loading="lazy" decoding="async">';
  }
  function isBannedMember(r) {
    return !!(r && (r.role === 'Banido' || r.status === 'Bloqueada' || r.status === 'Suspensa'));
  }
  function banTag(opts) {
    opts = opts || {};
    var size = Number(opts.size) > 0 ? Number(opts.size) : 18;
    return '<img class="ban-tag' + (opts.cls ? ' ' + opts.cls : '') + '" src="assets/img/tag-banido.png" alt="" title="Conta banida" width="' + size + '" height="' + size + '" style="width:' + size + 'px;height:' + size + 'px" loading="lazy" decoding="async">';
  }
  /* Tags exibidas antes do nick: [banido] + [patente PB] (sem nome da patente). */
  function memberPrefixIcons(r, opts) {
    opts = opts || {};
    var size = Number(opts.size) > 0 ? Number(opts.size) : 18;
    var out = '';
    if (isBannedMember(r)) out += banTag({ size: size, cls: opts.cls });
    if (r && r.pbRank) out += pbPatentIcon(r.pbRank, { size: size, cls: opts.cls });
    else if (opts.seal === true && r && !isBannedMember(r)) out += fntcSeal(r);
    return out;
  }
  function isMeNick(nick) {
    var u = window.FANATIC_DATA && window.FANATIC_DATA.user;
    return !!(u && u.nick && u.nick === nick);
  }

  function rankingMemberTag(r) {
    if (r && r.pbClanLeft === true) return '<span class="cell-user__tag cell-user__tag--left">Saiu do clã</span>';
    if (r && r.pbNewMember === true && r.pbClanLeft !== true) return '<span class="cell-user__tag cell-user__tag--new">Novo membro</span>';
    return '<span class="cell-user__tag">' + esc(r && r.tag != null ? r.tag : '') + '</span>';
  }

  function rankingTable(list, opts) {
    opts = opts || {};
    var compact = !!opts.compact;
    var season = !!opts.season;
    var rows = list.slice(0, opts.limit || list.length).map(function (r, i) {
      var pos = r.rank || (i + 1);
      var rowCls = (pos <= 3 ? 'is-top' + pos : '') + (isMeNick(r.nick) ? ' is-me' : '');
      var cls = rowCls ? ' class="' + rowCls.trim() + '"' : '';
      var rankCls = pos <= 3 ? ' rank-' + pos : '';
      var move = (window.FANATIC_DATA && window.FANATIC_DATA.rankMove && window.FANATIC_DATA.rankMove[r.nick]) || 'same';
      var moveIcon = move === 'up'
        ? '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3M3.5 5.5 6 3l2.5 2.5"/></svg>'
        : (move === 'down'
          ? '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6M3.5 6.5 6 9l2.5-2.5"/></svg>'
          : '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 6h6"/></svg>');
      var moveLabel = move === 'up' ? 'Subiu' : (move === 'down' ? 'Desceu' : 'Mesma posição');
      var moveHtml = '<span class="rank-move rank-move--' + move + '" title="' + moveLabel + '" aria-label="' + moveLabel + '">' + moveIcon + '</span>';
      if (season) {
        var losses = typeof r.losses === 'number' ? r.losses : Math.max(0, (r.matches || 0) - (r.wins || 0));
        return '<tr' + cls + '>' +
          '<td><span class="rank-pos-wrap"><span class="cell-rank' + rankCls + '">' + pos + '</span>' + moveHtml + '</span></td>' +
          '<td><div class="cell-user">' +
            avatar(r.initials, r.tone, { size: 38, photo: r.photo || null, cls: 'ranking-avatar' }) +
            '<div class="cell-user__meta">' + memberPrefixIcons(r, { size: 18, seal: true }) + '<button type="button" class="cell-user__name cell-user__namebtn' + memberNameClass(r) + '" data-action="open-member" data-nick="' + esc(r.nick) + '">' + esc(r.nick) + '</button>' + rankingMemberTag(r) + '</div>' +
            (r.pet ? petMarkup(r.pet, { size: 60, owner: r.nick, cls: 'cell-user__pet', roam: true }) : '') +
          '</div></td>' +
          '<td class="t-right"><strong class="gold-value">' + fmt(r.points) + '</strong></td>' +
          '<td class="t-right hide-xs">' + fmt(r.matches || 0) + '</td>' +
          '<td class="t-right"><span class="rank-win">' + fmt(r.wins || 0) + '</span></td>' +
          '<td class="t-right"><span class="rank-loss">' + fmt(losses) + '</span></td>' +
        '</tr>';
      }
      return '<tr' + cls + '>' +
        '<td><span class="rank-pos-wrap"><span class="cell-rank' + rankCls + '">' + pos + '</span>' + moveHtml + '</span></td>' +
        '<td><div class="cell-user">' +
          avatar(r.initials, r.tone, { size: compact ? 34 : 38, photo: r.photo || null, cls: 'ranking-avatar' }) +
          '<div class="cell-user__meta">' + memberPrefixIcons(r, { size: 18, seal: true }) + '<button type="button" class="cell-user__name cell-user__namebtn' + memberNameClass(r) + '" data-action="open-member" data-nick="' + esc(r.nick) + '">' + esc(r.nick) + '</button>' + (compact ? '' : rankingMemberTag(r)) + '</div>' +
          (r.pet ? petMarkup(r.pet, { size: compact ? 52 : 60, owner: r.nick, cls: 'cell-user__pet', roam: true }) : '') +
        '</div></td>' +
        (compact ? '' : '<td class="t-right hide-sm">' + fmt(r.matches) + '</td><td class="t-right hide-xs">' + fmt(r.wins) + '</td>') +
        '<td class="t-right"><strong class="gold-value">' + fmt(r.points) + '</strong></td>' +
      '</tr>';
    }).join('');
    if (season) {
      return '<div class="table-wrap"><table class="table table--season">' +
        '<thead><tr><th style="width:34px">#</th><th>Nick</th><th class="t-right">PTS</th><th class="t-right hide-xs">Partidas</th><th class="t-right">Vitórias</th><th class="t-right">Derrotas</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div>';
    }
    return '<div class="table-wrap"><table class="table' + (compact ? ' table--compact' : '') + '">' +
      '<thead><tr><th style="width:34px">#</th><th>Membro</th>' + (compact ? '' : '<th class="t-right hide-sm">Partidas</th><th class="t-right hide-xs">Vitórias</th>') + '<th class="t-right">Pontos</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
    '</table></div>';
  }

  function roomStatus(room, deadline) {
    if (room.status === 'finished') return 'finished';
    if (room.status === 'live') return 'live';
    if (room.status === 'full') return 'full';
    if (deadline && Number(deadline) <= Date.now()) return 'live';
    return 'open';
  }

  function achievementInfo(ach, state) {
    var progress = ach.progress;
    if (ach.dynamic === 'spins') progress = state.spins.length;
    if (ach.dynamic === 'prints') {
      progress = (state.matchPrints || []).filter(function (m) { return m.status === 'approved'; }).length;
    }
    if (ach.dynamic === 'wins') progress = Number(window.FANATIC_DATA.user && window.FANATIC_DATA.user.wins) || 0;
    if (ach.dynamic === 'kills') progress = Number(window.FANATIC_DATA.user && window.FANATIC_DATA.user.kills) || 0;
    if (ach.dynamic === 'matches') progress = Number(window.FANATIC_DATA.user && window.FANATIC_DATA.user.matches) || 0;
    if (ach.dynamic === 'top1' || ach.dynamic === 'top2' || ach.dynamic === 'top10') {
      var rank = Number(window.FANATIC_DATA.user && window.FANATIC_DATA.user.rank) || 0;
      progress = ach.dynamic === 'top1' ? (rank === 1 ? 1 : 0)
        : ach.dynamic === 'top2' ? (rank === 2 ? 1 : 0)
        : (rank >= 3 && rank <= 10 ? 1 : 0);
    }
    // "items" conta compras na Loja (inclusive itens consumíveis) ou itens permanentes, o que for maior.
    if (ach.dynamic === 'items') {
      var bought = (state.ledger || []).filter(function (t) {
        return t.type === 'loja' && /^Compra:/.test(String(t.label || ''));
      }).length;
      progress = Math.max(state.ownedItems.length, bought);
    }
    if (ach.dynamic === 'draws') {
      progress = Object.keys(state.tickets).filter(function (k) { return state.tickets[k] > 0; }).length;
    }
    var claimed = state.claimedAchievements.indexOf(ach.id) !== -1;
    var unlocked = progress >= ach.goal;
    return { progress: Math.min(progress, ach.goal), rawProgress: progress, goal: ach.goal, unlocked: unlocked, claimed: claimed };
  }

  function isSameDay(ts, ref) {
    var a = new Date(Number(ts) || 0);
    var b = new Date(ref || Date.now());
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  /* Nível do clã a partir do POP XP (tabela em data.js).
     O progresso é medido dentro da faixa do nível (ex.: nível 1 = 111M → 115M),
     igual ao site oficial; a faixa do nível 1 começa 4M abaixo do nível 2. */
  function clanLevel(xp) {
    var levels = (window.FANATIC_DATA && window.FANATIC_DATA.clanLevels) || [];
    var val = Math.max(0, Number(xp) || 0);
    var level = 1;
    for (var n = 2; n < levels.length; n++) {
      if (levels[n] != null && val >= levels[n]) level = n;
    }
    var cur = level === 1
      ? Math.max(0, (levels[2] || 115000000) - 4000000)
      : (levels[level] || 0);
    var next = levels[level + 1] != null ? levels[level + 1] : null;
    var span = next != null ? Math.max(1, next - cur) : 1;
    var pct = next ? ((val - cur) / span) * 100 : 100;
    return {
      level: level, cur: cur, next: next,
      pct: Math.max(0, Math.min(100, pct)),
      toNext: next ? Math.max(0, next - val) : 0
    };
  }

  function timeAgo(ts) {
    var diff = Math.max(0, Date.now() - Number(ts || 0));
    var min = Math.floor(diff / 60000);
    if (min < 1) return 'Agora';
    if (min < 60) return 'Há ' + min + ' min';
    var h = Math.floor(min / 60);
    if (h < 24) return 'Há ' + h + ' h';
    var d = Math.floor(h / 24);
    return 'Há ' + d + (d === 1 ? ' dia' : ' dias');
  }

  // Converte "AAAA-MM-DD HH:MM" (UTC, como na exportação) para "DD/MM/AAAA HH:MM".
  function dateTime(value) {
    if (!value) return '—';
    var parts = String(value).split(' ');
    var d = parts[0].split('-');
    if (d.length !== 3) return String(value);
    return d[2] + '/' + d[1] + '/' + d[0] + (parts[1] ? ' ' + parts[1] : '');
  }

  function patenteName(value) {
    var m = /^pb-(\d+)$/i.exec(String(value == null ? '' : value).trim());
    if (!m) return value ? String(value) : '—';
    var map = (window.FANATIC_DATA && window.FANATIC_DATA.pbRanks) || {};
    var n = parseInt(m[1], 10);
    return map[n] || ('PB-' + n);
  }

  function patenteFull(value) {
    var m = /^pb-(\d+)$/i.exec(String(value == null ? '' : value).trim());
    if (!m) return value ? String(value) : '—';
    return patenteName(value) + ' (PB-' + parseInt(m[1], 10) + ')';
  }

  /* Situação de promoção de um item da Loja.
     promoMode: 'time' (cronômetro até promoEndsAt) ou 'units' (termina ao
     atingir promoUnits compras). O contador de vendas fica em S.promoSold,
     separado por campanha (id do produto + promoCampaign) para nunca misturar
     promoções antigas com novas. Quando a promoção termina, o item volta a
     custar o preço antigo (oldPrice). */
  function productPromo(p, S) {
    p = p || {};
    var basePrice = Math.max(0, Number(p.price) || 0);
    var oldPrice = Math.max(0, Number(p.oldPrice) || 0);
    var active = p.promoActive === true;
    var mode = p.promoMode === 'units' ? 'units' : 'time';
    var campaign = String(p.promoCampaign || '0');
    var key = String(p.id || '') + ':' + campaign;
    var sold = 0;
    var map = S && S.promoSold && typeof S.promoSold === 'object' ? S.promoSold : null;
    if (map && map[key] != null) sold = Math.max(0, Math.round(Number(map[key]) || 0));
    var endsAt = Math.max(0, Number(p.promoEndsAt) || 0);
    var limit = Math.max(0, Math.round(Number(p.promoUnits) || 0));
    var now = Date.now();
    var running = false, expired = false, exhausted = false;
    if (active) {
      if (mode === 'units') {
        exhausted = limit <= 0 || sold >= limit;
        running = !exhausted;
      } else {
        expired = !(endsAt > now);
        running = !expired;
      }
    }
    var price = active && !running ? (oldPrice > 0 ? oldPrice : basePrice) : basePrice;
    var showOld = running && oldPrice > basePrice;
    var discount = showOld ? Math.max(1, Math.round((1 - basePrice / oldPrice) * 100)) : 0;
    return {
      active: active, running: running, mode: mode, key: key, campaign: campaign,
      sold: sold, endsAt: endsAt, limit: limit,
      left: mode === 'units' ? Math.max(0, limit - sold) : 0,
      price: price, basePrice: basePrice, oldPrice: oldPrice, showOld: showOld,
      discount: discount, expired: expired, exhausted: exhausted,
      msLeft: mode === 'time' ? Math.max(0, endsAt - now) : 0
    };
  }

  function promoLeftText(ms) {
    ms = Math.max(0, Number(ms) || 0);
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    function pad(v) { return (v < 10 ? '0' : '') + v; }
    if (d > 0) return d + 'd ' + pad(h) + 'h ' + pad(m) + 'm';
    return pad(h) + 'h ' + pad(m) + 'm ' + pad(s) + 's';
  }

  /* ==========================================================================
     META AUTOMÁTICA DE PATENTE PB
     Calcula, para qualquer membro do clã (mesmo sem conta no site), a patente
     atual e a próxima patente usando o XP oficial sincronizado e a escada de
     XP das patentes (FANATIC_DATA.pbRankLadder).
     ========================================================================== */
  function pbNormRankName(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function pbSlugRankName(s) {
    return pbNormRankName(s).replace(/\s+/g, '-');
  }
  function pbCatalogByName(D, name) {
    var n = pbNormRankName(name);
    if (!n) return null;
    var list = D.pbPatents || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && pbNormRankName(list[i].name) === n) return list[i];
    }
    return null;
  }
  function pbMemberOverrideFor(S, nick) {
    var D = window.FANATIC_DATA || {};
    var canon = D.canonicalNick ? D.canonicalNick(nick) : nick;
    var nk = String(nick || '').trim().toLowerCase();
    var A = (S && S.adminData && S.adminData.members) || {};
    var key = Object.keys(A).filter(function (k) {
      var mn = A[k] && A[k].nick ? A[k].nick : k;
      var c = D.canonicalNick ? D.canonicalNick(mn) : mn;
      return mn === nick || c === canon || String(mn).toLowerCase() === nk;
    })[0];
    return key ? A[key] : null;
  }
  function pbAutoGoal(S, nick) {
    var D = window.FANATIC_DATA || {};
    var useNick = nick || (S && S.session && S.session.nick) || (D.user && D.user.nick) || '';
    if (!useNick) return null;
    var ov = pbMemberOverrideFor(S, useNick);
    if (!ov || ov.pbClanLeft === true) return null;
    var officialXp = Math.max(0, Math.round(Number(ov.pbXp) || 0));
    var xpEstimated = !(officialXp > 0);
    var ladder = Array.isArray(D.pbRankLadder) ? D.pbRankLadder : [];
    if (!ladder.length) return null;
    var officialRankName = String(ov.pbOfficialRank || '').trim();
    if (!officialRankName && ov.pbRank) {
      var curCatName = pbPatentInfo(ov.pbRank);
      if (curCatName) officialRankName = curCatName.name;
    }
    var idx = -1;
    var targetNorm = pbNormRankName(officialRankName);
    for (var i = 0; i < ladder.length; i++) {
      if (ladder[i] && pbNormRankName(ladder[i].name) === targetNorm) { idx = i; break; }
    }
    if (idx < 0 && ov.pbRank) {
      var curCatFb = pbPatentInfo(ov.pbRank);
      if (curCatFb) {
        var tn2 = pbNormRankName(curCatFb.name);
        for (var j = 0; j < ladder.length; j++) {
          if (ladder[j] && pbNormRankName(ladder[j].name) === tn2) { idx = j; break; }
        }
      }
    }
    if (idx < 0) return null;
    var curRank = ladder[idx];
    var curPat = (ov.pbRank && pbPatentInfo(ov.pbRank)) || pbCatalogByName(D, curRank.name);
    // Sem XP público (personagem inativo no PB): usa o XP mínimo da patente atual como base.
    var effectiveXp = xpEstimated ? Math.max(0, Math.round(Number(curRank.xp) || 0)) : officialXp;
    var nextIdx = idx + 1;
    while (nextIdx < ladder.length && Number(ladder[nextIdx].xp) <= effectiveXp) nextIdx++;
    var nextRank = ladder[nextIdx] || null;
    var targetRankName = nextRank ? nextRank.name : curRank.name;
    var targetXp = nextRank ? Math.max(1, Math.round(Number(nextRank.xp) || 0)) : Math.max(1, effectiveXp);
    var startXp = Math.min(effectiveXp, Math.max(0, Math.round(Number(curRank.xp) || 0)));
    var nextPat = nextRank ? pbCatalogByName(D, nextRank.name) : curPat;
    var now = Date.now();
    return {
      auto: true,
      xpEstimated: xpEstimated,
      fromKey: curPat ? curPat.key : ('ladder:' + pbSlugRankName(curRank.name)),
      fromLabel: curRank.name,
      fromStars: curPat ? (Number(curPat.stars) || 0) : 0,
      toKey: nextPat ? nextPat.key : ('ladder:' + pbSlugRankName(targetRankName)),
      toLabel: targetRankName,
      toStars: nextPat ? (Number(nextPat.stars) || 0) : 0,
      baseXp: startXp,
      targetXp: targetXp,
      mode: 'days',
      daysGoal: 30,
      perDayGoal: 0,
      startAt: now,
      entries: [],
      createdAt: now,
      updatedAt: now,
      maxed: !nextRank
    };
  }

  window.UI = {
    esc: esc,
    fmt: fmt,
    fgMark: fgMark,
    fgValue: fgValue,
    avatar: avatar,
    badge: badge,
    petMarkup: petMarkup,
    countdown: countdown,
    countdownParts: countdownParts,
    progress: progress,
    progressBlock: progressBlock,
    pageHead: pageHead,
    statTile: statTile,
    podium: podium,
    rankingTable: rankingTable,
    roomStatus: roomStatus,
    achievementInfo: achievementInfo,
    isSameDay: isSameDay,
    clanLevel: clanLevel,
    timeAgo: timeAgo,
    dateTime: dateTime,
    patenteName: patenteName,
    patenteFull: patenteFull,
    pbPatentInfo: pbPatentInfo,
    pbPatentBadge: pbPatentBadge,
    pbPatentIcon: pbPatentIcon,
    isBannedMember: isBannedMember,
    banTag: banTag,
    memberPrefixIcons: memberPrefixIcons,
    productPromo: productPromo,
    promoLeftText: promoLeftText,
    pbAutoGoal: pbAutoGoal,
    pbNormRankName: pbNormRankName
  };
})();
