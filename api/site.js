'use strict';
const { sql } = require('../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../server/lib/http');
const auth = require('../server/lib/auth');

/* Estado compartilhado do site: leitura pública e escrita só do Master. */
function canManage(acc) {
  if (!acc) return false;
  if (String(acc.role || '').toLowerCase() === 'master') return true;
  const master = String(process.env.MASTER_NICK || 'neghajufntc').normalize('NFKC').trim().toLowerCase();
  return String(acc.nick || '').normalize('NFKC').trim().toLowerCase() === master;
}

/* Membro só mexe nos próprios envios de print. Não pode aprovar, nem alterar
   pontos/FG, nem apagar prints de outros; o ADM continua decidindo o status. */
function normNick(v) { return String(v || '').normalize('NFKC').trim().toLowerCase(); }

/* ---------- Renomear membro (nick + ID/login + referências) ---------- */
function cleanNewNick(v) {
  const s = String(v == null ? '' : v).trim();
  if (s.length < 2 || s.length > 32) return '';
  if (/[;\u0000-\u001f\u007f]/.test(s)) return '';
  return s;
}
function escapeRegExp(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function replaceOldNickText(text, variants, newNick) {
  let out = String(text == null ? '' : text);
  if (!out) return out;
  variants.forEach(function (v) {
    if (!v || v === newNick) return;
    try {
      const re = new RegExp('(?<![\\p{L}\\p{N}_])' + escapeRegExp(v) + '(?![\\p{L}\\p{N}_])', 'gu');
      out = out.replace(re, function () { return newNick; });
    } catch (e) {
      const re2 = new RegExp('(^|[^A-Za-z0-9_])' + escapeRegExp(v) + '(?![A-Za-z0-9_])', 'g');
      out = out.replace(re2, function (m, pre) { return pre + newNick; });
    }
  });
  return out;
}
function mergeAuxWallet(a, b) {
  a = a && typeof a === 'object' ? a : {};
  b = b && typeof b === 'object' ? b : {};
  return {
    fg: (Number(a.fg) || 0) + (Number(b.fg) || 0),
    spins: (Number(a.spins) || 0) + (Number(b.spins) || 0),
    at: Math.max(Number(a.at) || 0, Number(b.at) || 0)
  };
}
function mergeGivenEntry(a, b) {
  a = a && typeof a === 'object' ? a : {};
  b = b && typeof b === 'object' ? b : {};
  return { fg: (Number(a.fg) || 0) + (Number(b.fg) || 0), spins: (Number(a.spins) || 0) + (Number(b.spins) || 0) };
}
function mergeGivenMaps(a, b) {
  const out = Object.assign({}, a && typeof a === 'object' ? a : {});
  Object.keys(b && typeof b === 'object' ? b : {}).forEach(function (k) {
    out[k] = out[k] ? mergeGivenEntry(out[k], b[k]) : b[k];
  });
  return out;
}

/* Reescreve todas as referências do nick antigo no estado compartilhado. */
function applyRenameToSite(site, oldKey, oldVariants, newNick, newKey) {
  const out = site && typeof site === 'object' && !Array.isArray(site) ? site : {};
  const oldSet = {};
  (oldVariants || []).forEach(function (v) { if (v) oldSet[String(v)] = true; });
  const isOld = function (v) { return v != null && (normNick(v) === oldKey || oldSet[String(v)] === true); };
  function moveKeys(obj, to, merge) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    Object.keys(obj).forEach(function (k) {
      if (normNick(k) !== oldKey) return;
      const val = obj[k];
      delete obj[k];
      if (Object.prototype.hasOwnProperty.call(obj, to)) {
        if (merge) obj[to] = merge(obj[to], val);
      } else {
        obj[to] = val;
      }
    });
    return obj;
  }
  const A = (out.adminData && typeof out.adminData === 'object' && !Array.isArray(out.adminData)) ? out.adminData : null;
  if (A) {
    if (A.members && typeof A.members === 'object' && !Array.isArray(A.members)) {
      let moved = null;
      Object.keys(A.members).forEach(function (k) {
        if (normNick(k) !== oldKey) return;
        moved = moved ? Object.assign({}, moved, A.members[k]) : A.members[k];
        delete A.members[k];
      });
      if (moved) {
        A.members[newNick] = Object.assign({}, moved, A.members[newNick] && typeof A.members[newNick] === 'object' ? A.members[newNick] : {}, { nick: newNick });
      } else if (A.members[newNick] && typeof A.members[newNick] === 'object') {
        A.members[newNick].nick = newNick;
      }
    }
    if (A.playerNicks && typeof A.playerNicks === 'object' && !Array.isArray(A.playerNicks)) {
      Object.keys(A.playerNicks).forEach(function (id) {
        const ov = A.playerNicks[id];
        if (!ov || typeof ov !== 'object') return;
        if (isOld(ov.nick)) {
          const aliases = Array.isArray(ov.aliases) ? ov.aliases.slice() : [];
          (oldVariants || []).forEach(function (v) { if (v && v !== newNick && aliases.indexOf(v) === -1) aliases.push(v); });
          ov.nick = newNick;
          ov.aliases = aliases;
        }
      });
    }
    if (A.rankMove && typeof A.rankMove === 'object') {
      ['seen', 'prev'].forEach(function (k) { moveKeys(A.rankMove[k], newNick); });
    }
    const renames = (A.renames && typeof A.renames === 'object' && !Array.isArray(A.renames)) ? A.renames : {};
    Object.keys(renames).forEach(function (k) { if (normNick(renames[k]) === oldKey) renames[k] = newNick; });
    renames[oldKey] = newNick;
    A.renames = renames;
    if (Array.isArray(A.logs)) A.logs.forEach(function (e) { if (e && typeof e.text === 'string') e.text = replaceOldNickText(e.text, oldVariants, newNick); });
  }
  if (Array.isArray(out.siteLogs)) out.siteLogs.forEach(function (e) { if (e && typeof e.text === 'string') e.text = replaceOldNickText(e.text, oldVariants, newNick); });

  const learning = (out.learning && typeof out.learning === 'object' && !Array.isArray(out.learning)) ? out.learning : null;
  if (learning) {
    const aliases = (learning.nickAliases && typeof learning.nickAliases === 'object' && !Array.isArray(learning.nickAliases)) ? learning.nickAliases : {};
    Object.keys(aliases).forEach(function (k) { if (isOld(aliases[k])) aliases[k] = newNick; });
    (oldVariants || []).forEach(function (v) { if (v && v !== newNick) aliases[v] = newNick; });
    learning.nickAliases = aliases;
    out.learning = learning;
  }

  if (out.reactions && typeof out.reactions === 'object' && !Array.isArray(out.reactions)) {
    const rx = out.reactions;
    Object.keys(rx).forEach(function (tKey) {
      const voters = rx[tKey];
      if (!voters || typeof voters !== 'object' || Array.isArray(voters)) {
        if (normNick(tKey) === oldKey) delete rx[tKey];
        return;
      }
      Object.keys(voters).forEach(function (vKey) {
        if (normNick(vKey) !== oldKey) return;
        const counts = voters[vKey] || {};
        delete voters[vKey];
        const dest = voters[newKey] && typeof voters[newKey] === 'object' ? voters[newKey] : (voters[newKey] = {});
        Object.keys(counts).forEach(function (r) {
          const n = Math.max(Number(dest[r]) || 0, Number(counts[r]) || 0);
          if (n > 0) dest[r] = n;
        });
      });
      if (normNick(tKey) === oldKey) {
        delete rx[tKey];
        const dest = rx[newKey] && typeof rx[newKey] === 'object' ? rx[newKey] : (rx[newKey] = {});
        Object.keys(voters).forEach(function (vKey) {
          const counts = voters[vKey] || {};
          const cur = dest[vKey] && typeof dest[vKey] === 'object' ? dest[vKey] : (dest[vKey] = {});
          Object.keys(counts).forEach(function (r) {
            const n = Math.max(Number(cur[r]) || 0, Number(counts[r]) || 0);
            if (n > 0) cur[r] = n;
          });
        });
      }
    });
  }

  if (out.mascots && typeof out.mascots === 'object' && !Array.isArray(out.mascots)) moveKeys(out.mascots, newKey);
  if (out.auxWallets && typeof out.auxWallets === 'object' && !Array.isArray(out.auxWallets)) moveKeys(out.auxWallets, newNick, mergeAuxWallet);
  if (out.auxGiven && typeof out.auxGiven === 'object' && !Array.isArray(out.auxGiven)) {
    moveKeys(out.auxGiven, newKey, mergeGivenMaps);
    Object.keys(out.auxGiven).forEach(function (fromKey) {
      const inner = out.auxGiven[fromKey];
      if (inner && typeof inner === 'object' && !Array.isArray(inner)) moveKeys(inner, newKey, mergeGivenEntry);
    });
  }
  if (Array.isArray(out.auxGrants)) out.auxGrants.forEach(function (g) {
    if (!g || typeof g !== 'object') return;
    if (isOld(g.from)) g.from = newNick;
    if (isOld(g.to)) g.to = newNick;
  });
  if (Array.isArray(out.newPlayers)) out.newPlayers.forEach(function (p) { if (p && isOld(p.nick)) p.nick = newNick; });
  if (Array.isArray(out.storeOrders)) out.storeOrders.forEach(function (o) { if (o && isOld(o.buyer)) o.buyer = newNick; });
  if (out.drawResults && typeof out.drawResults === 'object' && !Array.isArray(out.drawResults)) {
    Object.keys(out.drawResults).forEach(function (id) { const r = out.drawResults[id]; if (r && isOld(r.winner)) r.winner = newNick; });
  }
  if (out.bingo && typeof out.bingo === 'object' && !Array.isArray(out.bingo)) {
    const b = out.bingo;
    if (Array.isArray(b.allowed)) b.allowed = b.allowed.map(function (n) { return isOld(n) ? newNick : n; });
    if (b.cards && typeof b.cards === 'object' && !Array.isArray(b.cards)) moveKeys(b.cards, newNick);
    if (b.checksUsed && typeof b.checksUsed === 'object' && !Array.isArray(b.checksUsed)) moveKeys(b.checksUsed, newNick, function (a, c) { return Math.max(Number(a) || 0, Number(c) || 0); });
    if (isOld(b.winner)) b.winner = newNick;
    if (b.pendingCheck && typeof b.pendingCheck === 'object' && isOld(b.pendingCheck.nick)) b.pendingCheck.nick = newNick;
    if (b.lastCheck && typeof b.lastCheck === 'object' && isOld(b.lastCheck.nick)) b.lastCheck.nick = newNick;
    if (Array.isArray(b.history)) b.history.forEach(function (h) { if (h && isOld(h.winner)) h.winner = newNick; });
  }
  if (Array.isArray(out.matchPrints)) out.matchPrints.forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    if (isOld(p.owner)) p.owner = newNick;
    if (Array.isArray(p.awards)) p.awards.forEach(function (a) { if (a && isOld(a.nick)) a.nick = newNick; });
    if (p.credited && typeof p.credited === 'object' && !Array.isArray(p.credited)) {
      Object.keys(p.credited).forEach(function (k) {
        if (!isOld(k)) return;
        const v = p.credited[k];
        delete p.credited[k];
        const mergedCredit = !!(p.credited[newNick] || v);
        p.credited[newNick] = mergedCredit;
      });
    }
    const an = p.analysis;
    if (an && typeof an === 'object') {
      if (Array.isArray(an.players)) an.players.forEach(function (pl) {
        if (!pl || typeof pl !== 'object') return;
        if (isOld(pl.matchedNick)) pl.matchedNick = newNick;
        if (isOld(pl.readNick)) pl.readNick = newNick;
      });
      if (Array.isArray(an.issues)) an.issues = an.issues.map(function (s) { return typeof s === 'string' ? replaceOldNickText(s, oldVariants, newNick) : s; });
      if (typeof an.signature === 'string') an.signature = replaceOldNickText(an.signature, oldVariants, newNick);
      if (typeof an.note === 'string') an.note = replaceOldNickText(an.note, oldVariants, newNick);
    }
    ['statusNote', 'rejectNote', 'stage'].forEach(function (k) {
      if (typeof p[k] === 'string') p[k] = replaceOldNickText(p[k], oldVariants, newNick);
    });
  });
  return out;
}

async function renameMemberRecord(rawOldNick, rawNewNick) {
  const oldInput = String(rawOldNick == null ? '' : rawOldNick).trim();
  const newNick = cleanNewNick(rawNewNick);
  if (!oldInput) return { ok: false, status: 400, error: 'Informe o nick/ID atual' };
  if (!newNick) return { ok: false, status: 400, error: 'Nick inválido: use de 2 a 32 caracteres, sem ";"' };
  const oldKey = normNick(oldInput);
  const newKey = normNick(newNick);
  if (!oldKey) return { ok: false, status: 400, error: 'Nick atual inválido' };
  if (oldKey === newKey && oldInput === newNick) return { ok: false, status: 400, error: 'O novo nick é igual ao atual' };

  const player = (await sql`select id, nick, nick_key from players where nick_key = ${oldKey} limit 1`)[0] || null;
  let conflict = null;
  if (player) conflict = (await sql`select id, nick from players where nick_key = ${newKey} and id <> ${player.id} limit 1`)[0] || null;
  else conflict = (await sql`select id, nick from players where nick_key = ${newKey} limit 1`)[0] || null;
  if (conflict) return { ok: false, status: 409, error: 'Este nick/ID já pertence a outro jogador' };

  const row = (await sql`select data from site_state where id = 1 limit 1`)[0];
  const site = row && row.data && typeof row.data === 'object' ? JSON.parse(JSON.stringify(row.data)) : {};
  const A = site.adminData && typeof site.adminData === 'object' && !Array.isArray(site.adminData) ? site.adminData : null;
  const adminMatchKeys = (A && A.members && typeof A.members === 'object') ? Object.keys(A.members).filter(function (k) { return normNick(k) === oldKey; }) : [];
  const adminNewExists = (A && A.members && typeof A.members === 'object') ? Object.keys(A.members).some(function (k) { return normNick(k) === newKey && normNick(k) !== oldKey; }) : false;
  if (adminNewExists) return { ok: false, status: 409, error: 'Já existe um membro com este nick' };
  // Nicks antigos continuam como alias de login/busca e ficam reservados.
  if (newKey !== oldKey && A && A.renames && typeof A.renames === 'object' && !Array.isArray(A.renames)) {
    const reserved = Object.keys(A.renames).some(function (k) { return normNick(k) === newKey; });
    if (reserved) return { ok: false, status: 409, error: 'Este nick/ID foi usado por outro membro e está reservado como alias' };
  }
  if (!player && !adminMatchKeys.length) {
    return { ok: false, status: 404, error: 'Nick/ID não encontrado' };
  }

  const variants = [];
  const addVariant = function (v) { v = String(v == null ? '' : v).trim(); if (v && variants.indexOf(v) === -1) variants.push(v); };
  addVariant(oldInput);
  if (player) addVariant(player.nick);
  if (A && A.members) Object.keys(A.members).forEach(function (k) { if (normNick(k) === oldKey) addVariant(k); });
  if (A && A.playerNicks) Object.keys(A.playerNicks).forEach(function (id) { const ov = A.playerNicks[id]; if (ov && normNick(ov.nick) === oldKey) addVariant(ov.nick); });
  if (A && A.renames) Object.keys(A.renames).forEach(function (k) { if (normNick(A.renames[k]) === oldKey) addVariant(A.renames[k]); });

  applyRenameToSite(site, oldKey, variants, newNick, newKey);

  // Registro de auditoria no painel e no histórico público.
  const now = Date.now();
  const d = new Date(now);
  const entry = {
    id: 'log-rename-' + now.toString(36) + '-' + Math.floor(Math.random() * 900 + 100),
    at: now, time: ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2),
    level: 'GOLD', tone: 'gold',
    text: 'Nick/ID alterado pelo ADM: ' + oldInput + ' → ' + newNick + '.'
  };
  if (A) {
    A.logs = Array.isArray(A.logs) ? A.logs : [];
    A.logs.unshift(entry);
    if (A.logs.length > 30) A.logs.length = 30;
  }
  site.siteLogs = Array.isArray(site.siteLogs) ? site.siteLogs : [];
  site.siteLogs.unshift(entry);
  if (site.siteLogs.length > 150) site.siteLogs.length = 150;

  if (player) {
    try {
      await sql`update players set nick = ${newNick}, nick_key = ${newKey} where id = ${player.id}`;
    } catch (err) {
      if (err && err.code === '23505') return { ok: false, status: 409, error: 'Este nick/ID já pertence a outro jogador' };
      throw err;
    }
  }
  // Quem foi recrutado por este nick continua vinculado ao auxiliar renomeado.
  const recruited = await sql`select id, aux_nick from accounts where aux_nick is not null limit 1000`;
  for (let i = 0; i < recruited.length; i++) {
    if (normNick(recruited[i].aux_nick) === oldKey) {
      await sql`update accounts set aux_nick = ${newNick} where id = ${recruited[i].id}`;
    }
  }
  const saved = (await sql`
    insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(site)}::jsonb, now())
    on conflict (id) do update set data = excluded.data, updated_at = now()
    returning updated_at`)[0];
  return { ok: true, nick: newNick, oldNick: variants[0] || oldInput, account: !!player, updatedAt: saved ? saved.updated_at : null };
}

/* Migração única pedida pelo cliente: OrDepFANATIC vira OrDepFNTC. */
const LEGACY_RENAME = { from: 'OrDepFANATIC', to: 'OrDepFNTC', marker: 'renameOrDepFNTC' };
let legacyRenameChecked = false;
async function runLegacyRename() {
  if (legacyRenameChecked) return;
  try {
    const row = (await sql`select data from site_state where id = 1 limit 1`)[0];
    const data = row && row.data && typeof row.data === 'object' ? row.data : {};
    if (data.__migrations && data.__migrations[LEGACY_RENAME.marker]) { legacyRenameChecked = true; return; }
    const res = await renameMemberRecord(LEGACY_RENAME.from, LEGACY_RENAME.to);
    if (res && res.ok === false && res.status !== 404) return;
    const upd = (await sql`select data from site_state where id = 1 limit 1`)[0];
    const d2 = upd && upd.data && typeof upd.data === 'object' ? JSON.parse(JSON.stringify(upd.data)) : {};
    d2.__migrations = Object.assign({}, d2.__migrations || {}, { [LEGACY_RENAME.marker]: Date.now() });
    await sql`update site_state set data = ${JSON.stringify(d2)}::jsonb where id = 1`;
    legacyRenameChecked = true;
  } catch (e) { /* não bloqueia o site */ }
}

/* Logs compartilhados (visíveis a todos): só entram novos registros; nunca
   sobrescrevem nem apagam entradas já gravadas no servidor. */
function cleanLogEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const text = String(e.text || '').trim().slice(0, 400);
  if (!text) return null;
  const at = Number(e.at) || Date.now();
  const level = ['INFO', 'GOLD', 'WARN', 'ERRO'].indexOf(String(e.level || 'INFO').toUpperCase()) !== -1
    ? String(e.level || 'INFO').toUpperCase() : 'INFO';
  const tone = ['neon', 'gold', 'muted', 'live'].indexOf(String(e.tone || 'neon')) !== -1
    ? String(e.tone || 'neon') : 'neon';
  const id = String(e.id || '').slice(0, 80) || ('log-' + at + '-' + text.slice(0, 24));
  return { id: id, at: at, time: String(e.time || '').slice(0, 12), level: level, tone: tone, text: text };
}

function mergeSiteLogs(serverLogs, incomingLogs) {
  const out = [];
  const seen = {};
  const add = function (list) {
    if (!Array.isArray(list)) return;
    list.forEach(function (e) {
      const c = cleanLogEntry(e);
      if (!c || seen[c.id]) return;
      seen[c.id] = true;
      out.push(c);
    });
  };
  // Banco primeiro: um membro não consegue sobrescrever log existente pelo id.
  add(serverLogs);
  add(incomingLogs);
  out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
  return out.slice(0, 150);
}

/* IDs de pedidos excluídos pelo ADM: impedem que snapshots antigos (inclusive
   de membros) recriem o pedido no servidor ou no painel do membro. */
function cleanOrderIdList(list) {
  const out = [];
  const seen = {};
  (Array.isArray(list) ? list : []).forEach(function (id) {
    const s = String(id || '').trim().slice(0, 60);
    if (!s || seen[s]) return;
    seen[s] = true;
    out.push(s);
  });
  return out.slice(0, 300);
}

/* Pedidos da Loja (entrega manual de REETFPS/PB Cash). Na visão pública só
   ficam os pedidos do próprio comprador; o Master recebe todos. */
function cleanOrder(o, buyer, allowDelivery) {
  if (!o || typeof o !== 'object') return null;
  const category = String(o.category || '') === 'reetfps' ? 'reetfps'
    : (String(o.category || '') === 'pbcash' ? 'pbcash' : '');
  if (!category) return null;
  const id = String(o.id || '').slice(0, 60);
  const productId = String(o.productId || '').slice(0, 80);
  const name = String(o.name || '').slice(0, 100);
  if (!id || !productId || !name) return null;
  const out = {
    id: id,
    at: Number(o.at) || Date.now(),
    buyer: String(buyer || o.buyer || '').trim().slice(0, 60),
    productId: productId,
    name: name,
    category: category,
    catLabel: category === 'reetfps' ? 'REETFPS' : 'PB Cash',
    price: Math.max(0, Math.round(Number(o.price) || 0)),
    currency: 'fg',
    status: 'pending',
    pixKey: category === 'pbcash' ? String(o.pixKey || '').trim().slice(0, 160) : '',
    prize: '',
    deliveredAt: null,
    deliveredBy: null
  };
  if (allowDelivery && String(o.status) === 'delivered') {
    out.status = 'delivered';
    out.prize = String(o.prize || '').trim().slice(0, 500);
    out.deliveredAt = Number(o.deliveredAt) || Date.now();
    out.deliveredBy = String(o.deliveredBy || '').slice(0, 60);
  }
  return out;
}

function mergeOrdersForMaster(serverOrders, incomingOrders) {
  const byId = {};
  const ids = [];
  const upsert = function (o) {
    const c = cleanOrder(o, o && o.buyer, true);
    if (!c) return;
    const prev = byId[c.id];
    if (!prev) {
      byId[c.id] = c;
      ids.push(c.id);
      return;
    }
    // Entrega já registrada nunca regride por um snapshot antigo do painel.
    if (prev.status === 'delivered') return;
    if (c.status === 'delivered') { byId[c.id] = c; return; }
    if (!c.pixKey && prev.pixKey) c.pixKey = prev.pixKey;
    byId[c.id] = c;
  };
  // Servidor primeiro; o snapshot do Master só entrega/atualiza pedidos.
  (Array.isArray(serverOrders) ? serverOrders : []).forEach(upsert);
  (Array.isArray(incomingOrders) ? incomingOrders : []).forEach(upsert);
  return ids.map(function (id) { return byId[id]; })
    .sort(function (a, b) { return (b.at || 0) - (a.at || 0); })
    .slice(0, 150);
}

/* Reações do histórico do jogador: 4 emojis por jogador, separados por votante.
   Mantém o formato espelhado no cliente (assets/js/app.js). */
const REACTION_KEYS = ['heart', 'laugh', 'fire', 'clap'];
function cleanReactions(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let targets = 0;
  const targetKeys = Object.keys(raw);
  for (let i = 0; i < targetKeys.length && targets < 300; i++) {
    const tKey = normNick(targetKeys[i]).slice(0, 60);
    if (!tKey) continue;
    const votersRaw = raw[targetKeys[i]];
    if (!votersRaw || typeof votersRaw !== 'object' || Array.isArray(votersRaw)) continue;
    const voters = {};
    let any = false;
    const voterKeys = Object.keys(votersRaw);
    for (let j = 0; j < voterKeys.length && j < 300; j++) {
      const vKey = normNick(voterKeys[j]).slice(0, 60);
      if (!vKey) continue;
      const countsRaw = votersRaw[voterKeys[j]];
      if (!countsRaw || typeof countsRaw !== 'object' || Array.isArray(countsRaw)) continue;
      const counts = {};
      REACTION_KEYS.forEach(function (k) {
        const n = Math.max(0, Math.min(9999, Math.round(Number(countsRaw[k]) || 0)));
        if (n > 0) { counts[k] = n; any = true; }
      });
      if (Object.keys(counts).length) voters[vKey] = counts;
    }
    if (any) {
      out[tKey] = voters;
      targets++;
    }
  }
  return out;
}
function mergeReactions(serverRaw, incomingRaw, onlyVoter) {
  const server = cleanReactions(serverRaw);
  const incoming = cleanReactions(incomingRaw);
  const out = {};
  Object.keys(server).forEach(function (t) {
    out[t] = {};
    Object.keys(server[t]).forEach(function (v) { out[t][v] = Object.assign({}, server[t][v]); });
  });
  Object.keys(incoming).forEach(function (t) {
    const target = out[t] || (out[t] = {});
    Object.keys(incoming[t]).forEach(function (v) {
      if (onlyVoter && v !== onlyVoter) return;
      const cur = target[v] || (target[v] = {});
      REACTION_KEYS.forEach(function (k) {
        const n = Number(incoming[t][v][k]) || 0;
        if (n > (Number(cur[k]) || 0)) cur[k] = n;
      });
    });
  });
  return out;
}

/* Mascotes 3D equipados: mapa nick normalizado -> petId. Membro só altera o
   próprio nick (valor vazio remove); o Master sincroniza a união sanitizada. */
const MASCOT_IDS = ['dragon3d', 'fenix', 'lobo', 'ursinho', 'elefante', 'pinguim', 'gato', 'ourico', 'coelho', 'raposa', 'pegaso'];
function cleanMascots(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let n = 0;
  Object.keys(raw).forEach(function (k) {
    if (n >= 400) return;
    const key = normNick(k).slice(0, 60);
    if (!key) return;
    const id = String(raw[k] == null ? '' : raw[k]).trim();
    if (MASCOT_IDS.indexOf(id) === -1) return;
    out[key] = id;
    n++;
  });
  return out;
}
function mergeMascots(serverRaw, incomingRaw, onlyNick) {
  const out = cleanMascots(serverRaw);
  const incoming = cleanMascots(incomingRaw);
  const me = onlyNick ? normNick(onlyNick).slice(0, 60) : '';
  if (me) {
    // Só o próprio nick muda; valor vazio recebido de forma explícita desequipa.
    let found = false, rawVal = '';
    if (incomingRaw && typeof incomingRaw === 'object' && !Array.isArray(incomingRaw)) {
      Object.keys(incomingRaw).forEach(function (k) {
        if (normNick(k).slice(0, 60) === me) {
          found = true;
          rawVal = String(incomingRaw[k] == null ? '' : incomingRaw[k]).trim();
        }
      });
    }
    if (found) {
      if (MASCOT_IDS.indexOf(rawVal) !== -1) out[me] = rawVal;
      else delete out[me];
    }
    return out;
  }
  Object.keys(incoming).forEach(function (k) { out[k] = incoming[k]; });
  return out;
}

/* Só aprova sozinho print com leitura completa, placar válido, sem duplicidade. */
function validAutoPrint(p, serverPrints) {
  const awards = Array.isArray(p.awards) ? p.awards : [];
  if (!awards.length || awards.length > 8) return false;
  const numOk = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 500; };
  if (!awards.every(function (a) {
    return a && typeof a.nick === 'string' && a.nick.length > 0 && a.nick.length <= 60 &&
      numOk(a.pts) && numOk(a.kills) && numOk(a.deaths) && numOk(a.assists) && numOk(a.fg);
  })) return false;
  if (!numOk(Number(p.fgAmount || 0))) return false;
  const f = p.analysis && p.analysis.fields;
  if (!f || (f.result !== 'win' && f.result !== 'loss')) return false;
  const sig = p.analysis && p.analysis.signature;
  // Só partida já APROVADA bloqueia duplicidade; rascunhos/recusados antigos
  // (ex.: reenvio corrigido do mesmo print) não impedem a aprovação nova.
  const dup = serverPrints.some(function (q) {
    if (!q || q.id === p.id || q.status !== 'approved') return false;
    if (p.imageSig && q.imageSig === p.imageSig) return true;
    return !!(sig && q.analysis && q.analysis.signature === sig);
  });
  return !dup;
}

/* Crédito de premiação: cada membro só marca o próprio nick como creditado. */
function creditFor(serverCredit, incomingCredit, nick) {
  const out = Object.assign({}, serverCredit || {});
  if (incomingCredit && incomingCredit[nick]) out[nick] = true;
  return out;
}

function mergeMemberPrints(serverList, incoming, nick, autoIds) {
  const me = normNick(nick);
  const ownerOf = function (p) { return normNick(p && p.owner); };
  const base = Array.isArray(serverList) ? serverList : [];
  const out = base.filter(function (p) { return ownerOf(p) !== me; });
  const mine = {};
  base.forEach(function (p) { if (ownerOf(p) === me) mine[p.id] = p; });
  const done = {};
  const ALLOWED = ['processing', 'pending', 'rejected'];
  (incoming || []).forEach(function (p) {
    if (!p || typeof p !== 'object' || ownerOf(p) !== me || done[p.id]) return;
    done[p.id] = true;
    const cur = mine[p.id];
    if (cur && cur.status !== 'processing') {
      out.push(Object.assign({}, cur, {
        fgClaimed: !!(cur.fgClaimed || p.fgClaimed),
        fgClaimedAt: cur.fgClaimedAt || p.fgClaimedAt || null,
        credited: creditFor(cur.credited, p.credited, nick)
      }));
      return;
    }
    const safe = Object.assign({}, p, { owner: nick });
    safe.credited = creditFor(null, p.credited, nick);
    if ((autoIds || []).indexOf(p.id) !== -1) {
      safe.status = 'approved';
      safe.approvedAt = Date.now();
      safe.statusNote = 'Aprovada automaticamente';
      safe.spinsOwed = Math.max(0, Math.min(5, Math.round(Number(p.spinsOwed) || 0)));
      safe.fgAmount = Math.max(0, Number(p.fgAmount) || 0);
      safe.fgClaimed = false; safe.fgCredited = false; safe.fgClaimedAt = null;
      delete safe.review;
      out.push(safe);
      return;
    }
    if (ALLOWED.indexOf(safe.status) === -1) safe.status = 'pending';
    if (safe.status === 'rejected' && !safe.rejectNote) safe.rejectNote = 'Recusada';
    delete safe.awards; delete safe.review; delete safe.spinsOwed;
    safe.fgAmount = 0; safe.fgClaimed = false; safe.fgCredited = false;
    out.push(safe);
  });
  Object.keys(mine).forEach(function (id) { if (!done[id]) out.push(mine[id]); });
  // Aprovou um reenvio: remove cópias pendentes antigas do mesmo envio/dono.
  let finalList = out;
  const approvedNew = out.filter(function (p) { return ownerOf(p) === me && (autoIds || []).indexOf(p.id) !== -1; });
  if (approvedNew.length) {
    finalList = out.filter(function (q) {
      if (ownerOf(q) !== me || q.status !== 'pending') return true;
      return !approvedNew.some(function (a) {
        if (a.id === q.id) return false;
        if (a.imageSig && q.imageSig && a.imageSig === q.imageSig) return true;
        const sig = a.analysis && a.analysis.signature;
        return !!(sig && q.analysis && q.analysis.signature === sig);
      });
    });
  }
  finalList.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
  return finalList.slice(0, 60);
}

let tableEnsured = false;
async function ensureTable() {
  if (tableEnsured) return;
  try {
    await sql`select 1 from site_state limit 1`;
  } catch (err) {
    await sql`create table if not exists site_state (id integer primary key default 1, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now())`;
    await sql`insert into site_state (id, data) values (1, '{}'::jsonb) on conflict (id) do nothing`;
  }
  tableEnsured = true;
}

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET', 'PUT', 'POST'])) return;
  try {
    if (req.method === 'GET' && /[?&]health=1/.test(req.url || '')) {
      // Diagnóstico seguro: nomes das variáveis de banco (nunca os valores).
      const names = Object.keys(process.env)
        .filter(function (k) { return /POSTGRES|SUPABASE|DATABASE|^PG/i.test(k); })
        .sort();
      let connected = false, error = null;
      try { const rows = await sql`select 1 as ok`; connected = !!(rows && rows[0]); }
      catch (e) { error = e.message; }
      return send(res, 200, { ok: true, connected: connected, error: error, envNames: names });
    }
    await ensureTable();
    await runLegacyRename();
    if (req.method === 'GET') {
      if (/[?&]meta=1/.test(req.url || '')) {
        const meta = (await sql`select updated_at from site_state where id = 1 limit 1`)[0];
        return send(res, 200, { ok: true, updatedAt: meta ? meta.updated_at : null });
      }
      if (/[?&]reactions=1/.test(req.url || '')) {
        const rr = (await sql`select data->'reactions' as reactions, updated_at from site_state where id = 1 limit 1`)[0];
        return send(res, 200, { ok: true, updatedAt: rr ? rr.updated_at : null, reactions: cleanReactions(rr && rr.reactions) });
      }
      const row = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
      let viewer = null;
      try { viewer = await auth.currentAccount(sql, req); } catch (eViewer) { viewer = null; }
      const rawData = (row && row.data) || {};
      const data = Object.assign({}, rawData);
      const master = canManage(viewer);
      const me = viewer ? normNick(viewer.nick) : '';
      const deletedOrders = cleanOrderIdList(data.storeOrdersDeleted);
      const deletedSet = {};
      deletedOrders.forEach(function (id) { deletedSet[id] = true; });
      data.storeOrdersDeleted = deletedOrders;
      data.reactions = cleanReactions(data.reactions);
      data.mascots = cleanMascots(data.mascots);
      if (Array.isArray(data.storeOrders)) {
        data.storeOrders = data.storeOrders.filter(function (o) {
          return o && !deletedSet[String(o.id || '')] && (master || (me && normNick(o.buyer) === me));
        });
      }
      return send(res, 200, { ok: true, data: data, updatedAt: row ? row.updated_at : null });
    }

    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para alterar');

    if (req.method === 'POST') {
      const postBody = await readBody(req);
      if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode alterar nick/ID');
      const action = String((postBody && postBody.action) || '');
      if (action !== 'rename-player') return fail(res, 400, 'Ação inválida');
      const renameRes = await renameMemberRecord(postBody && postBody.nick, postBody && postBody.newNick);
      if (!renameRes.ok) return fail(res, renameRes.status || 400, renameRes.error || 'Não foi possível alterar o nick');
      return send(res, 200, renameRes);
    }

    const body = await readBody(req);
    let data = body && body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(res, 400, 'Dados inválidos');

    const rowNow = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
    const currentNow = (rowNow && rowNow.data) || {};

    let autoBase = null;
    if (!canManage(acc)) {
      // Membros comuns só podem alterar o andamento dos jogos, não a configuração.
      const row = rowNow;
      const current = currentNow;
      const MEMBER_WRITABLE = ['bingo', 'drawResults', 'learning'];
      const next = Object.assign({}, current);
      MEMBER_WRITABLE.forEach(function (k) { if (data[k] !== undefined) next[k] = data[k]; });
      // Logs: membros só acrescentam registros novos; o servidor preserva o histórico.
      next.siteLogs = mergeSiteLogs(current.siteLogs, data.siteLogs);
      // Pedidos da Loja: membro só cria pedido pendente em nome próprio.
      // Exclusões são só do Master; pedidos excluídos não voltam por snapshot antigo.
      const deletedOrders = cleanOrderIdList(current.storeOrdersDeleted);
      next.storeOrdersDeleted = deletedOrders;
      const deletedSet = {};
      deletedOrders.forEach(function (id) { deletedSet[id] = true; });
      const currentOrders = (Array.isArray(current.storeOrders) ? current.storeOrders : []).filter(function (o) {
        return o && !deletedSet[String(o.id || '')];
      });
      const knownOrders = {};
      currentOrders.forEach(function (o) { if (o && o.id) knownOrders[String(o.id)] = true; });
      const additions = [];
      const meKey = normNick(acc.nick);
      (Array.isArray(data.storeOrders) ? data.storeOrders : []).forEach(function (o) {
        if (!o || typeof o !== 'object') return;
        const id = String(o.id || '').slice(0, 60);
        if (!id || knownOrders[id] || deletedSet[id]) return;
        if (normNick(o.buyer) !== meKey) return;
        if (String(o.status) === 'delivered' || o.prize) return;
        const clean = cleanOrder(o, acc.nick, false);
        if (!clean) return;
        clean.at = Date.now();
        knownOrders[id] = true;
        additions.push(clean);
      });
      if (additions.length) {
        next.storeOrders = additions.concat(currentOrders)
          .sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); })
          .slice(0, 150);
        next.storeSales = Math.max(0, Math.round(Number(current.storeSales) || 0)) + additions.length;
      }
      const me = normNick(acc.nick);
      const serverPrints = Array.isArray(current.matchPrints) ? current.matchPrints : [];
      const incomingPrints = Array.isArray(data.matchPrints) ? data.matchPrints : [];
      const newApproved = incomingPrints.filter(function (p) {
        return p && p.status === 'approved' && normNick(p.owner) === me &&
          !serverPrints.some(function (q) { return q && q.id === p.id && q.status === 'approved'; });
      });
      let autoIds = [];
      if (newApproved.length) {
        const sameVersion = !!(row && body.baseVersion && new Date(body.baseVersion).getTime() === new Date(row.updated_at).getTime());
        if (!sameVersion) return fail(res, 409, 'Dados desatualizados: atualize a página');
        const valid = newApproved.filter(function (p) { return validAutoPrint(p, serverPrints); });
        autoIds = valid.map(function (p) { return p.id; });
        if (valid.length) {
          // Só os jogadores das partidas aprovadas recebem a nova estatística.
          const nicks = {};
          valid.forEach(function (p) { (p.awards || []).forEach(function (a) { nicks[a.nick] = true; }); });
          const incoming = (data.adminData && data.adminData.members) || {};
          const adm = Object.assign({}, current.adminData || {});
          const members = Object.assign({}, adm.members || {});
          Object.keys(nicks).forEach(function (n) {
            if (incoming[n] && typeof incoming[n] === 'object') members[n] = incoming[n];
          });
          adm.members = members;
          next.adminData = adm;
          autoBase = row;
        }
      }
      // Cada jogador pode marcar só o próprio crédito nas partidas em que jogou.
      const baseList = serverPrints.map(function (q) {
        const credits = incomingPrints.some(function (p) { return p && p.id === (q && q.id) && p.credited && p.credited[acc.nick]; });
        const inMatch = Array.isArray(q && q.awards) && q.awards.some(function (a) { return a && a.nick === acc.nick; });
        if (credits && inMatch && q.status === 'approved' && normNick(q.owner) !== me) {
          return Object.assign({}, q, { credited: creditFor(q.credited, { [acc.nick]: true }, acc.nick) });
        }
        return q;
      });
      next.matchPrints = mergeMemberPrints(baseList, incomingPrints, acc.nick, autoIds);
      // Reações do histórico: membro só grava as próprias curtidas; preserva as dos outros.
      next.reactions = mergeReactions(current.reactions, data.reactions, me);
      // Mascote equipado: membro só altera o próprio nick; preserva os dos outros.
      next.mascots = mergeMascots(current.mascots, data.mascots, acc.nick);
      data = next;
    } else {
      // Master: preserva logs/pedidos criados por membros em snapshots antigos.
      data = Object.assign({}, data);
      data.siteLogs = mergeSiteLogs(currentNow.siteLogs, data.siteLogs);
      data.reactions = mergeReactions(currentNow.reactions, data.reactions, null);
      data.mascots = mergeMascots(currentNow.mascots, data.mascots, null);
      const deletedOrders = cleanOrderIdList(
        (Array.isArray(data.storeOrdersDeleted) ? data.storeOrdersDeleted : []).concat(currentNow.storeOrdersDeleted || [])
      );
      const deletedSet = {};
      deletedOrders.forEach(function (id) { deletedSet[id] = true; });
      data.storeOrdersDeleted = deletedOrders;
      data.storeOrders = mergeOrdersForMaster(currentNow.storeOrders, data.storeOrders)
        .filter(function (o) { return o && !deletedSet[String(o.id || '')]; });
      data.storeSales = Math.max(Number(currentNow.storeSales) || 0, Number(data.storeSales) || 0);
    }

    const size = JSON.stringify(data).length;
    if (size > 4000000) return fail(res, 413, 'Dados grandes demais');

    if (autoBase) {
      const upd = (await sql`
        update site_state set data = ${JSON.stringify(data)}::jsonb, updated_at = now()
        where id = 1 and updated_at = ${autoBase.updated_at} returning updated_at`)[0];
      if (!upd) return fail(res, 409, 'Dados desatualizados: atualize a página');
      return send(res, 200, { ok: true, bytes: size, updatedAt: upd.updated_at, reactions: data.reactions || {} });
    }

    const saved = (await sql`
      insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(data)}::jsonb, now())
      on conflict (id) do update set data = excluded.data, updated_at = now()
      returning updated_at`)[0];
    return send(res, 200, { ok: true, bytes: size, updatedAt: saved ? saved.updated_at : null, reactions: data.reactions || {} });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
