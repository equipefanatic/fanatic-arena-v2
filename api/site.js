'use strict';
const { sql } = require('../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../server/lib/http');
const auth = require('../server/lib/auth');
const backupLib = require('../server/lib/backup');
const maintenanceLib = require('../server/lib/maintenance');
const aiApprove = require('../server/lib/ai-approve');

/* Versão publicada do site (manter igual ao SITE_BUILD.version de assets/js/app.js).
   Vai em todas as respostas de sincronização para o auto-update dos clientes:
   quem estiver com uma versão mais antiga aberta recarrega sozinho. */
const APP_BUILD = '10.8';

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

/* Resolução canônica de nicks conhecidos (mesma regra usada no cliente). */
const CANONICAL_NICK_ALIASES = {
  'deeppfntc': 'DéeppFNTC',
  'higgsfanatic': 'HiggSFANATIC'
};
function canonicalDisplayNick(v) {
  const s = String(v == null ? '' : v).trim();
  return CANONICAL_NICK_ALIASES[normNick(s)] || s;
}

/* Auxiliares do clã: podem conferir/aprovar prints pendentes no painel deles
   (nunca desfazer aprovação nem excluir). Vale pelo cargo na conta, pelo nick
   conhecido da equipe ou pelo cargo gravado no estado compartilhado. */
const AUX_NICKS = ['DéeppFNTC', 'GrowllarFNTC', 'KevinFANATIC', 'OrDepFNTC', 'OrDepFANATIC', 'RockLeeFANATIC'];
function isAuxStaff(acc, siteData) {
  if (!acc) return false;
  const role = String(acc.role || '').toLowerCase();
  if (role === 'auxiliar' || role === 'master') return true;
  const key = normNick(canonicalDisplayNick(acc.nick));
  if (!key) return false;
  if (AUX_NICKS.some(function (n) { return normNick(canonicalDisplayNick(n)) === key; })) return true;
  const members = siteData && siteData.adminData && siteData.adminData.members;
  if (members && typeof members === 'object' && !Array.isArray(members)) {
    const hit = Object.keys(members).filter(function (k) { return normNick(canonicalDisplayNick(k)) === key; })[0];
    if (hit && String(members[hit].role || '').toLowerCase() === 'auxiliar') return true;
  }
  return false;
}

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

async function renameMemberRecord(rawOldNick, rawNewNick, actorLabel) {
  const oldInput = String(rawOldNick == null ? '' : rawOldNick).trim();
  let newNick = cleanNewNick(rawNewNick);
  if (newNick) newNick = canonicalDisplayNick(newNick);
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
    text: 'Nick/ID alterado ' + (actorLabel === 'membro' ? 'pelo membro' : 'pelo ADM') + ': ' + oldInput + ' → ' + newNick + '.'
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

/* Migração única: o registro antigo "PAARK" (sem tag) é sincronizado com a
   conta/login "PaarkFNTC" já existente. ID, pontos, partidas, prints, guardas
   e aliases passam para PaarkFNTC; "PAARK" deixa de existir. */
const PAARK_MERGE = { from: 'PAARK', to: 'PaarkFNTC', marker: 'mergePaarkFNTC' };
let paarkMergeChecked = false;

function applyPaarkMergeToSite(site) {
  if (!site || typeof site !== 'object' || Array.isArray(site)) return false;
  const oldKey = normNick(PAARK_MERGE.from);
  const newNick = PAARK_MERGE.to;
  const newKey = normNick(newNick);
  const A = (site.adminData && typeof site.adminData === 'object' && !Array.isArray(site.adminData)) ? site.adminData : null;
  const variants = ['PAARK', 'Paark'];
  const addVar = function (v) {
    v = String(v == null ? '' : v).trim();
    if (v && normNick(v) === oldKey && variants.indexOf(v) === -1) variants.push(v);
  };
  let need = false;
  if (A && A.members && typeof A.members === 'object' && !Array.isArray(A.members)) {
    Object.keys(A.members).forEach(function (k) { addVar(k); if (normNick(k) === oldKey) need = true; });
  }
  if (A && A.renames && typeof A.renames === 'object' && !Array.isArray(A.renames)) {
    Object.keys(A.renames).forEach(function (k) {
      addVar(k);
      if (normNick(k) === oldKey && normNick(A.renames[k]) !== newKey) need = true;
      addVar(A.renames[k]);
    });
  }
  const learning = (site.learning && typeof site.learning === 'object' && !Array.isArray(site.learning)) ? site.learning : null;
  if (learning && learning.nickAliases && typeof learning.nickAliases === 'object' && !Array.isArray(learning.nickAliases)) {
    Object.keys(learning.nickAliases).forEach(function (k) {
      addVar(k); addVar(learning.nickAliases[k]);
      if (normNick(k) === newKey && normNick(learning.nickAliases[k]) === oldKey) need = true;
      if (normNick(learning.nickAliases[k]) === oldKey) need = true;
    });
  }
  if (Array.isArray(site.matchPrints)) {
    site.matchPrints.forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      addVar(p.owner); if (normNick(p.owner) === oldKey) need = true;
      if (Array.isArray(p.awards)) p.awards.forEach(function (a) { if (!a) return; addVar(a.nick); if (normNick(a.nick) === oldKey) need = true; });
      if (p.credited && typeof p.credited === 'object' && !Array.isArray(p.credited)) {
        Object.keys(p.credited).forEach(function (k) { addVar(k); if (normNick(k) === oldKey) need = true; });
      }
      const an = p.analysis;
      if (an && Array.isArray(an.players)) an.players.forEach(function (pl) {
        if (!pl) return; addVar(pl.matchedNick); addVar(pl.readNick);
        if (normNick(pl.matchedNick) === oldKey || normNick(pl.readNick) === oldKey) need = true;
      });
    });
  }
  if (site.__statsGuard && site.__statsGuard.base && typeof site.__statsGuard.base === 'object' && !Array.isArray(site.__statsGuard.base)) {
    Object.keys(site.__statsGuard.base).forEach(function (k) { addVar(k); if (normNick(k) === oldKey) need = true; });
  }
  if (site.__fgGuard && site.__fgGuard.grants && typeof site.__fgGuard.grants === 'object' && !Array.isArray(site.__fgGuard.grants)) {
    Object.keys(site.__fgGuard.grants).forEach(function (gid) {
      const g = site.__fgGuard.grants[gid];
      if (!g || typeof g !== 'object') return;
      addVar(g.nick); if (normNick(g.nick) === oldKey) need = true;
    });
  }
  if (A && Array.isArray(A.logs)) A.logs.forEach(function (e) { if (e && typeof e.text === 'string' && /(^|[^A-Za-z0-9_])PAARK([^A-Za-z0-9_]|$)/.test(e.text)) need = true; });
  if (Array.isArray(site.siteLogs)) site.siteLogs.forEach(function (e) { if (e && typeof e.text === 'string' && /(^|[^A-Za-z0-9_])PAARK([^A-Za-z0-9_]|$)/.test(e.text)) need = true; });
  if (!need) return false;

  applyRenameToSite(site, oldKey, variants, newNick, newKey);

  if (learning && learning.nickAliases && typeof learning.nickAliases === 'object' && !Array.isArray(learning.nickAliases)) {
    const al = learning.nickAliases;
    Object.keys(al).forEach(function (k) {
      if (normNick(k) === newKey) delete al[k];
      else if (normNick(al[k]) === oldKey) al[k] = newNick;
    });
  }
  if (site.__statsGuard && site.__statsGuard.base && typeof site.__statsGuard.base === 'object' && !Array.isArray(site.__statsGuard.base)) {
    const base = site.__statsGuard.base;
    Object.keys(base).forEach(function (k) {
      if (normNick(k) !== oldKey) return;
      const v = base[k];
      delete base[k];
      base[newNick] = v;
    });
  }
  if (site.__fgGuard && site.__fgGuard.grants && typeof site.__fgGuard.grants === 'object' && !Array.isArray(site.__fgGuard.grants)) {
    Object.keys(site.__fgGuard.grants).forEach(function (gid) {
      const g = site.__fgGuard.grants[gid];
      if (g && typeof g === 'object' && normNick(g.nick) === oldKey) g.nick = newNick;
    });
  }
  return true;
}

async function runPaarkMerge() {
  if (paarkMergeChecked) return;
  try {
    const row = (await sql`select data from site_state where id = 1 limit 1`)[0];
    const data = row && row.data && typeof row.data === 'object' ? JSON.parse(JSON.stringify(row.data)) : {};
    if (data.__migrations && data.__migrations[PAARK_MERGE.marker]) { paarkMergeChecked = true; return; }
    applyPaarkMergeToSite(data);
    data.__migrations = Object.assign({}, data.__migrations || {}, { [PAARK_MERGE.marker]: Date.now() });
    await sql`update site_state set data = ${JSON.stringify(data)}::jsonb, updated_at = now() where id = 1`;
    paarkMergeChecked = true;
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

/* Contador compartilhado de unidades vendidas em promoções da Loja.
   Cada campanha usa uma chave própria (produto:campanha), então o merge
   sempre mantém o maior valor e nunca perde compras feitas em outro aparelho. */
function cleanPromoSoldMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.keys(raw).slice(0, 800).forEach(function (k) {
    const key = String(k || '').slice(0, 90);
    if (!key) return;
    const n = Math.max(0, Math.min(1000000, Math.round(Number(raw[k]) || 0)));
    if (n > 0) out[key] = n;
  });
  return out;
}
function mergePromoSold(serverMap, incomingMap) {
  const cur = cleanPromoSoldMap(serverMap);
  const inc = cleanPromoSoldMap(incomingMap);
  const out = Object.assign({}, cur);
  Object.keys(inc).forEach(function (k) {
    if (!out[k] || inc[k] > out[k]) out[k] = inc[k];
  });
  return out;
}

/* ==========================================================================
   SINCRONIZAÇÃO OFICIAL POINT BLANK BR (pointblank-latam.zepetto.com)
   Lê os dados públicos do clã e o ranking individual (patente + XP) para
   manter atualizados o card Meta do Clã e a patente/XP oficiais dos membros.
   Roda uma vez por dia (cron da Vercel às 04:30 de Brasília / 07:30 UTC).
   ========================================================================== */
const PB_BASE = 'https://pointblank-latam.zepetto.com';
const PB_CLAN_ENV = 'c0g2TkxCOWZqMStTUDhHQWVCT3E1dnpTNnhsaHhIS1hsTlFwaFk3QVhJNFJMdld6NmkxSWJkUjFaOFdkendnbA%3D%3D';
const PB_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const PB_SYNC_MAX_MEMBERS = 150;
const PB_SYNC_CONCURRENCY = 8;
const PB_SYNC_COOLDOWN_MS = 60000;
const PB_SYNC_LOCK_MS = 120000;
const PB_SYNC_TIMEOUT_MS = 6000;
const PB_SYNC_BUDGET_MS = 40000;
const PB_SYNC_DAILY_MIN_GAP_MS = 6 * 60 * 60 * 1000;

function pbNorm(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
function pbRankNorm(s) {
  return pbNorm(s).replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}
function pbDecodeEntities(s) {
  return String(s == null ? '' : s)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(Number(d)); });
}
function pbNum(s) {
  return Math.max(0, Math.round(Number(String(s == null ? '' : s).replace(/[^\d]/g, '')) || 0));
}
const PB_PATENT_NAMES = [
  'Segundo-Sargento 2', 'Segundo-Sargento 3', 'Terceiro-Sargento 3', 'Primeiro-Sargento 4',
  'Segundo-Tenente 2', 'Segundo-Tenente 4', 'Primeiro-Tenente 1', 'Primeiro-Tenente 3', 'Primeiro-Tenente 5',
  'Capitão 3', 'Major 1', 'Major 2', 'Major 3', 'Major 4', 'Major 5',
  'Tenente-Coronel 1', 'Tenente-Coronel 2', 'Tenente-Coronel 3', 'Tenente-Coronel 4', 'Tenente-Coronel 5',
  'Coronel 1', 'Coronel 2', 'Coronel 3', 'Coronel 4', 'Coronel 5',
  'General de Brigada', 'General de Divisão', 'General de Exército', 'Marechal', 'Herói de Guerra', 'Lendário'
];
const PB_PATENT_CODES = [
  '', '', '', '',
  '', '', '', '', '',
  '', '', '', '', '', '',
  'pb-37', 'pb-38', 'pb-39', 'pb-40', 'pb-41',
  'pb-42', 'pb-43', 'pb-44', 'pb-45', 'pb-46',
  'pb-47', 'pb-48', 'pb-49', 'pb-50', 'pb-51', ''
];
/* Número do ícone de patente no site oficial do PB -> nome da patente. */
const PB_ICON_RANK_NAMES = {
  9: 'Segundo-Sargento 2', 10: 'Segundo-Sargento 3', 14: 'Terceiro-Sargento 3', 15: 'Primeiro-Sargento 4',
  18: 'Segundo-Tenente 2', 20: 'Segundo-Tenente 4', 21: 'Primeiro-Tenente 1', 23: 'Primeiro-Tenente 3', 25: 'Primeiro-Tenente 5',
  28: 'Capitão 3', 31: 'Major 1', 32: 'Major 2', 33: 'Major 3', 34: 'Major 4', 35: 'Major 5',
  36: 'Tenente-Coronel 1', 37: 'Tenente-Coronel 2', 38: 'Tenente-Coronel 3', 39: 'Tenente-Coronel 4', 40: 'Tenente-Coronel 5',
  41: 'Coronel 1', 42: 'Coronel 2', 43: 'Coronel 3', 44: 'Coronel 4', 45: 'Coronel 5',
  46: 'General de Brigada', 47: 'General de Divisão', 48: 'General de Exército', 49: 'Marechal', 50: 'Herói de Guerra', 51: 'Lendário'
};
const PB_RANK_NAME_TO_KEY = {};
const PB_KEY_TO_LEGACY_CODE = {};
PB_PATENT_NAMES.forEach(function (name, i) {
  const key = pbRankNorm(name).replace(/\s+/g, '-');
  PB_RANK_NAME_TO_KEY[pbRankNorm(name)] = key;
  PB_KEY_TO_LEGACY_CODE[key] = PB_PATENT_CODES[i] || '';
});

async function pbFetchText(url, extraHeaders, timeoutMs) {
  const ctl = new AbortController();
  const tid = setTimeout(function () { try { ctl.abort(); } catch (e) { /* segue */ } }, Math.max(1000, Number(timeoutMs) || PB_SYNC_TIMEOUT_MS));
  try {
    const headers = Object.assign({
      'User-Agent': PB_USER_AGENT,
      'Accept': 'text/html,application/json,*/*',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
    }, extraHeaders || {});
    const r = await fetch(url, { method: 'GET', headers: headers, redirect: 'follow', signal: ctl.signal });
    if (!r || !r.ok) return null;
    return await r.text();
  } catch (e) {
    return null;
  } finally {
    clearTimeout(tid);
  }
}

function pbParseClanInfo(json) {
  if (!json || typeof json !== 'object') return null;
  const name = String(json.ClanName || '').trim();
  if (!name) return null;
  const title = String(json.ClanTitle || '').trim();
  const scale = String(json.ClanScale || '').trim();
  return {
    name: name,
    title: title,
    scale: scale,
    rankName: (title + ' ' + scale).trim(),
    xp: pbNum(json.ClanExp),
    grade: Math.max(0, Math.round(Number(json.ClanGrade) || 0)),
    expPer: Math.max(0, Math.min(100, parseFloat(String(json.ExpPer || '0').replace(',', '.')) || 0)),
    nextExp: pbNum(json.NextExp),
    members: pbNum(json.ClanMembersNOW),
    maxMembers: pbNum(json.ClanMembersMAX),
    leader: String(json.ClanMasterNick || '').trim(),
    createdAt: String(json.ClanCreated || '').trim()
  };
}

function pbParseClanMembers(html) {
  const out = {};
  if (!html) return out;
  const re = /data-env="([^"]+)"[^>]*data-nick="([^"]+)"[^>]*class="user"[^>]*>[\s\S]*?rank_0*(\d+)\.png[\s\S]*?<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const env = pbDecodeEntities(m[1]).replace(/\s+/g, '');
    const nick = pbDecodeEntities(m[2]).replace(/\s+/g, ' ').trim();
    if (!nick || nick.length < 2 || nick.length > 40) continue;
    const iconNum = Number(m[3]) || 0;
    const rankName = PB_ICON_RANK_NAMES[iconNum] || '';
    const rankKey = rankName ? (PB_RANK_NAME_TO_KEY[pbRankNorm(rankName)] || '') : '';
    const k = pbNorm(canonicalDisplayNick(nick));
    if (!out[k]) out[k] = { nick: nick, env: env, iconNum: iconNum, rankName: rankName, rankKey: rankKey };
  }
  return out;
}

function pbParseClanRankPage(html) {
  const rows = [];
  if (!html) return rows;
  const chunks = String(html).split('<div class="r_tr').slice(1);
  chunks.forEach(function (ch) {
    const posM = /<div class="r_td win">\s*([\d.,]+)/.exec(ch);
    const nameM = /clanInfo\('[^']+'\)[^>]*>\s*([^<]+?)\s*<\/a>/.exec(ch);
    const expM = /<div class="r_td exp ml">[\s\S]*?<div class="txt">([^<]+)<\/div>/.exec(ch);
    if (!posM || !nameM) return;
    const pos = pbNum(posM[1]);
    const name = pbDecodeEntities(nameM[1]).replace(/\s+/g, ' ').trim();
    if (!pos || !name) return;
    rows.push({ pos: pos, name: name, xp: expM ? pbNum(expM[1]) : 0 });
  });
  return rows;
}

async function pbFetchClanRankInfo(timeoutMs) {
  const target = pbNorm('eQuipeeFANATIC');
  let prevLast = null;
  const maxPages = 30;
  for (let page = 1; page <= maxPages; page++) {
    const html = await pbFetchText(PB_BASE + '/br/ranking/clan/list?page=' + page + '&termtype=3', { 'Referer': PB_BASE + '/br/ranking/clan/list' }, timeoutMs);
    if (!html) break;
    const rows = pbParseClanRankPage(html);
    if (!rows.length) break;
    for (let i = 0; i < rows.length; i++) {
      if (pbNorm(rows[i].name) === target) {
        const above = i > 0 ? rows[i - 1] : (prevLast && rows[i].pos > 1 ? prevLast : null);
        return {
          position: rows[i].pos,
          xp: rows[i].xp,
          page: page,
          above: above ? { position: above.pos, name: above.name, xp: above.xp } : null,
          below: rows[i + 1] ? { position: rows[i + 1].pos, name: rows[i + 1].name, xp: rows[i + 1].xp } : null
        };
      }
    }
    prevLast = rows[rows.length - 1];
  }
  return null;
}

function pbParsePlayerRank(html, targetNick) {
  if (!html) return null;
  const target = pbNorm(targetNick);
  const chunks = String(html).split('<div class="r_tr');
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    const nickM = /data-nick="([^"]+)"/.exec(chunk);
    if (!nickM) continue;
    const nick = pbDecodeEntities(nickM[1]).replace(/\s+/g, ' ').trim();
    if (pbNorm(nick) !== target) continue;
    const rankM = /<div class="r_td rank[^"]*">[\s\S]*?<div class="txt">([\s\S]*?)<\/div>/.exec(chunk);
    const expM = /<div class="r_td exp[^"]*">[\s\S]*?<div class="txt">([\s\S]*?)<\/div>/.exec(chunk);
    const rankName = rankM ? pbDecodeEntities(rankM[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
    const xp = expM ? pbNum(expM[1]) : 0;
    if (!rankName && !xp) continue;
    return { nick: nick, rankName: rankName, rankKey: PB_RANK_NAME_TO_KEY[pbRankNorm(rankName)] || '', xp: xp, found: true };
  }
  return null;
}

async function pbFetchClanInfo(timeoutMs) {
  const text = await pbFetchText(PB_BASE + '/br/clan/detail?div=2&env=' + PB_CLAN_ENV, {
    'X-Requested-With': 'XMLHttpRequest',
    'Referer': PB_BASE + '/br/clan/myclan'
  }, timeoutMs);
  if (!text) return null;
  try { return pbParseClanInfo(JSON.parse(text)); } catch (e) { return null; }
}
async function pbFetchClanMemberSet(timeoutMs) {
  const html = await pbFetchText(PB_BASE + '/br/clan/myclan?env=' + PB_CLAN_ENV, { 'Referer': PB_BASE + '/br/' }, timeoutMs);
  if (!html) return null;
  return pbParseClanMembers(html);
}
async function pbFetchPlayerDetail(env, timeoutMs) {
  if (!env) return null;
  const text = await pbFetchText(PB_BASE + '/br/clan/detail?div=1&env=' + env, {
    'X-Requested-With': 'XMLHttpRequest',
    'Referer': PB_BASE + '/br/clan/myclan'
  }, timeoutMs);
  if (!text) return null;
  try {
    const j = JSON.parse(text);
    if (!j || typeof j !== 'object') return null;
    const xp = pbNum(j.Exp);
    if (!(xp > 0)) return null;
    return { xp: xp, clanName: String(j.ClanName || '').trim() };
  } catch (e) { return null; }
}
async function pbFetchPlayerRank(nick, env, timeoutMs) {
  const html = await pbFetchText(PB_BASE + '/br/ranking/individual/list?keyword=' + encodeURIComponent(nick), { 'Referer': PB_BASE + '/br/ranking/individual/list' }, timeoutMs);
  let row = html ? pbParsePlayerRank(html, nick) : null;
  if (row && row.xp > 0) return row;
  // Quem não aparece na busca do ranking: usa o detalhe oficial do jogador (tem o EXP total).
  const det = await pbFetchPlayerDetail(env, timeoutMs);
  if (det && det.xp > 0) {
    return {
      nick: nick,
      rankName: (row && row.rankName) || '',
      rankKey: '',
      xp: det.xp,
      found: true
    };
  }
  return row;
}

async function pbSyncFetchBatch(siteData, now, opts) {
  opts = opts || {};
  const timeoutMs = Math.max(1000, Number(opts.timeoutMs) || PB_SYNC_TIMEOUT_MS);
  const budgetMs = Math.max(1000, Number(opts.budgetMs) || PB_SYNC_BUDGET_MS);
  const concurrency = Math.max(1, Number(opts.concurrency) || PB_SYNC_CONCURRENCY);
  const maxMembers = Math.max(1, Number(opts.maxMembers) || PB_SYNC_MAX_MEMBERS);
  const startedAt = Date.now();
  const admMembers = (siteData && siteData.adminData && siteData.adminData.members && typeof siteData.adminData.members === 'object') ? siteData.adminData.members : {};
  const prevByNorm = {};
  Object.keys(admMembers).forEach(function (k) {
    const m = admMembers[k];
    if (m && typeof m === 'object') prevByNorm[pbNorm(canonicalDisplayNick(m.nick || k))] = Number(m.pbSyncedAt) || 0;
  });
  const fetchedClan = await Promise.all([
    pbFetchClanInfo(timeoutMs),
    pbFetchClanMemberSet(timeoutMs),
    pbFetchClanRankInfo(timeoutMs)
  ]);
  const clanInfo = fetchedClan[0] || null;
  const clanSet = fetchedClan[1] || null;
  const clanRank = fetchedClan[2] || null;
  const clanNorms = clanSet ? Object.keys(clanSet) : [];
  const results = [];
  let candidatesTotal = 0;
  if (clanSet) {
    const candidates = Object.keys(clanSet).map(function (k) {
      const c = clanSet[k];
      return {
        key: '', nick: c.nick, env: c.env || '', prevAt: Number(prevByNorm[k]) || 0,
        iconRankKey: c.rankKey || '', iconRankName: c.rankName || ''
      };
    });
    candidates.sort(function (a, b) { return (a.prevAt || 0) - (b.prevAt || 0); });
    candidatesTotal = candidates.length;
    const batch = candidates.slice(0, maxMembers);
    for (let i = 0; i < batch.length; i += concurrency) {
      if (Date.now() - startedAt > budgetMs) break;
      const wave = batch.slice(i, i + concurrency);
      const waveRes = await Promise.all(wave.map(async function (cand) {
        const row = await pbFetchPlayerRank(cand.nick, cand.env, timeoutMs);
        return Object.assign({
          key: cand.key, nick: cand.nick, found: false,
          iconRankKey: cand.iconRankKey || '', iconRankName: cand.iconRankName || ''
        }, row || {});
      }));
      waveRes.forEach(function (r) { results.push(r); });
    }
  }
  return { clanInfo: clanInfo, clanRank: clanRank, clanMembersOk: !!clanSet, clanNorms: clanNorms, results: results, candidatesTotal: candidatesTotal };
}

/* Executa a sincronização oficial (clã + patente/XP dos membros) e grava no
   estado compartilhado. Usada pelo cron diário e pela ação manual pb-sync. */
async function performPbSync(sql, opts) {
  opts = opts || {};
  const nowSync = Date.now();
  const rowSync = (await sql`select data from site_state where id = 1 limit 1`)[0];
  const siteSync = (rowSync && rowSync.data && typeof rowSync.data === 'object') ? rowSync.data : {};
  const prevSync = (siteSync.pbSync && typeof siteSync.pbSync === 'object' && !Array.isArray(siteSync.pbSync)) ? siteSync.pbSync : {};
  const lockAt = Number(prevSync.lockAt) || 0;
  const lastAt = Number(prevSync.at) || 0;
  if (nowSync - lockAt < PB_SYNC_LOCK_MS) return { ok: true, skipped: true, reason: 'lock', pbSync: prevSync };
  if (opts.daily && !opts.force && lastAt && (nowSync - lastAt) < PB_SYNC_DAILY_MIN_GAP_MS) {
    return { ok: true, skipped: true, reason: 'daily', pbSync: prevSync };
  }
  if (!opts.daily && !opts.ignoreCooldown && nowSync - lastAt < PB_SYNC_COOLDOWN_MS) {
    return { ok: true, skipped: true, reason: 'cooldown', pbSync: prevSync };
  }
  const locked = Object.assign({}, prevSync, { lockAt: nowSync });
  await sql`update site_state set data = jsonb_set(data, '{pbSync}', ${JSON.stringify(locked)}::jsonb, true) where id = 1`;
  let fetchedSync;
  try {
    fetchedSync = await pbSyncFetchBatch(siteSync, nowSync, {
      maxMembers: PB_SYNC_MAX_MEMBERS,
      concurrency: PB_SYNC_CONCURRENCY,
      budgetMs: PB_SYNC_BUDGET_MS,
      timeoutMs: PB_SYNC_TIMEOUT_MS
    });
  } catch (eSync) {
    fetchedSync = { clanInfo: null, clanRank: null, clanMembersOk: false, results: [], candidatesTotal: 0 };
  }
  // Relê o estado atual e aplica em cima (não sobrescreve alterações concorrentes).
  const rowSyncF = (await sql`select data from site_state where id = 1 limit 1`)[0];
  let dataSyncF = (rowSyncF && rowSyncF.data && typeof rowSyncF.data === 'object') ? JSON.parse(JSON.stringify(rowSyncF.data)) : {};
  if (!dataSyncF.pbSync || typeof dataSyncF.pbSync !== 'object' || Array.isArray(dataSyncF.pbSync)) dataSyncF.pbSync = {};
  const ps = dataSyncF.pbSync;
  const appliedAt = Date.now();
  const clanNow = (dataSyncF.clan && typeof dataSyncF.clan === 'object' && !Array.isArray(dataSyncF.clan)) ? Object.assign({}, dataSyncF.clan) : {};
  if (fetchedSync.clanInfo) {
    const ci = fetchedSync.clanInfo;
    ps.clanAt = appliedAt;
    ps.clan = Object.assign({}, ci, { at: appliedAt, source: 'Point Blank BR oficial' });
    clanNow.name = ci.name || clanNow.name || 'eQuipeeFANATIC';
    if (ci.rankName) clanNow.rankName = ci.rankName;
    if (ci.xp > 0) clanNow.xp = ci.xp;
    const prevPbClan = (clanNow.pb && typeof clanNow.pb === 'object') ? clanNow.pb : {};
    clanNow.pb = Object.assign({}, prevPbClan, { grade: ci.grade, title: ci.title, scale: ci.scale, expPer: ci.expPer, nextExp: ci.nextExp, members: ci.members, maxMembers: ci.maxMembers, leader: ci.leader, at: appliedAt });
  }
  if (fetchedSync.clanRank) {
    const cr = fetchedSync.clanRank;
    ps.clan = Object.assign({}, ps.clan || {}, {
      rankPosition: cr.position || null,
      rankXp: cr.xp || 0,
      above: cr.above || null,
      below: cr.below || null,
      rankAt: appliedAt
    });
    if (cr.position > 0) clanNow.rank = cr.position;
    if (cr.xp > 0 && !fetchedSync.clanInfo) clanNow.xp = cr.xp;
    if (!clanNow.name) clanNow.name = 'eQuipeeFANATIC';
    const prevPbClan2 = (clanNow.pb && typeof clanNow.pb === 'object') ? Object.assign({}, clanNow.pb) : {};
    prevPbClan2.rankPosition = cr.position || null;
    prevPbClan2.above = cr.above || null;
    prevPbClan2.below = cr.below || null;
    prevPbClan2.rankAt = appliedAt;
    clanNow.pb = prevPbClan2;
  }
  if (fetchedSync.clanInfo || fetchedSync.clanRank) dataSyncF.clan = clanNow;
  if (!dataSyncF.adminData || typeof dataSyncF.adminData !== 'object' || Array.isArray(dataSyncF.adminData)) dataSyncF.adminData = {};
  if (!dataSyncF.adminData.members || typeof dataSyncF.adminData.members !== 'object' || Array.isArray(dataSyncF.adminData.members)) dataSyncF.adminData.members = {};
  const admSync = dataSyncF.adminData.members;
  const byNormSync = {};
  Object.keys(admSync).forEach(function (k) {
    const mm = admSync[k];
    if (mm && typeof mm === 'object') byNormSync[pbNorm(canonicalDisplayNick(mm.nick || k))] = k;
  });
  ps.members = (ps.members && typeof ps.members === 'object' && !Array.isArray(ps.members)) ? ps.members : {};
  /* Membros que saíram do clã: marca como "saiu" para sair do ranking da
     temporada; se voltarem depois, são reativados como membros novos. */
  const officialNormSet = {};
  (fetchedSync.clanNorms || []).forEach(function (k) { officialNormSet[k] = true; });
  const officialListOk = !!(fetchedSync.clanMembersOk && Object.keys(officialNormSet).length > 0);
  if (officialListOk) {
    Object.keys(admSync).forEach(function (k) {
      const mm = admSync[k];
      if (!mm || typeof mm !== 'object' || mm._deleted) return;
      const nk = pbNorm(canonicalDisplayNick(mm.nick || k));
      if (!nk) return;
      if (officialNormSet[nk]) {
        if (mm.pbClanLeft) {
          delete mm.pbClanLeft;
          delete mm.pbClanLeftAt;
          mm.pbClanMember = true;
          mm.pbClanJoinedAt = appliedAt;
          mm.pbNewMember = true;
          mm.pbSyncedAt = appliedAt;
        } else {
          mm.pbClanMember = true;
          if (!mm.pbClanJoinedAt) mm.pbClanJoinedAt = Number(mm.pbSyncedAt) || appliedAt;
          // Membros importados do clã oficial que ainda não têm conta no site
          // entram no filtro "Membros novos" (por 30 dias).
          if (!mm.pbNewMember && String(mm.status || '') === 'Sem conta' && !mm.createdAt) {
            mm.pbNewMember = true;
            mm.pbClanJoinedAt = appliedAt;
          }
        }
      } else {
        if (mm.pbClanMember || !mm.pbClanLeft) {
          mm.pbClanMember = false;
          mm.pbClanLeft = true;
          mm.pbClanLeftAt = appliedAt;
          delete mm.pbNewMember;
          ps.members[k] = Object.assign({}, ps.members[k] || { nick: mm.nick || k }, { nick: mm.nick || k, inClan: false, left: true, at: appliedAt });
        }
      }
    });
  }
  (fetchedSync.results || []).forEach(function (r) {
    const nk = pbNorm(canonicalDisplayNick(r.nick));
    let mk = byNormSync[nk];
    if (!mk) {
      // Membro oficial do clã que ainda não existia no site: cria o cadastro
      // para ele entrar no ranking da temporada com patente/XP sincronizados.
      let newKey = canonicalDisplayNick(r.nick) || r.nick;
      let suffix = 0;
      while (admSync[newKey] && typeof admSync[newKey] === 'object') {
        suffix++;
        newKey = (canonicalDisplayNick(r.nick) || r.nick) + '_pb' + (suffix > 1 ? suffix : '');
      }
      admSync[newKey] = {
        nick: r.nick, role: 'Membro', status: 'Sem conta', points: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0,
        pbClanMember: true, pbClanJoinedAt: appliedAt, pbNewMember: true
      };
      byNormSync[nk] = newKey;
      mk = newKey;
    }
    const mm = admSync[mk];
    if (!mm || typeof mm !== 'object') return;
    mm.pbClanMember = true;
    if (!mm.pbClanJoinedAt) mm.pbClanJoinedAt = appliedAt;
    mm.pbSyncedAt = appliedAt;
    const useRankKey = (r.found && r.rankKey) ? r.rankKey : (r.iconRankKey || '');
    const useRankName = (r.found && r.rankName) ? r.rankName : (r.iconRankName || '');
    if (r.found && r.xp > 0) { mm.pbXp = r.xp; mm.pbXpAt = appliedAt; }
    if (useRankName) mm.pbOfficialRank = useRankName;
    if (useRankKey) {
      mm.pbRank = useRankKey;
      mm.pbRankAt = appliedAt;
      mm.patente = PB_KEY_TO_LEGACY_CODE[useRankKey] || null;
    }
    ps.members[mk] = {
      nick: r.nick,
      rankName: useRankName || '',
      rankKey: useRankKey || '',
      xp: r.xp || 0,
      at: appliedAt,
      inClan: true,
      found: !!r.found
    };
  });
  const psKeys = Object.keys(ps.members);
  if (psKeys.length > 220) psKeys.slice(0, psKeys.length - 220).forEach(function (k) { delete ps.members[k]; });
  ps.at = appliedAt;
  ps.lockAt = 0;
  ps.lastCount = (fetchedSync.results || []).length;
  ps.lastOk = (fetchedSync.results || []).filter(function (r) { return r && r.found; }).length;
  ps.candidatesTotal = fetchedSync.candidatesTotal || 0;
  ps.mode = opts.daily ? 'daily' : 'manual';
  ps.schedule = 'Diária • 04:30 (horário de Brasília)';
  ps.source = 'https://pointblank-latam.zepetto.com/br/clan/myclan';
  const savedSync = (await sql`
    update site_state set data = ${JSON.stringify(dataSyncF)}::jsonb, updated_at = now() where id = 1
    returning updated_at`)[0];
  return { ok: true, pbSync: ps, updatedAt: savedSync ? savedSync.updated_at : null };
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

/* Só aprova sozinho print com leitura completa, placar válido, prêmios
   coerentes com os jogadores identificados e sem duplicidade. */
function validAutoPrint(p, serverPrints) {
  const awards = Array.isArray(p.awards) ? p.awards : [];
  if (!awards.length || awards.length > 8) return false;
  const numOk = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 500; };
  const numOpt = function (v) { return v === undefined || v === null || numOk(v); };
  if (!awards.every(function (a) {
    return a && typeof a.nick === 'string' && a.nick.length > 0 && a.nick.length <= 60 &&
      numOk(a.pts) && numOk(a.fg) && numOpt(a.kills) && numOpt(a.deaths) && numOpt(a.assists);
  })) return false;
  if (!numOk(Number(p.fgAmount || 0))) return false;
  const f = p.analysis && p.analysis.fields;
  if (!f || (f.result !== 'win' && f.result !== 'loss')) return false;

  // Prêmios só para jogadores realmente identificados na leitura (membro do clã
  // no placar), sem repetir o mesmo nick e dentro de limites de uma partida.
  const matched = {};
  ((p.analysis && p.analysis.players) || []).forEach(function (pl) {
    if (pl && pl.matchedNick) matched[normNick(canonicalDisplayNick(pl.matchedNick))] = true;
  });
  const seenAward = {};
  for (let i = 0; i < awards.length; i++) {
    const a = awards[i];
    const key = normNick(canonicalDisplayNick(a.nick));
    if (!key || seenAward[key] || !matched[key]) return false;
    seenAward[key] = true;
    if (Number(a.pts) > 50 || Number(a.fg) > 5) return false;
  }
  // FG informado precisa bater com a soma dos prêmios (máx. 10 FG por partida).
  const sumFg = Math.round(awards.reduce(function (s, a) { return s + (Number(a.fg) || 0); }, 0) * 100) / 100;
  if (sumFg > 10 || Math.abs(sumFg - (Number(p.fgAmount) || 0)) > 0.011) return false;

  const sig = p.analysis && p.analysis.signature;
  // Só partida já APROVADA bloqueia duplicidade; rascunhos/recusados antigos
  // (ex.: reenvio corrigido do mesmo print) não impedem a aprovação nova.
  const dup = serverPrints.some(function (q) {
    if (!q || q.id === p.id || q.status !== 'approved') return false;
    if (p.imageSig && q.imageSig && q.imageSig === p.imageSig) return true;
    return !!(sig && q.analysis && q.analysis.signature === sig);
  });
  return !dup;
}

/* Ao aprovar uma partida, o cliente envia a linha do membro já com os novos
   pontos/vitórias. O servidor nunca aceita cargo/status/foto vindos daí:
   copia apenas os campos estatísticos permitidos do próprio membro. */
function cleanAwardedMemberRow(incomingRow, prevRow) {
  const prev = (prevRow && typeof prevRow === 'object' && !Array.isArray(prevRow)) ? prevRow : {};
  const out = Object.assign({}, prev);
  if (!incomingRow || typeof incomingRow !== 'object' || Array.isArray(incomingRow)) return out;
  if (typeof incomingRow.nick === 'string' && incomingRow.nick.trim()) out.nick = incomingRow.nick.trim().slice(0, 60);
  ['points', 'wins', 'losses', 'deaths', 'kills', 'assists'].forEach(function (k) {
    if (incomingRow[k] === undefined) return;
    const n = Number(incomingRow[k]);
    if (isFinite(n)) out[k] = Math.max(0, Math.round(n));
  });
  if (incomingRow.fg !== undefined) {
    const fg = Number(incomingRow.fg);
    if (isFinite(fg)) out.fg = Math.round(Math.max(0, Math.min(1000000, fg)) * 100) / 100;
  }
  ['bonusSpins', 'spinsTotal', 'results'].forEach(function (k) {
    if (incomingRow[k] === undefined) return;
    const n = Number(incomingRow[k]);
    if (isFinite(n)) out[k] = Math.max(0, Math.min(1000000, Math.round(n)));
  });
  if (incomingRow._crestMember === true) out._crestMember = true;
  if (!out.role) out.role = 'Membro';
  if (!out.status) out.status = 'Sem conta';
  return out;
}

/* Aplica só o patch estatístico vindo da correção de uma partida aprovada,
   preservando cargo/status/foto/etc. do membro (nunca aceita esses campos do
   cliente). Campos ausentes no patch mantêm o valor anterior. */
function applyMemberStatPatch(prevRow, incomingRow) {
  const out = Object.assign({}, (prevRow && typeof prevRow === 'object' && !Array.isArray(prevRow)) ? prevRow : {});
  if (!incomingRow || typeof incomingRow !== 'object' || Array.isArray(incomingRow)) return out;
  if (typeof incomingRow.nick === 'string' && incomingRow.nick.trim()) out.nick = incomingRow.nick.trim().slice(0, 60);
  ['points', 'wins', 'losses', 'kills', 'deaths', 'assists'].forEach(function (k) {
    if (incomingRow[k] === undefined) return;
    const n = Number(incomingRow[k]);
    if (isFinite(n)) out[k] = Math.max(0, Math.round(n));
  });
  if (incomingRow._crestMember === true) out._crestMember = true;
  return out;
}

function round2n(v) {
  const n = Number(v);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/* Chave do membro no adminData.members (casa por nick canônico, sem apelidos). */
function memberKeyFor(members, base, nick) {
  const nk = normNick(canonicalDisplayNick(nick));
  if (!nk) return null;
  const list = Object.keys(members || {});
  let hit = list.filter(function (k) { return normNick(canonicalDisplayNick(k)) === nk; })[0];
  if (!hit) hit = Object.keys(base || {}).filter(function (k) { return normNick(canonicalDisplayNick(k)) === nk; })[0];
  return hit || canonicalDisplayNick(nick);
}

/* Já foi creditado para esse nick? (aceita true ou objeto, compara canônico) */
function printCreditedFor(p, nick) {
  if (!p || !p.credited || typeof p.credited !== 'object' || Array.isArray(p.credited)) return false;
  const nk = normNick(canonicalDisplayNick(nick));
  if (!nk) return false;
  return Object.keys(p.credited).some(function (k) {
    return p.credited[k] && normNick(canonicalDisplayNick(k)) === nk;
  });
}

function mergePrizeQueue() {
  const out = [], seen = {};
  for (let i = 0; i < arguments.length; i++) {
    const arr = arguments[i];
    if (!Array.isArray(arr)) continue;
    arr.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      const id = g.id ? String(g.id) : '';
      if (id) { if (seen[id]) return; seen[id] = true; }
      out.push(g);
    });
  }
  return out.slice(-140);
}

function fgGrantEntry(print, award, fg) {
  const nk = normNick(canonicalDisplayNick(award.nick));
  return {
    id: 'printfg-' + String(print.id) + '-' + nk,
    type: 'fg', qty: fg,
    label: '+' + String(fg).replace('.', ',') + ' FG • Partida ' + String(print.id).toUpperCase(),
    source: 'FG de partida aprovada', by: 'IA FANATIC', printId: String(print.id), at: Date.now()
  };
}
function spinGrantEntry(print, award) {
  const nk = normNick(canonicalDisplayNick(award.nick));
  return {
    id: 'printspin-' + String(print.id) + '-' + nk,
    type: 'spins', qty: 1,
    label: '+1 giro bônus • 25 vitórias (partida ' + String(print.id).toUpperCase() + ')',
    source: 'FG de partida aprovada', by: 'IA FANATIC', printId: String(print.id), at: Date.now()
  };
}

/* Aplica os prêmios das partidas aprovadas no SERVIDOR, em cima do estado
   atual do banco (baseMembers). Assim os pontos/estatísticas e o FG entram
   sempre 100% em cada membro, mesmo que o snapshot do navegador esteja
   atrasado ou tenha sido parcialmente sobrescrito por outro aparelho.
   FG/giros: o dono do print já pode ter recebido no próprio navegador
   (crédito self); os outros jogadores recebem pela fila de prêmios do membro
   (entregue ao abrir o site/entrar) e o saldo do membro já é atualizado. */
function applyPrintAwardsServer(members, prints, baseMembers) {
  if (!members || typeof members !== 'object' || Array.isArray(members)) return;
  const base = (baseMembers && typeof baseMembers === 'object' && !Array.isArray(baseMembers)) ? baseMembers : {};
  const accum = {};
  const keyCache = {};
  function findKey(nick) {
    if (Object.prototype.hasOwnProperty.call(keyCache, nick)) return keyCache[nick];
    const key = memberKeyFor(members, base, nick);
    keyCache[nick] = key;
    return key;
  }
  (Array.isArray(prints) ? prints : []).forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    const f = (p.analysis && p.analysis.fields) || {};
    const win = f.result === 'win';
    const loss = f.result === 'loss';
    const ownerKey = normNick(canonicalDisplayNick(p.owner || ''));
    // Crédito já existente só é aceito para o próprio dono do print.
    const keepCredited = {};
    (Array.isArray(p.awards) ? p.awards : []).forEach(function (a) {
      if (!a || typeof a.nick !== 'string' || !a.nick) return;
      const nk = normNick(canonicalDisplayNick(a.nick));
      if (ownerKey && nk === ownerKey && printCreditedFor(p, a.nick)) keepCredited[canonicalDisplayNick(a.nick)] = true;
    });
    const creditedOut = {};
    (Array.isArray(p.awards) ? p.awards : []).forEach(function (a) {
      if (!a || typeof a.nick !== 'string' || !a.nick) return;
      const key = findKey(a.nick);
      if (!key) return;
      const o = accum[key] || (accum[key] = { pts: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, fg: 0, grants: [] });
      o.pts += Number(a.pts) || 0;
      if (win) o.wins += 1;
      else if (loss) o.losses += 1;
      o.kills += Number(a.kills) || 0;
      o.deaths += Number(a.deaths) || 0;
      o.assists += Number(a.assists) || 0;
      const nk = normNick(canonicalDisplayNick(a.nick));
      const selfCredited = !!(ownerKey && nk === ownerKey && keepCredited[canonicalDisplayNick(a.nick)]);
      if (selfCredited) creditedOut[canonicalDisplayNick(a.nick)] = true;
      const fg = round2n(a.fg);
      if (fg > 0 || a.spinBonus) {
        creditedOut[canonicalDisplayNick(a.nick)] = true;
        if (!selfCredited) {
          if (fg > 0) { o.fg = round2n(o.fg + fg); o.grants.push(fgGrantEntry(p, a, fg)); }
          if (a.spinBonus) o.grants.push(spinGrantEntry(p, a));
        }
      }
    });
    p.credited = creditedOut;
    if (Number(p.fgAmount) > 0) p.fgCredited = true;
  });
  Object.keys(accum).forEach(function (key) {
    const o = accum[key];
    const inc = (members[key] && typeof members[key] === 'object' && !Array.isArray(members[key])) ? members[key] : {};
    const cur = (base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) ? base[key] : {};
    const out = Object.assign({}, cur, inc);
    out.nick = out.nick || key;
    const baseNum = function (field) {
      const c = Number(cur[field]);
      return isFinite(c) ? c : (Number(inc[field]) || 0);
    };
    out.points = Math.max(0, Math.round(baseNum('points') + o.pts));
    out.wins = Math.max(0, Math.round(baseNum('wins') + o.wins));
    out.losses = Math.max(0, Math.round(baseNum('losses') + o.losses));
    out.kills = Math.max(0, Math.round(baseNum('kills') + o.kills));
    out.deaths = Math.max(0, Math.round(baseNum('deaths') + o.deaths));
    out.assists = Math.max(0, Math.round(baseNum('assists') + o.assists));
    if (o.fg > 0) {
      const curFg = Number(cur.fg);
      const incFg = Number(inc.fg);
      const baseFg = isFinite(curFg) ? curFg : (isFinite(incFg) ? incFg : 0);
      out.fg = round2n(Math.max(0, baseFg + o.fg));
    }
    if (o.grants && o.grants.length) {
      out.prizeQueue = mergePrizeQueue(inc.prizeQueue, cur.prizeQueue, o.grants);
      if (!out.role) out.role = cur.role || 'Membro';
      if (!out.status) out.status = cur.status || 'Sem conta';
    }
    if (!out.role) out.role = 'Membro';
    if (!out.status) out.status = 'Sem conta';
    members[key] = out;
  });
}

/* Snapshot antigo do Master não pode desfazer o FG já creditado pelo servidor
   em partidas aprovadas: reaplica os créditos que faltam usando o id fixo do
   prêmio (idempotente, nunca credita duas vezes). */
function mergeServerPrintCredits(data, currentNow) {
  try {
    const curList = Array.isArray(currentNow.matchPrints) ? currentNow.matchPrints : [];
    const curById = {};
    curList.forEach(function (q) { if (q && q.id) curById[String(q.id)] = q; });
    const list = Array.isArray(data.matchPrints) ? data.matchPrints : [];
    if (!list.length) return;
    const curMembers = (currentNow.adminData && currentNow.adminData.members && typeof currentNow.adminData.members === 'object' && !Array.isArray(currentNow.adminData.members)) ? currentNow.adminData.members : {};
    list.forEach(function (p) {
      if (!p || p.status !== 'approved' || !p.id) return;
      const q = curById[String(p.id)];
      if (!q || q.status !== 'approved') return;
      const qCred = (q.credited && typeof q.credited === 'object' && !Array.isArray(q.credited)) ? q.credited : {};
      const missing = Object.keys(qCred).filter(function (k) { return qCred[k] && !printCreditedFor(p, k); });
      if (!missing.length) return;
      data.adminData = (data.adminData && typeof data.adminData === 'object' && !Array.isArray(data.adminData)) ? data.adminData : {};
      data.adminData.members = (data.adminData.members && typeof data.adminData.members === 'object' && !Array.isArray(data.adminData.members)) ? data.adminData.members : {};
      const members = data.adminData.members;
      p.credited = (p.credited && typeof p.credited === 'object' && !Array.isArray(p.credited)) ? p.credited : {};
      missing.forEach(function (ck) {
        const canonCk = canonicalDisplayNick(ck);
        const award = (Array.isArray(q.awards) ? q.awards : []).filter(function (a) {
          return a && a.nick && normNick(canonicalDisplayNick(a.nick)) === normNick(canonCk);
        })[0];
        if (!award) return;
        p.credited[canonCk] = true;
        const fg = round2n(award.fg);
        const spin = award.spinBonus ? 1 : 0;
        if (!(fg > 0) && !spin) return;
        const key = memberKeyFor(members, curMembers, award.nick);
        if (!key) return;
        const curRow = (curMembers[key] && typeof curMembers[key] === 'object' && !Array.isArray(curMembers[key])) ? curMembers[key] : {};
        const prevRow = (members[key] && typeof members[key] === 'object' && !Array.isArray(members[key])) ? members[key] : {};
        const out = Object.assign({}, curRow, prevRow);
        const queue = Array.isArray(out.prizeQueue) ? out.prizeQueue : [];
        const hasGrant = function (id) { return queue.some(function (g) { return g && String(g.id) === id; }); };
        const addGrants = [];
        if (fg > 0) {
          const entry = fgGrantEntry(q, award, fg);
          if (!hasGrant(entry.id)) {
            const incFg = Number(prevRow.fg);
            const baseFg = isFinite(incFg) ? incFg : (Number(curRow.fg) || 0);
            out.fg = round2n(Math.max(0, baseFg + fg));
            addGrants.push(entry);
          }
        }
        if (spin > 0) {
          const entryS = spinGrantEntry(q, award);
          if (!hasGrant(entryS.id)) addGrants.push(entryS);
        }
        if (addGrants.length) {
          out.prizeQueue = mergePrizeQueue(out.prizeQueue, addGrants);
          if (!out.nick) out.nick = curRow.nick || award.nick;
          if (!out.role) out.role = curRow.role || 'Membro';
          if (!out.status) out.status = curRow.status || 'Sem conta';
          members[key] = out;
        }
      });
      if (Number(q.fgAmount) > 0) p.fgCredited = true;
    });
  } catch (e) { /* não bloqueia o salvamento */ }
}

function rawNorm(v) { return String(v == null ? '' : v).normalize('NFKC').trim().toLowerCase(); }
function exactMemberKey(members, nick) {
  const nk = rawNorm(nick);
  if (!nk) return null;
  const keys = Object.keys(members || {});
  let hit = keys.filter(function (k) { return rawNorm(k) === nk; })[0];
  if (!hit) hit = keys.filter(function (k) { const r = members[k]; return r && r.nick && rawNorm(r.nick) === nk; })[0];
  return hit || null;
}
function printRevision(p) {
  return Math.max(
    Number(p && p.correctedAt) || 0,
    Number(p && p.reviewedAt) || 0,
    Number(p && p.approvedAt) || 0,
    Number(p && p.at) || 0
  );
}

/* Partidas: um snapshot antigo do Master nunca apaga nem rebaixa partidas que
   o servidor já tem (aprovada/corrigida/recusada). Para cada id fica a versão
   mais recente (revisão = maior timestamp de decisão/correção). Exclusão só
   pela ação delete-print (printsDeleted). */
function mergePrintsForMaster(incomingList, currentList, deletedIds) {
  const del = {};
  (Array.isArray(deletedIds) ? deletedIds : []).forEach(function (id) { del[String(id)] = true; });
  const byId = {};
  const order = [];
  function add(p) {
    if (!p || !p.id) return;
    const id = String(p.id);
    if (del[id]) return;
    if (!byId[id]) { byId[id] = p; order.push(id); return; }
    if (printRevision(p) > printRevision(byId[id])) byId[id] = p;
  }
  (Array.isArray(currentList) ? currentList : []).forEach(add);
  (Array.isArray(incomingList) ? incomingList : []).forEach(add);
  return order.map(function (id) { return byId[id]; });
}

/* Estatísticas (pontos/V/D/K/D/A) derivadas no servidor: base guardada em
   __statsGuard + prêmios das partidas aprovadas desde o corte. Assim nenhum
   snapshot atrasado consegue reverter pontos, e recusar/desfazer/corrigir uma
   partida recalcula tudo certo automaticamente. */
function reconcileStatsGuard(data, currentNow) {
  try {
    const curGuard = (currentNow && currentNow.__statsGuard && typeof currentNow.__statsGuard === 'object' && currentNow.__statsGuard.base) ? currentNow.__statsGuard : null;
    const incGuard = (data && data.__statsGuard && typeof data.__statsGuard === 'object' && data.__statsGuard.base) ? data.__statsGuard : null;
    const guard = incGuard || curGuard;
    if (!guard) return;
    const cutoff = Number(guard.cutoff) || 0;
    data.__statsGuard = { cutoff: cutoff, base: guard.base };
    data.adminData = (data.adminData && typeof data.adminData === 'object' && !Array.isArray(data.adminData)) ? data.adminData : {};
    data.adminData.members = (data.adminData.members && typeof data.adminData.members === 'object' && !Array.isArray(data.adminData.members)) ? data.adminData.members : {};
    const members = data.adminData.members;
    const ps = Array.isArray(data.matchPrints) ? data.matchPrints : [];
    const acc = {};
    ps.forEach(function (p) {
      if (!p || p.status !== 'approved') return;
      if ((Number(p.approvedAt || p.at) || 0) < cutoff) return;
      const f = (p.analysis && p.analysis.fields) || {};
      const win = f.result === 'win';
      const loss = f.result === 'loss';
      (Array.isArray(p.awards) ? p.awards : []).forEach(function (a) {
        if (!a || !a.nick) return;
        const rowKey = exactMemberKey(members, a.nick) || canonicalDisplayNick(a.nick);
        const o = acc[rowKey] || (acc[rowKey] = { pts: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 });
        o.pts += Number(a.pts) || 0;
        if (win) o.wins += 1; else if (loss) o.losses += 1;
        o.kills += Number(a.kills) || 0;
        o.deaths += Number(a.deaths) || 0;
        o.assists += Number(a.assists) || 0;
      });
    });
    const doneRows = {};
    const base = guard.base || {};
    Object.keys(base).forEach(function (oldKey) {
      const curKey = exactMemberKey(members, oldKey) || exactMemberKey(members, canonicalDisplayNick(oldKey));
      if (!curKey || doneRows[curKey]) return;
      const row = members[curKey];
      const old = base[oldKey] || {};
      if (!row) return;
      const a = acc[curKey] || { pts: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0 };
      row.points = Math.max(0, Math.round((Number(old.points) || 0) + a.pts));
      row.wins = Math.max(0, Math.round((Number(old.wins) || 0) + a.wins));
      row.losses = Math.max(0, Math.round((Number(old.losses) || 0) + a.losses));
      row.kills = Math.max(0, Math.round((Number(old.kills) || 0) + a.kills));
      row.deaths = Math.max(0, Math.round((Number(old.deaths) || 0) + a.deaths));
      row.assists = Math.max(0, Math.round((Number(old.assists) || 0) + a.assists));
      doneRows[curKey] = true;
    });
    Object.keys(acc).forEach(function (curKey) {
      if (doneRows[curKey]) return;
      if (exactMemberKey(base, curKey)) return;
      const row = members[curKey];
      if (!row || row._deleted) return;
      const a = acc[curKey];
      row.points = Math.max(0, Math.round(a.pts));
      row.wins = Math.max(0, Math.round(a.wins));
      row.losses = Math.max(0, Math.round(a.losses));
      row.kills = Math.max(0, Math.round(a.kills));
      row.deaths = Math.max(0, Math.round(a.deaths));
      row.assists = Math.max(0, Math.round(a.assists));
      doneRows[curKey] = true;
    });
  } catch (e) { /* não bloqueia o salvamento */ }
}

/* Créditos de FG/giros das partidas: o que o servidor já concedeu (fila de
   prêmios + marcador do print) fica registrado em __fgGuard e é reaplicado se
   um snapshot atrasado não trouxer. Nunca credita duas vezes (id do prêmio). */
function reconcileFgGuard(data, currentNow) {
  try {
    const curG = (currentNow && currentNow.__fgGuard && typeof currentNow.__fgGuard === 'object') ? currentNow.__fgGuard : {};
    const incG = (data && data.__fgGuard && typeof data.__fgGuard === 'object') ? data.__fgGuard : {};
    const grants = Object.assign({}, curG.grants || {}, incG.grants || {});
    const claimFix = incG.claimFix || curG.claimFix || null;
    data.adminData = (data.adminData && typeof data.adminData === 'object' && !Array.isArray(data.adminData)) ? data.adminData : {};
    data.adminData.members = (data.adminData.members && typeof data.adminData.members === 'object' && !Array.isArray(data.adminData.members)) ? data.adminData.members : {};
    const members = data.adminData.members;
    // Aprende/registra os créditos já concedidos (entradas de fila printfg-/printspin-).
    [members, (currentNow && currentNow.adminData && currentNow.adminData.members) || {}].forEach(function (mem) {
      Object.keys(mem || {}).forEach(function (k) {
        const row = mem[k];
        if (!row || !Array.isArray(row.prizeQueue)) return;
        row.prizeQueue.forEach(function (g) {
          if (!g || !g.id) return;
          const gid = String(g.id);
          if (!/^printfg-|^printspin-/.test(gid)) return;
          if (!grants[gid]) {
            grants[gid] = {
              id: gid, nick: (row.nick || k),
              fg: g.type === 'fg' ? (Number(g.qty) || 0) : 0,
              spin: g.type === 'spins' ? 1 : 0,
              printId: g.printId || null, at: g.at || Date.now()
            };
          }
        });
      });
    });
    // Reaplica na fila/saldo quem faltar (snapshot antigo) e garante credited no print.
    const ps = Array.isArray(data.matchPrints) ? data.matchPrints : [];
    const printById = {};
    ps.forEach(function (p) { if (p && p.id) printById[String(p.id)] = p; });
    Object.keys(grants).forEach(function (gid) {
      const g = grants[gid];
      if (!g || !g.nick) return;
      const ck = canonicalDisplayNick(g.nick);
      const rowKey = exactMemberKey(members, ck) || ck;
      let row = members[rowKey];
      if (!row) {
        const curRow = (currentNow && currentNow.adminData && currentNow.adminData.members && exactMemberKey(currentNow.adminData.members, ck)) ? currentNow.adminData.members[exactMemberKey(currentNow.adminData.members, ck)] : null;
        row = members[rowKey] = Object.assign({ nick: ck, role: 'Membro', status: 'Sem conta', fg: 0 }, curRow || {});
      }
      row.prizeQueue = Array.isArray(row.prizeQueue) ? row.prizeQueue.slice() : [];
      const has = row.prizeQueue.some(function (x) { return x && String(x.id) === gid; });
      if (!has) {
        const entry = {
          id: gid, type: g.spin ? 'spins' : 'fg', qty: g.spin ? 1 : (Number(g.fg) || 0),
          label: g.spin ? ('+1 giro bônus • 25 vitórias (partida ' + String(g.printId || '').toUpperCase() + ')')
            : ('+' + String(g.fg || 0).replace('.', ',') + ' FG • Partida ' + String(g.printId || '').toUpperCase()),
          source: 'FG de partida aprovada', by: 'IA FANATIC', printId: g.printId, at: g.at || Date.now()
        };
        row.prizeQueue.push(entry);
        if (Number(g.fg) > 0) row.fg = round2n(Math.max(0, (Number(row.fg) || 0) + (Number(g.fg) || 0)));
      }
      members[rowKey] = row;
      const p = g.printId ? printById[String(g.printId)] : null;
      if (p) {
        p.credited = (p.credited && typeof p.credited === 'object' && !Array.isArray(p.credited)) ? p.credited : {};
        p.credited[ck] = true;
      }
    });
    if (claimFix && claimFix.nick && claimFix.marker) {
      const ck = canonicalDisplayNick(claimFix.nick);
      const rowKey = exactMemberKey(members, ck) || ck;
      const row = members[rowKey];
      if (row && !row[claimFix.marker]) {
        row.fg = round2n(Math.max(0, (Number(row.fg) || 0) + (Number(claimFix.delta) || 0)));
        row[claimFix.marker] = true;
      }
    }
    data.__fgGuard = { grants: grants, claimFix: claimFix };
  } catch (e) { /* não bloqueia o salvamento */ }
}

/* Patente PB escolhida pelo membro no painel dele: fica na linha do membro
   (adminData.members[nick].pbRank) para aparecer no ranking de todos.
   Guarda contra snapshot atrasado no PUT do Master (pbRankAt mais recente). */
function reconcilePbRanks(data, currentNow) {
  try {
    const curM = (currentNow && currentNow.adminData && currentNow.adminData.members && typeof currentNow.adminData.members === 'object' && !Array.isArray(currentNow.adminData.members)) ? currentNow.adminData.members : null;
    if (!curM) return;
    data.adminData = (data.adminData && typeof data.adminData === 'object' && !Array.isArray(data.adminData)) ? data.adminData : {};
    data.adminData.members = (data.adminData.members && typeof data.adminData.members === 'object' && !Array.isArray(data.adminData.members)) ? data.adminData.members : {};
    const incM = data.adminData.members;
    Object.keys(curM).forEach(function (k) {
      const c = curM[k];
      if (!c || typeof c !== 'object') return;
      const cAt = Number(c.pbRankAt) || 0;
      if (!cAt) return;
      let ik = incM[k] ? k : null;
      if (!ik) {
        const nk = normNick(canonicalDisplayNick(k));
        ik = Object.keys(incM).filter(function (x) {
          const r = incM[x];
          return normNick(canonicalDisplayNick(x)) === nk || (r && r.nick && normNick(canonicalDisplayNick(r.nick)) === nk);
        })[0];
      }
      if (!ik) return;
      const inc = (incM[ik] && typeof incM[ik] === 'object' && !Array.isArray(incM[ik])) ? incM[ik] : (incM[ik] = { nick: c.nick || k });
      const iAt = Number(inc.pbRankAt) || 0;
      if (cAt > iAt) {
        if (c.pbRank) inc.pbRank = c.pbRank; else delete inc.pbRank;
        inc.pbRankAt = cAt;
      }
    });
  } catch (e) { /* não bloqueia o salvamento */ }
}

/* No PUT do Master: garante que partidas recém-aprovadas neste snapshot
   tenham seus prêmios aplicados no servidor (antídoto contra snapshot velho)
   e que créditos já feitos pelo servidor não sejam perdidos. */
function reconcileMasterApproved(data, currentNow) {
  try {
    const prev = Array.isArray(currentNow.matchPrints) ? currentNow.matchPrints : [];
    const prevApproved = {};
    prev.forEach(function (p) { if (p && p.id && p.status === 'approved') prevApproved[String(p.id)] = true; });
    const incoming = Array.isArray(data.matchPrints) ? data.matchPrints : [];
    const newly = incoming.filter(function (p) { return p && p.status === 'approved' && !prevApproved[String(p.id)]; });
    if (newly.length) {
      data.adminData = (data.adminData && typeof data.adminData === 'object' && !Array.isArray(data.adminData)) ? data.adminData : {};
      data.adminData.members = (data.adminData.members && typeof data.adminData.members === 'object' && !Array.isArray(data.adminData.members)) ? data.adminData.members : {};
      const baseMembers = (currentNow.adminData && currentNow.adminData.members && typeof currentNow.adminData.members === 'object' && !Array.isArray(currentNow.adminData.members)) ? currentNow.adminData.members : {};
      applyPrintAwardsServer(data.adminData.members, newly, baseMembers);
    }
  } catch (e) { /* não bloqueia o salvamento */ }
  mergeServerPrintCredits(data, currentNow);
}

/* Decisão do auxiliar sobre print PENDENTE (conferência/reanálise), já validada:
   - reanálise: atualiza só a leitura, continua pendente e sem prêmios;
   - recusa: motivo registrado, sem prêmios;
   - aprovação: mesmas travas da auto-aprovação (sem duplicidade) e prêmios
     somente dos jogadores marcados na análise. Retorna null para ignorar. */
function auxPrintDecision(serverPrint, incoming, serverPrints) {
  if (!serverPrint || serverPrint.status !== 'pending') return null;
  if (!incoming || typeof incoming !== 'object' || String(incoming.id || '') !== String(serverPrint.id || '')) return null;

  if (incoming.status === 'pending') {
    const an = incoming.analysis;
    if (!an || typeof an !== 'object' || !Array.isArray(an.players)) return null;
    const out = Object.assign({}, serverPrint, { status: 'pending' });
    out.analysis = an;
    if (incoming.serverSig) out.serverSig = String(incoming.serverSig).slice(0, 120);
    out.statusNote = String(incoming.statusNote || 'Reanálise concluída • confira').slice(0, 160);
    if (incoming.stage) out.stage = String(incoming.stage).slice(0, 80);
    delete out.awards; delete out.review; delete out.spinsOwed;
    out.fgAmount = 0; out.fgClaimed = false; out.fgCredited = false;
    return out;
  }

  if (incoming.status === 'rejected') {
    const out = Object.assign({}, serverPrint, {
      status: 'rejected',
      rejectNote: String(incoming.rejectNote || 'Recusada pelo Auxiliar').slice(0, 160),
      statusNote: 'Recusada pelo Auxiliar',
      reviewedAt: Date.now(),
      review: { by: 'Auxiliar', at: Date.now() }
    });
    delete out.awards; delete out.spinsOwed;
    out.fgAmount = 0; out.fgClaimed = false; out.fgCredited = false;
    return out;
  }

  if (incoming.status !== 'approved') return null;
  const f = incoming.analysis && incoming.analysis.fields;
  if (!f || (f.result !== 'win' && f.result !== 'loss')) return null;
  if (!validAutoPrint(incoming, serverPrints)) return null;
  const matchedKeys = {};
  ((incoming.analysis && incoming.analysis.players) || []).forEach(function (p) {
    if (p && p.matchedNick) matchedKeys[normNick(canonicalDisplayNick(p.matchedNick))] = true;
  });
  const awards = Array.isArray(incoming.awards) ? incoming.awards : [];
  if (!awards.length || !awards.every(function (a) { return matchedKeys[normNick(canonicalDisplayNick(a && a.nick))] === true; })) return null;
  const out = Object.assign({}, incoming, {
    status: 'approved',
    approvedAt: Date.now(),
    statusNote: 'Aprovada pelo Auxiliar',
    review: { by: 'Auxiliar', at: Date.now() }
  });
  out.fgAmount = Math.round(awards.reduce(function (s, a) { return s + (Number(a.fg) || 0); }, 0) * 100) / 100;
  out.fgClaimed = false; out.fgCredited = false; out.fgClaimedAt = null;
  return out;
}

/* Crédito de premiação: cada membro só marca o próprio nick como creditado. */
function creditFor(serverCredit, incomingCredit, nick) {
  const out = Object.assign({}, serverCredit || {});
  if (!incomingCredit || typeof incomingCredit !== 'object') return out;
  const nk = normNick(canonicalDisplayNick(nick));
  Object.keys(incomingCredit).forEach(function (k) {
    if (incomingCredit[k] && normNick(canonicalDisplayNick(k)) === nk) out[nick] = true;
  });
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

/* ---------- Imagens dos prints (thumbs) fora do estado compartilhado ----------
   Cada thumb (~75KB) fica na tabela print_images e e servida sob
   demanda (/api/site?printImage=<id>). Assim o payload de
   GET/PUT de /api/site fica bem abaixo do limite de 4.000.000 bytes. */
let printImagesTableEnsured = false;
async function ensurePrintImagesTable() {
  if (printImagesTableEnsured) return;
  try {
    await sql`create table if not exists print_images (id text primary key, image text not null, updated_at timestamptz not null default now())`;
  } catch (e) { /* segue sem a tabela */ }
  printImagesTableEnsured = true;
}
function isThumbDataUrl(v) {
  return typeof v === 'string' && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(v) && v.length <= 600000;
}
function collectThumbItems(list) {
  const items = [];
  const seen = {};
  (Array.isArray(list) ? list : []).forEach(function (p) {
    if (!p || typeof p !== 'object') return;
    if (!p.id) return;
    const id = String(p.id).slice(0, 60);
    if (seen[id]) return;
    if (typeof p.thumb === 'string' && isThumbDataUrl(p.thumb)) { seen[id] = true; items.push({ id: id, thumb: p.thumb }); }
  });
  return items;
}
async function storePrintImages(items) {
  if (!items || !items.length) return;
  await ensurePrintImagesTable();
  const rows = items.map(function (x) { return { id: x.id, image: x.thumb }; });
  await sql`insert into print_images (id, image, updated_at) select t.id, t.image, now() from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as t(id text, image text) on conflict (id) do update set image = excluded.image, updated_at = now()`;
}
async function listPrintImageIds() {
  try {
    await ensurePrintImagesTable();
    const rows = (await sql`select id from print_images`) || [];
    const set = {};
    rows.forEach(function (r) { if (r && r.id) set[String(r.id).slice(0, 60)] = true; });
    return set;
  } catch (e) { return {}; }
}
/* Remove os thumb de data.matchPrints, grava-os em print_images e marca
   hasThumb nos registros conforme o banco. */
async function stripPrintThumbFields(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.matchPrints)) return;
  const items = collectThumbItems(data.matchPrints);
  if (items.length) await storePrintImages(items);
  data.matchPrints.forEach(function (p) {
    if (p && typeof p === 'object' && p.thumb) delete p.thumb;
  });
  const ids = await listPrintImageIds();
  data.matchPrints.forEach(function (p) {
    if (p && p.id && ids[String(p.id).slice(0, 60)]) p.hasThumb = true;
  });
}
async function migratePrintThumbRow(row) {
  const raw = (row && row.data) || {};
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.matchPrints)) return false;
  const items = collectThumbItems(raw.matchPrints);
  if (!items.length) return false;
  await storePrintImages(items);
  raw.matchPrints.forEach(function (p) { if (p && typeof p === 'object') delete p.thumb; });
  const upd = (await sql`
    insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(raw)}::jsonb, now())
    on conflict (id) do update set data = excluded.data, updated_at = now()
    returning updated_at`)[0];
  return true;
}

/* ---------- Bingo compartilhado: merge que nao deixa um snapshot
   antigo (ex.: telefone carregado antes da abertura no PC) sobrescrever
   o estado mais recente do bingo e dos sorteios. ---------- */
function normBingoState(b) {
  b = b && typeof b === 'object' ? b : {};
  const statusOk = ['idle', 'open', 'running', 'paused', 'finished'].indexOf(String(b.status || 'idle')) !== -1;
  return {
    mode: String(b.mode || 'auto'),
    status: statusOk ? b.status : 'idle',
    round: Math.max(1, Number(b.round) || 1),
    edition: b.edition && typeof b.edition === 'object' ? b.edition : {},
    allowed: Array.isArray(b.allowed) ? b.allowed.slice() : null,
    drawn: Array.isArray(b.drawn) ? b.drawn.slice() : [],
    cards: b.cards && typeof b.cards === 'object' && !Array.isArray(b.cards) ? b.cards : {},
    checksUsed: b.checksUsed && typeof b.checksUsed === 'object' && !Array.isArray(b.checksUsed) ? b.checksUsed : {},
    pendingCheck: b.pendingCheck && typeof b.pendingCheck === 'object' ? b.pendingCheck : null,
    lastCheck: b.lastCheck && typeof b.lastCheck === 'object' ? b.lastCheck : null,
    winner: b.winner || null,
    history: Array.isArray(b.history) ? b.history.slice() : [],
    animating: !!b.animating,
    animBall: b.animBall != null ? b.animBall : null,
    animUntil: Number(b.animUntil) || 0,
    ballEvery: Math.max(1, Number(b.ballEvery) || 5),
    nextBallAt: Number(b.nextBallAt) || 0
  };
}

function bingoDrawnPrefix(a, b) {
  if (a.length > b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function bingoHistoryIsPrefix(older, newer) {
  const n = Math.min(older.length, newer.length);
  for (let i = 0; i < n; i++) if (JSON.stringify(older[i]) !== JSON.stringify(newer[i])) return false;
  return true;
}
function mergeBingo(serverRaw, incomingRaw, isMaster, writerNick) {
  const server = normBingoState(serverRaw);
  const incoming = normBingoState(incomingRaw);
  if (Number(incoming.round) < server.round) return server;
  if (Number(incoming.round) > server.round) return incoming;
  const out = normBingoState(server);
  const writer = normNick(writerNick);
  // Controles de configuracao: apenas o Master.
  if (isMaster) {
    out.edition = incoming.edition;
    if (Array.isArray(incoming.allowed) && incoming.allowed.length) out.allowed = incoming.allowed.slice();
    out.mode = incoming.mode;
    out.ballEvery = incoming.ballEvery;
  }
  // Status.
  if (isMaster) {
    // O Master controla, mas nao regressa um encerramento da mesma rodada
    // por um snapshot antigo.
    if (out.status !== 'finished' || incoming.status === 'finished') out.status = incoming.status;
  } else if (incoming.status === 'finished' && incoming.winner) {
    out.status = 'finished';
  }
  // Sorteio das bolas e animacao.
  if (bingoDrawnPrefix(out.drawn, incoming.drawn) && incoming.drawn.length >= out.drawn.length) {
    out.drawn = incoming.drawn.slice();
    if (incoming.animating !== out.animating || incoming.animBall !== out.animBall || Number(incoming.animUntil) > 0) {
      out.animating = !!incoming.animating;
      out.animBall = incoming.animBall != null ? incoming.animBall : null;
      out.animUntil = Number(incoming.animUntil) || 0;
    }
    if (Number(incoming.nextBallAt) > 0) out.nextBallAt = Number(incoming.nextBallAt);
  } else if (out.animating && !incoming.animating && out.drawn.length === incoming.drawn.length) {
    out.animating = false; out.animBall = null; out.animUntil = 0;
  }
  // Conferencia de BINGO: um pedido novo (pendente) pausa a rodada;
  // a resolucao dele (lastCheck) volta para o sorteio.
  if (incoming.pendingCheck) {
    if (!out.pendingCheck || Number(incoming.pendingCheck.at) > Number(out.pendingCheck.at)) {
      out.pendingCheck = incoming.pendingCheck;
      if (out.status !== 'finished') out.status = 'paused';
    }
  }
  if (incoming.lastCheck) {
    if (!out.lastCheck || Number(incoming.lastCheck.at) > Number(out.lastCheck.at)) out.lastCheck = incoming.lastCheck;
    if (out.pendingCheck && out.lastCheck && Number(out.lastCheck.at) > Number(out.pendingCheck.at)) {
      out.pendingCheck = null;
      if (out.status === 'paused') out.status = 'running';
    }
  }
  // Premio e fechamento da rodada.
  if (incoming.winner) { out.winner = incoming.winner; if (out.status !== 'finished') out.status = 'finished'; }
  // Cartelas: membro so altera a propria; Master mantem as dos outros,
  // adicionando entradas novas do Master.
  if (isMaster) {
    const cards = {};
    Object.keys(out.cards || {}).forEach(function (k) { cards[k] = out.cards[k]; });
    Object.keys(incoming.cards || {}).forEach(function (k) { if (!cards[k]) cards[k] = incoming.cards[k]; });
    if (writer && incoming.cards && typeof incoming.cards === 'object' && incoming.cards[writer]) cards[writer] = incoming.cards[writer];
    out.cards = cards;
  } else if (writer && incoming.cards && typeof incoming.cards === 'object' && incoming.cards[writer]) {
    out.cards[writer] = incoming.cards[writer];
  }
  // Marcacoes/consultas: para o membro, apenas o proprio nick.
  if (isMaster) {
    const checks = {};
    Object.keys(out.checksUsed || {}).forEach(function (k) { checks[k] = out.checksUsed[k]; });
    Object.keys(incoming.checksUsed || {}).forEach(function (k) {
      const prev = checks[k];
      if (!prev) checks[k] = incoming.checksUsed[k];
      else checks[k] = Math.max(Number(prev) || 0, Number(incoming.checksUsed[k]) || 0);
    });
    out.checksUsed = checks;
  } else if (writer && incoming.checksUsed && typeof incoming.checksUsed === 'object' && incoming.checksUsed[writer] !== undefined) {
    out.checksUsed[writer] = incoming.checksUsed[writer];
  }
  // Historico de rodadas: adotar se o prefixo do servidor esta no incoming.
  if (incoming.history && bingoHistoryIsPrefix(out.history, incoming.history) && incoming.history.length >= out.history.length) {
    out.history = incoming.history.slice();
  }
  return out;
}
function mergeDrawResults(serverRaw, incomingRaw) {
  const out = {};
  const server = (serverRaw && typeof serverRaw === 'object' && !Array.isArray(serverRaw)) ? serverRaw : {};
  const incoming = (incomingRaw && typeof incomingRaw === 'object' && !Array.isArray(incomingRaw)) ? incomingRaw : {};
  Object.keys(server).forEach(function (k) { out[k] = server[k]; });
  Object.keys(incoming).forEach(function (k) { if (!out[k]) out[k] = incoming[k]; });
  return out;
}
function mergeLearningAliases(serverRaw, incomingRaw, knownMembers) {
  const server = (serverRaw && typeof serverRaw === 'object' && !Array.isArray(serverRaw)) ? serverRaw : {};
  const incoming = (incomingRaw && typeof incomingRaw === 'object' && !Array.isArray(incomingRaw)) ? incomingRaw : {};
  const rawServerAliases = (server && server.nickAliases && typeof server.nickAliases === 'object' && !Array.isArray(server.nickAliases)) ? server.nickAliases : {};
  const rawIncomingAliases = (incoming && incoming.nickAliases && typeof incoming.nickAliases === 'object' && !Array.isArray(incoming.nickAliases)) ? incoming.nickAliases : {};
  // Nomes reais de membros do clã: um membro nunca pode virar apelido de outro.
  const known = {};
  const mem = (knownMembers && typeof knownMembers === 'object' && !Array.isArray(knownMembers)) ? knownMembers : {};
  Object.keys(mem).forEach(function (k) {
    const row = mem[k];
    if (!row || row._deleted) return;
    const a = normNick(canonicalDisplayNick(k));
    if (a) known[a] = true;
    if (row.nick) { const b = normNick(canonicalDisplayNick(row.nick)); if (b) known[b] = true; }
  });
  function sanitizeAliases(raw) {
    const out = {};
    Object.keys(raw || {}).forEach(function (k) {
      const val = String(raw[k] == null ? '' : raw[k]).trim();
      if (!k || !val) return;
      const kk = normNick(canonicalDisplayNick(k));
      const vv = normNick(canonicalDisplayNick(val));
      if (!kk || !vv) return;
      // Dois membros reais diferentes: nunca é apelido (evita trocar um pelo outro).
      if (kk !== vv && known[kk] && known[vv]) return;
      // Apelido apontando para outro apelido: ignora (evita correntes/loops).
      if (kk !== vv && (Object.prototype.hasOwnProperty.call(raw, val) || Object.prototype.hasOwnProperty.call(raw, vv))) return;
      out[k] = val;
    });
    return out;
  }
  const serverAliases = sanitizeAliases(rawServerAliases);
  const incomingAliases = sanitizeAliases(rawIncomingAliases);
  // Adicionar aliases de identidade canonicalizadora (sem afetar login/reserva em renames)
  // deeppfntc → DéeppFNTC e HiggsFANATIC → HiggSFANATIC
  const defaultAliases = {
    'deeppfntc': 'DéeppFNTC',
    'HiggsFANATIC': 'HiggSFANATIC'
  };
  const enhancedIncoming = Object.assign({}, incomingAliases, defaultAliases);
  const merged = Object.assign({}, serverAliases);
  Object.keys(enhancedIncoming).forEach(function (k) { merged[k] = enhancedIncoming[k]; });
  return { nickAliases: merged };
}

/* ---------- Migração idempotente de adminData.members ----------
   Executa uma vez só (marcada por __migrations.adminDataMigrated).
   Regra: points/wins/losses/deaths = apenas awards (só temporada atual);
          kills/assists = base (hardcoded a partir da exportação 21/12/2026) + awards (acumulativo);
          fg, role, status, bonusSpins, patente, photo, _deleted, _crestMember preservados.
   Após o primeiro run, o marcador impede reexecução.
   Observação: como o servidor não tem acesso direto a window.FANATIC_DATA,
   as bases conhecidas estão hardcoded abaixo (23 membros da exportação de 21/12). */
function hasAdminDataMigration(data) {
  return !!(data && data.__migrations && data.__migrations.adminDataMigrated);
}
function runAdminDataMigration(data) {
  if (hasAdminDataMigration(data)) return data; // já executado
  const members = (data && data.adminData && data.adminData.members) ? Object.assign({}, data.adminData.members) : {};
  // Bases known a partir da exportação "Contas e estatísticas" de 21/12/2026 (UTC)
  // Apenas membros que aparecem no adminData.members são considerados aqui.
  const baseMap = {
    cryForlovFNTC: { kills: 1363, deaths: 1146, assists: 164 },
    DéeppFNTC: { kills: 399, deaths: 404, assists: 189 },
    FNTCmatador: { kills: 109, deaths: 149, assists: 41 },
    geerente: { kills: 0, deaths: 0, assists: 0 },
    GeerenteFANATIC: { kills: 87, deaths: 86, assists: 7 },
    GrazieleFNTC: { kills: 204, deaths: 218, assists: 56 },
    GrowllarFNTC: { kills: 2152, deaths: 1422, assists: 782 },
    IProViniFNTC: { kills: 271, deaths: 309, assists: 72 },
    itzFNTC: { kills: 82, deaths: 75, assists: 17 },
    KevinFANATIC: { kills: 95, deaths: 102, assists: 68 },
    Maelkar98FANATIC: { kills: 61, deaths: 45, assists: 4 },
    MaiaFNTC: { kills: 1753, deaths: 1401, assists: 444 },
    mkrzFNTC: { kills: 0, deaths: 0, assists: 0 },
    NeghajuFNTC: { kills: 2596, deaths: 2173, assists: 1060 },
    OrDepFANATIC: { kills: 248, deaths: 298, assists: 105 },
    PaatrãoFANATIC: { kills: 44, deaths: 31, assists: 6 },
    RockLeeFANATIC: { kills: 294, deaths: 448, assists: 120 },
    RTZ180hz: { kills: 6, deaths: 5, assists: 0 },
    teste: { kills: 0, deaths: 0, assists: 0 },
    TONYPKSxFNTC: { kills: 500, deaths: 355, assists: 207 },
    TwitchLingrubs: { kills: 29, deaths: 18, assists: 1 },
    ViniciusFANATIC: { kills: 279, deaths: 302, assists: 94 },
    VznFNTC: { kills: 234, deaths: 214, assists: 93 }
  };
  // Aplicar migração em cada membro
  Object.keys(members).forEach(function (nick) {
    var base = baseMap[nick];
    var ov = members[nick];
    if (!ov) return;
    // Ajustar kills/assists: garantir que sejam >= base known
    // A regra acumulativa: kills/assists = base + awards
    // Se current kills/assists já tiverem a base, mantemos.
    // Se estiverem abaixo da base known (provavelmente zerados erroneamente), corrigimos.
    if (base) {
      if (ov.kills !== undefined && base.kills !== undefined && ov.kills < base.kills) {
        ov.kills = base.kills;
      }
      if (ov.assists !== undefined && base.assists !== undefined && ov.assists < base.assists) {
        ov.assists = base.assists;
      }
      // Garantir que kills e assists não fiquem negativos
      if (ov.kills !== undefined && ov.kills < 0) ov.kills = 0;
      if (ov.assists !== undefined && ov.assists < 0) ov.assists = 0;
    }
    // Preservar fg, role, status, bonusSpins, patente, photo, _deleted, _crestMember
    // points/wins/losses/deaths já são considerados "apenas temporada/awards" pelo modelo
    // O importante aqui é garantir kills/assists tenham a base inserida.
    members[nick] = ov;
  });
  data.__migrations = data.__migrations || {};
  data.__migrations.adminDataMigrated = Date.now();
  return data;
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
      catch (e) { error = 'Falha ao conectar ao banco'; }
      return send(res, 200, { ok: true, connected: connected, error: error, envNames: names });
    }
    await ensureTable();
    await runLegacyRename();
    await runPaarkMerge();
    if (req.method === 'GET') {
      // Cron diário da Vercel (04:30 de Brasília / 07:30 UTC): sincroniza os
      // dados oficiais do clã e dos membros. A Vercel envia o header x-vercel-cron.
      const isVercelCron = !!(req.headers && (req.headers['x-vercel-cron'] || /vercel-cron/i.test(String(req.headers['user-agent'] || ''))));
      if (isVercelCron) {
        let cronOut = { ok: true, skipped: true };
        try { cronOut = await performPbSync(sql, { daily: true }); }
        catch (eCron) { cronOut = { ok: false, skipped: true }; }
        return send(res, 200, { ok: true, cron: true, skipped: !!cronOut.skipped, pbSync: cronOut.pbSync || null, updatedAt: cronOut.updatedAt || null });
      }
      if (/[?&]printImage=/.test(req.url || '')) {
        await ensurePrintImagesTable();
        const m = /[?&]printImage=([^&]*)/.exec(req.url || '');
        let id = m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
        if (!id) return fail(res, 404, 'Imagem do print nao informada');
        const rows = (await sql`select image from print_images where id = ${id} limit 1`) || [];
        if (!rows[0] || !rows[0].image) return fail(res, 404, 'Print nao encontrado');
        return send(res, 200, { ok: true, id: id, image: rows[0].image });
      }
      if (/[?&]meta=1/.test(req.url || '')) {
        const meta = (await sql`select updated_at from site_state where id = 1 limit 1`)[0];
        return send(res, 200, { ok: true, updatedAt: meta ? meta.updated_at : null, build: APP_BUILD });
      }
      if (/[?&]reactions=1/.test(req.url || '')) {
        const rr = (await sql`select data->'reactions' as reactions, updated_at from site_state where id = 1 limit 1`)[0];
        return send(res, 200, { ok: true, updatedAt: rr ? rr.updated_at : null, reactions: cleanReactions(rr && rr.reactions) });
      }
      // Estatísticas do arquivo de treino da IA FANATIC (somente Master).
      if (/[?&]aiDataset=1/.test(req.url || '')) {
        const accAI = await auth.currentAccount(sql, req);
        if (!canManage(accAI)) return fail(res, 403, 'Somente o Master pode ver o arquivo de treino da IA');
        if (/[?&]sync=1/.test(req.url || '')) {
          const rowS = (await sql`select data from site_state where id = 1 limit 1`)[0];
          const dataS = rowS && rowS.data && typeof rowS.data === 'object' ? rowS.data : {};
          await aiApprove.syncTrainingFromSite(sql, dataS, { maxImages: 300 });
        }
        return send(res, 200, await aiApprove.trainingStats(sql));
      }
      if (/[?&]backups=1/.test(req.url || '')) {
        const accB = await auth.currentAccount(sql, req);
        if (!canManage(accB)) return fail(res, 403, 'Somente o Master pode ver os backups');
        await backupLib.ensureBackupTable();
        const rowsB = await sql`select id, label, created_at, length(data::text) as bytes from site_backups order by id desc limit 60`;
        return send(res, 200, {
          ok: true,
          backups: rowsB.map(function (r) {
            return { id: r.id, label: r.label, at: r.created_at, bytes: Number(r.bytes) || 0 };
          })
        });
      }
      // Backup automático oportunista (no máximo a cada 12h) ao carregar o site.
      try { await backupLib.maybeAutoBackup(); } catch (eBackup) { /* não bloqueia */ }
      // Limpeza automática das fotos de prints antigos (mantém pontos/FG/histórico).
      try { await maintenanceLib.maybeCleanupPrintImages(); } catch (eMaint) { /* não bloqueia */ }
      const row = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
      // Migração: thumbs existentes vao para a tabela print_images.
      try { await migratePrintThumbRow(row); } catch (e) { /* segue */ }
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
      try { await stripPrintThumbFields(data); } catch (e) { /* segue */ }
      return send(res, 200, { ok: true, data: data, updatedAt: row ? row.updated_at : null, build: APP_BUILD });
    }

    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para alterar');

    if (req.method === 'POST') {
      const postBody = await readBody(req);
      const action = String((postBody && postBody.action) || '');

      // Membro altera o próprio nick/ID (mesmas regras e vínculos do rename ADM).
      if (action === 'rename-self') {
        const newNick = cleanNewNick(postBody && postBody.newNick);
        if (!newNick) return fail(res, 400, 'Nick inválido: use de 2 a 32 caracteres, sem ";" ou caracteres de controle');
        if (newNick === acc.nick) return fail(res, 400, 'O novo nick é igual ao atual');
        const selfRenameRes = await renameMemberRecord(acc.nick, newNick, 'membro');
        if (!selfRenameRes.ok) return fail(res, selfRenameRes.status || 400, selfRenameRes.error || 'Não foi possível alterar o nick');
        return send(res, 200, selfRenameRes);
      }

      // Membro altera a própria senha (confere a senha atual antes de gravar).
      if (action === 'change-password') {
        const oldPassword = String((postBody && postBody.oldPassword) || '');
        const newPassword = String((postBody && postBody.newPassword) || '');
        if (!oldPassword || !newPassword) return fail(res, 400, 'Informe a senha atual e a nova senha');
        if (newPassword.length < 6) return fail(res, 400, 'A nova senha precisa ter pelo menos 6 caracteres');
        if (newPassword === oldPassword) return fail(res, 400, 'A nova senha precisa ser diferente da atual');
        const accRow = (await sql`select pass_salt, pass_hash from accounts where id = ${acc.account_id} limit 1`)[0];
        if (!accRow || !auth.verifyPassword(oldPassword, accRow.pass_salt, accRow.pass_hash)) {
          return fail(res, 400, 'Senha atual incorreta');
        }
        const hashed = auth.hashPassword(newPassword);
        await sql`update accounts set pass_salt = ${hashed.salt}, pass_hash = ${hashed.hash} where id = ${acc.account_id}`;
        // Encerra todas as sessões da conta: o membro entra novamente com a nova senha.
        await sql`delete from sessions where account_id = ${acc.account_id}`;
        res.setHeader('Set-Cookie', auth.clearCookie());
        return send(res, 200, { ok: true, relogin: true, message: 'Senha alterada com sucesso' });
      }

      // Sincronização automática com o site oficial do Point Blank BR:
      // atualiza dados do clã e patente/XP dos membros em pequenos lotes.
      // Qualquer membro logado pode acionar; o servidor limita a frequência.
      if (action === 'pb-sync') {
        return send(res, 200, await performPbSync(sql, { daily: false }));
      }

      // Sincroniza o arquivo de treino da IA FANATIC com o estado atual (Master).
      if (action === 'ai-training-sync') {
        if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode sincronizar o treino da IA');
        const rowT = (await sql`select data from site_state where id = 1 limit 1`)[0];
        const dataT = rowT && rowT.data && typeof rowT.data === 'object' ? rowT.data : {};
        const syncRes = await aiApprove.syncTrainingFromSite(sql, dataT, { maxImages: 300 });
        const statsT = await aiApprove.trainingStats(sql);
        return send(res, 200, Object.assign({}, statsT, { sync: syncRes }));
      }

      // Rodada de aprendizado da IA FANATIC com vários prints escolhidos pelo ADM.
      if (action === 'ai-learn-batch') {
        if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode treinar a IA FANATIC');
        const idsL = Array.isArray(postBody && postBody.ids) ? postBody.ids : [];
        if (!idsL.length) return fail(res, 400, 'Selecione pelo menos um print para a IA aprender');
        const rowL = (await sql`select data from site_state where id = 1 limit 1`)[0];
        const dataL = rowL && rowL.data && typeof rowL.data === 'object' ? rowL.data : {};
        const runL = await aiApprove.learnFromPrints(sql, dataL, idsL, acc.nick);
        if (!runL || !runL.ok) return fail(res, 500, (runL && runL.error) || 'Falha na rodada de aprendizado');
        const statsL = await aiApprove.trainingStats(sql);
        const rowAfter = (await sql`select updated_at from site_state where id = 1 limit 1`)[0];
        return send(res, 200, Object.assign({}, statsL, {
          run: runL,
          learnedAliases: runL.learnedAliases || {},
          updatedAt: rowAfter ? rowAfter.updated_at : null
        }));
      }

      // Remove apelidos aprendidos específicos (Master) — usado para limpar
      // associações erradas (ex.: nome do time adversário virar apelido).
      if (action === 'ai-alias-clean') {
        if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode limpar apelidos');
        const keysIn = Array.isArray(postBody && postBody.keys) ? postBody.keys : [];
        const keysDel = keysIn.map(function (k) { return String(k || '').trim().slice(0, 80); }).filter(Boolean).slice(0, 100);
        if (!keysDel.length) return fail(res, 400, 'Informe os apelidos');
        const rowAl = (await sql`select data from site_state where id = 1 limit 1`)[0];
        const siteAl = rowAl && rowAl.data && typeof rowAl.data === 'object' ? JSON.parse(JSON.stringify(rowAl.data)) : {};
        siteAl.learning = (siteAl.learning && typeof siteAl.learning === 'object' && !Array.isArray(siteAl.learning)) ? siteAl.learning : {};
        const aliasesAl = (siteAl.learning.nickAliases && typeof siteAl.learning.nickAliases === 'object' && !Array.isArray(siteAl.learning.nickAliases)) ? siteAl.learning.nickAliases : {};
        const removed = [];
        keysDel.forEach(function (k) {
          if (Object.prototype.hasOwnProperty.call(aliasesAl, k)) { delete aliasesAl[k]; removed.push(k); }
        });
        siteAl.learning.nickAliases = aliasesAl;
        const savedAl = (await sql`
          update site_state set data = ${JSON.stringify(siteAl)}::jsonb, updated_at = now() where id = 1
          returning updated_at`)[0];
        return send(res, 200, { ok: true, removed: removed, updatedAt: savedAl ? savedAl.updated_at : null });
      }

      // Backups do estado compartilhado: somente Master.
      if (action === 'backup-snapshot' || action === 'backup-restore') {
        if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode gerenciar backups');
        if (action === 'backup-snapshot') {
          const savedSnap = await backupLib.createSnapshot('manual ' + backupLib.autoLabel().replace('auto ', '') + ' por ' + acc.nick);
          return send(res, 200, { ok: true, backupId: savedSnap.id, createdAt: savedSnap.created_at });
        }
        const idB = parseInt(postBody && postBody.id, 10) || 0;
        if (!idB) return fail(res, 400, 'Informe o backup');
        await backupLib.ensureBackupTable();
        const bRow = (await sql`select id, data, created_at from site_backups where id = ${idB} limit 1`)[0];
        if (!bRow) return fail(res, 404, 'Backup não encontrado');
        await sql`
          insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(bRow.data)}::jsonb, now())
          on conflict (id) do update set data = excluded.data, updated_at = now()`;
        return send(res, 200, { ok: true, restoredFrom: bRow.id, backupAt: bRow.created_at, restoredBy: acc.nick });
      }

      // Excluir um envio de print (somente Master). Remove do estado no servidor
      // e a foto da tabela print_images; libera também a assinatura anti-duplicata.
      if (action === 'delete-print') {
        if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode excluir um envio');
        const delId = String((postBody && postBody.id) || '').trim().slice(0, 80);
        if (!delId) return fail(res, 400, 'Informe o print');
        const rowDel = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
        const siteDel = rowDel && rowDel.data && typeof rowDel.data === 'object' ? JSON.parse(JSON.stringify(rowDel.data)) : {};
        const listDel = Array.isArray(siteDel.matchPrints) ? siteDel.matchPrints : [];
        const idxDel = listDel.findIndex(function (p) { return p && String(p.id) === delId; });
        let removedPrint = null;
        if (idxDel !== -1) { removedPrint = listDel[idxDel]; listDel.splice(idxDel, 1); }
        siteDel.matchPrints = listDel;
        // Guarda o ID como excluído: snapshots antigos de outros aparelhos não
        // conseguem recriar o print depois (só quando o print existia mesmo).
        if (removedPrint) {
          const prevDelIds = cleanOrderIdList(siteDel.printsDeleted);
          if (prevDelIds.indexOf(delId) === -1) prevDelIds.unshift(delId);
          siteDel.printsDeleted = prevDelIds.slice(0, 300);
        }
        try {
          await ensurePrintImagesTable();
          await sql`delete from print_images where id = ${delId}`;
        } catch (eImgDel) { /* segue */ }
        if (removedPrint && removedPrint.serverSig && /^[a-f0-9]{64}$/.test(String(removedPrint.serverSig))) {
          try {
            await sql`create table if not exists print_signatures (sig text primary key, player_id uuid not null, created_at timestamptz not null default now())`;
            await sql`delete from print_signatures where sig = ${String(removedPrint.serverSig)}`;
          } catch (eSigDel) { /* segue */ }
        }
        const savedDel = (await sql`
          update site_state set data = ${JSON.stringify(siteDel)}::jsonb, updated_at = now() where id = 1
          returning updated_at`)[0];
        return send(res, 200, { ok: true, removed: idxDel !== -1, updatedAt: savedDel ? savedDel.updated_at : null });
      }

      // Corrigir partida já APROVADA (Master ou Auxiliar): reabre a conferência
      // de um print aprovado manualmente ou pelo próprio site, recalcula a
      // colocação/resultado e move os pontos de quem saiu para quem entrou.
      if (action === 'correct-print') {
        const rowC = (await sql`select data from site_state where id = 1 limit 1`)[0];
        const siteC = rowC && rowC.data && typeof rowC.data === 'object' ? JSON.parse(JSON.stringify(rowC.data)) : {};
        if (!canManage(acc) && !isAuxStaff(acc, siteC)) {
          return fail(res, 403, 'Somente Master e Auxiliares corrigem partidas aprovadas');
        }
        const cid = String((postBody && postBody.id) || '').trim().slice(0, 80);
        if (!cid) return fail(res, 400, 'Informe a partida');
        const listC = Array.isArray(siteC.matchPrints) ? siteC.matchPrints : [];
        const idxC = listC.findIndex(function (p) { return p && String(p.id) === cid; });
        if (idxC === -1) return fail(res, 404, 'Partida não encontrada');
        const oldC = listC[idxC];
        if (!oldC || oldC.status !== 'approved') return fail(res, 400, 'Só é possível corrigir partidas já aprovadas');
        const inAnalysis = (postBody && postBody.analysis) || {};
        const inFields = inAnalysis.fields || {};
        const resultC = String(inFields.result || '');
        if (resultC !== 'win' && resultC !== 'loss') return fail(res, 400, 'Informe Vitória ou Derrota');
        const intField = function (v, lo, hi) {
          const n = Number(v);
          if (v === null || v === undefined || v === '' || !isFinite(n)) return null;
          return Math.max(lo, Math.min(hi, Math.round(n)));
        };
        const cleanPlayers = (Array.isArray(inAnalysis.players) ? inAnalysis.players : []).slice(0, 16).map(function (pl) {
          const o = pl && typeof pl === 'object' ? pl : {};
          const out = {
            readNick: o.readNick ? String(o.readNick).slice(0, 60) : null,
            matchedNick: o.matchedNick ? String(o.matchedNick).slice(0, 60) : null,
            isFanatic: !!(o.matchedNick),
            crestNew: !!o.crestNew,
            kills: intField(o.kills, 0, 999),
            deaths: intField(o.deaths, 0, 999),
            assists: intField(o.assists, 0, 999),
            order: Math.max(1, Math.min(16, parseInt(o.order, 10) || 1))
          };
          if (o.patente) out.patente = String(o.patente).slice(0, 60);
          return out;
        });
        const cleanFields = {
          map: inFields.map ? String(inFields.map).slice(0, 40) : null,
          result: resultC,
          scoreFanatic: intField(inFields.scoreFanatic, 0, 999),
          scoreEnemy: intField(inFields.scoreEnemy, 0, 999),
          side: inFields.side === 'left' || inFields.side === 'right' ? inFields.side : null,
          teamSize: Math.max(1, Math.min(8, parseInt(inFields.teamSize, 10) || 1))
        };
        const inAwards = Array.isArray(postBody.awards) ? postBody.awards.slice(0, 8) : [];
        const cleanAwards = inAwards.map(function (a) {
          const o = a && typeof a === 'object' ? a : {};
          const num = function (v, hi) { const n = Number(v); return isFinite(n) ? Math.round(Math.max(0, Math.min(hi, n)) * 100) / 100 : 0; };
          const out = {
            nick: String(o.nick || '').trim().slice(0, 60),
            pos: Math.max(1, Math.min(8, parseInt(o.pos, 10) || 1)),
            pts: Math.max(0, Math.min(50, Math.round(Number(o.pts) || 0))),
            ptsBase: Math.max(0, Math.min(50, Math.round(Number(o.ptsBase) || 0))),
            doubled: !!o.doubled,
            fg: Math.max(0, Math.min(5, num(o.fg, 5))),
            tagged: o.tagged !== false,
            crestNew: !!o.crestNew,
            kills: Math.max(0, Math.min(999, Math.round(Number(o.kills) || 0))),
            deaths: Math.max(0, Math.min(999, Math.round(Number(o.deaths) || 0))),
            assists: Math.max(0, Math.min(999, Math.round(Number(o.assists) || 0))),
            spinBonus: !!o.spinBonus
          };
          return out;
        });
        const fgSum = Math.round(cleanAwards.reduce(function (s, a) { return s + (Number(a.fg) || 0); }, 0) * 100) / 100;
        const newAnalysis = Object.assign({}, oldC.analysis || {}, {
          fields: Object.assign({}, (oldC.analysis && oldC.analysis.fields) || {}, cleanFields),
          players: cleanPlayers
        });
        // A correção não cria partida nova: não precisa (nem deve) ser barrada
        // pela checagem de duplicidade da própria imagem, só pelas regras de
        // jogadores/limites de pontos e FG.
        const candidate = Object.assign({}, oldC, {
          analysis: Object.assign({}, newAnalysis, { signature: '' }),
          imageSig: '',
          awards: cleanAwards,
          fgAmount: fgSum
        });
        const others = listC.filter(function (p) { return p && String(p.id) !== cid; });
        if (!cleanAwards.length || !cleanAwards.every(function (a) { return a.nick; }) || !validAutoPrint(candidate, others)) {
          return fail(res, 400, 'Correção inválida: confira resultado, jogadores da leitura e limites de pontos/FG');
        }
        const nowMs = Date.now();
        const byRole = canManage(acc) ? 'Master' : 'Auxiliar';
        const updatedC = Object.assign({}, oldC, {
          analysis: newAnalysis,
          awards: cleanAwards,
          awarded: true,
          fgAmount: fgSum,
          fgClaimed: false,
          fgCredited: false,
          fgClaimedAt: null,
          approvedAt: oldC.approvedAt || oldC.at || nowMs,
          correctedAt: nowMs,
          correctedBy: acc.nick,
          review: { by: byRole, at: nowMs },
          status: 'approved',
          statusNote: 'Corrigida pelo ' + (byRole === 'Master' ? 'ADM' : 'Auxiliar')
        });
        // Créditos de FG: libera os de quem saiu (para poder receber de novo se
        // voltar em outra correção). Saldo nunca é debitado abaixo de zero.
        const clearList = Array.isArray(postBody.creditedClear) ? postBody.creditedClear : [];
        if (updatedC.credited && typeof updatedC.credited === 'object') {
          const clearKeys = {};
          clearList.forEach(function (k) { clearKeys[normNick(canonicalDisplayNick(k))] = true; });
          Object.keys(updatedC.credited).forEach(function (k) {
            if (clearKeys[normNick(canonicalDisplayNick(k))]) delete updatedC.credited[k];
          });
        }
        listC[idxC] = updatedC;
        siteC.matchPrints = listC;
        siteC.adminData = (siteC.adminData && typeof siteC.adminData === 'object' && !Array.isArray(siteC.adminData)) ? siteC.adminData : {};
        siteC.adminData.members = (siteC.adminData.members && typeof siteC.adminData.members === 'object' && !Array.isArray(siteC.adminData.members)) ? siteC.adminData.members : {};
        const membersC = siteC.adminData.members;
        const rowsIn = (postBody && postBody.memberRows && typeof postBody.memberRows === 'object' && !Array.isArray(postBody.memberRows)) ? postBody.memberRows : {};
        const updatedMembers = {};
        Object.keys(rowsIn).forEach(function (k) {
          const safeKey = String(k || '').trim().slice(0, 60);
          if (!safeKey) return;
          const rowIn = rowsIn[k];
          if (!rowIn || typeof rowIn !== 'object' || Array.isArray(rowIn)) return;
          // Usa a chave já existente do membro (mesmo com alias/grafia antiga).
          let targetKey = safeKey;
          if (!membersC[targetKey]) {
            const sk = normNick(canonicalDisplayNick(safeKey));
            const hitKey = Object.keys(membersC).filter(function (mk) {
              return normNick(canonicalDisplayNick(mk)) === sk;
            })[0];
            if (hitKey) targetKey = hitKey;
          }
          const merged = applyMemberStatPatch(membersC[targetKey], rowIn);
          membersC[targetKey] = merged;
          updatedMembers[targetKey] = merged;
        });
        const savedC = (await sql`
          update site_state set data = ${JSON.stringify(siteC)}::jsonb, updated_at = now() where id = 1
          returning updated_at`)[0];
        try { await aiApprove.saveTrainingLabelForPrint(sql, updatedC); } catch (eTrainLbl) { /* segue */ }
        return send(res, 200, { ok: true, print: updatedC, members: updatedMembers, updatedAt: savedC ? savedC.updated_at : null });
      }

      // Excluir CONTA de membro (somente Master): apaga login/senha/sessões/estado
      // no banco e remove o membro do site (ranking). Histórico de partidas e
      // prêmios já concedidos permanecem. Vale para contas normais e para membros
      // criados automaticamente pelo brasão/IA (mesmo sem login).
      if (action === 'delete-account') {
        if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode excluir contas');
        const targetNick = String((postBody && postBody.nick) || '').trim().slice(0, 60);
        if (!targetNick) return fail(res, 400, 'Informe o membro');
        const targetKey = normNick(targetNick);
        const masterKey = normNick(process.env.MASTER_NICK || 'neghajufntc');
        if (targetKey === normNick(acc.nick) || targetKey === masterKey || targetKey === 'neghajufntc') {
          return fail(res, 400, 'Não é possível excluir a conta Master');
        }
        let lookupKey = targetKey;
        let playerRow = (await sql`select id, nick from players where nick_key = ${lookupKey} limit 1`)[0] || null;
        if (!playerRow) {
          try {
            const aliasKey = await auth.resolveNickKey(sql, lookupKey);
            if (aliasKey && aliasKey !== lookupKey) {
              lookupKey = aliasKey;
              playerRow = (await sql`select id, nick from players where nick_key = ${lookupKey} limit 1`)[0] || null;
            }
          } catch (eAlias) { /* segue */ }
        }
        if (playerRow) {
          const pNickKey = normNick(playerRow.nick);
          if (pNickKey === normNick(acc.nick) || pNickKey === masterKey || pNickKey === 'neghajufntc') {
            return fail(res, 400, 'Não é possível excluir a conta Master');
          }
        }
        let deletedLogin = false;
        if (playerRow) {
          const pid = playerRow.id;
          try {
            const accRows = await sql`select id from accounts where player_id = ${pid}`;
            for (let i = 0; i < accRows.length; i++) {
              await sql`delete from sessions where account_id = ${accRows[i].id}`;
            }
            if (accRows.length) {
              await sql`delete from accounts where player_id = ${pid}`;
              deletedLogin = true;
            }
            try { await sql`delete from player_state where player_id = ${pid}`; } catch (ePs) { /* tabela pode nao existir */ }
            try { await sql`delete from print_signatures where player_id = ${pid}`; } catch (eSig) { /* idem */ }
            try { await sql`delete from fg_ledger where player_id = ${pid}`; } catch (eLed) { /* idem */ }
            await sql`delete from players where id = ${pid}`;
          } catch (eDel) {
            return fail(res, 500, 'Falha ao excluir a conta: ' + (eDel.message || 'erro no banco'));
          }
        }
        const rowA = (await sql`select data from site_state where id = 1 limit 1`)[0];
        const siteA = rowA && rowA.data && typeof rowA.data === 'object' ? JSON.parse(JSON.stringify(rowA.data)) : {};
        siteA.adminData = (siteA.adminData && typeof siteA.adminData === 'object' && !Array.isArray(siteA.adminData)) ? siteA.adminData : {};
        siteA.adminData.members = (siteA.adminData.members && typeof siteA.adminData.members === 'object' && !Array.isArray(siteA.adminData.members)) ? siteA.adminData.members : {};
        const variants = {};
        variants[targetKey] = true;
        if (lookupKey) variants[lookupKey] = true;
        const displayNick = (playerRow && playerRow.nick) || targetNick;
        variants[normNick(displayNick)] = true;
        const membersA = siteA.adminData.members;
        Object.keys(membersA).forEach(function (k) {
          const row = membersA[k];
          const kk = normNick(k);
          if (variants[kk] || (row && row.nick && variants[normNick(row.nick)])) delete membersA[k];
        });
        // Tombstone: membro fica oculto (inclusive os da base) e snapshots antigos
        // de outros aparelhos não o trazem de volta.
        membersA[displayNick] = { nick: displayNick, role: 'Membro', _deleted: true };
        const deletedAccounts = (siteA.deletedAccounts && typeof siteA.deletedAccounts === 'object' && !Array.isArray(siteA.deletedAccounts)) ? siteA.deletedAccounts : {};
        Object.keys(variants).forEach(function (k) {
          deletedAccounts[k] = { nick: displayNick, at: Date.now(), by: acc.nick };
        });
        siteA.deletedAccounts = deletedAccounts;
        if (Array.isArray(siteA.newPlayers)) {
          siteA.newPlayers = siteA.newPlayers.filter(function (p) { return !(p && p.nick && variants[normNick(p.nick)]); });
        }
        const savedA = (await sql`
          insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(siteA)}::jsonb, now())
          on conflict (id) do update set data = excluded.data, updated_at = now()
          returning updated_at`)[0];
        return send(res, 200, { ok: true, nick: displayNick, deletedLogin: deletedLogin, updatedAt: savedA ? savedA.updated_at : null });
      }

      // Membro escolhe a patente PB que aparece junto do nome dele no ranking.
      if (action === 'set-pb-rank') {
        const rankRaw = String((postBody && postBody.rank) || '').trim().toLowerCase();
        const allowedRanks = ['', 'coronel-4', 'coronel-5', 'general-de-brigada', 'general-de-divisao', 'general-de-exercito', 'marechal', 'heroi-de-guerra', 'lendario'];
        if (allowedRanks.indexOf(rankRaw) === -1) return fail(res, 400, 'Patente PB inválida');
        const rowR = (await sql`select data from site_state where id = 1 limit 1`)[0];
        const siteR = rowR && rowR.data && typeof rowR.data === 'object' ? JSON.parse(JSON.stringify(rowR.data)) : {};
        siteR.adminData = (siteR.adminData && typeof siteR.adminData === 'object' && !Array.isArray(siteR.adminData)) ? siteR.adminData : {};
        siteR.adminData.members = (siteR.adminData.members && typeof siteR.adminData.members === 'object' && !Array.isArray(siteR.adminData.members)) ? siteR.adminData.members : {};
        const membersR = siteR.adminData.members;
        const meNorm = normNick(canonicalDisplayNick(acc.nick));
        let rowKeyR = Object.keys(membersR).filter(function (k) { return normNick(canonicalDisplayNick(k)) === meNorm; })[0];
        if (!rowKeyR) rowKeyR = canonicalDisplayNick(acc.nick);
        const prevR = (membersR[rowKeyR] && typeof membersR[rowKeyR] === 'object' && !Array.isArray(membersR[rowKeyR])) ? membersR[rowKeyR] : { nick: canonicalDisplayNick(acc.nick) };
        if (rankRaw) prevR.pbRank = rankRaw; else delete prevR.pbRank;
        prevR.pbRankAt = Date.now();
        membersR[rowKeyR] = prevR;
        const savedR = (await sql`
          insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(siteR)}::jsonb, now())
          on conflict (id) do update set data = excluded.data, updated_at = now()
          returning updated_at`)[0];
        return send(res, 200, { ok: true, rank: rankRaw, updatedAt: savedR ? savedR.updated_at : null });
      }

      // Ações administrativas: somente Master.
      if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode alterar nick/ID');
      if (action !== 'rename-player') return fail(res, 400, 'Ação inválida');
      const renameRes = await renameMemberRecord(postBody && postBody.nick, postBody && postBody.newNick);
      if (!renameRes.ok) return fail(res, renameRes.status || 400, renameRes.error || 'Não foi possível alterar o nick');
      return send(res, 200, renameRes);
    }

    const body = await readBody(req);
    let data = body && body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(res, 400, 'Dados inválidos');

    // Thumbs dos prints (se houver) vao para print_images; o estado
    // compartilhado nao carrega mais as imagens.
    try { await stripPrintThumbFields(data); } catch (err) { return fail(res, 500, 'Falha ao salvar imagens dos prints'); }
    // Executar migração idempotente de adminData.members (só uma vez)
    const rowNow = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
    const currentNow = (rowNow && rowNow.data) || {};
    data = runAdminDataMigration(data);
    // Preservar __migrations do currentNow se já existirem (Master snapshots podem ter o marcador)
    if (currentNow && currentNow.__migrations && !data.__migrations) {
      data.__migrations = currentNow.__migrations;
    }

    let autoBase = null;
    if (!canManage(acc)) {
      // Membros comuns so alteram o andamento dos jogos (bingo proprio,
      // marcacoes, consultas) e o aprendizado; drawResults, status do bingo
      // e configuração vêm sempre do servidor mais recente.
      const row = rowNow;
      const current = currentNow;
      const next = Object.assign({}, current);
      if (data.bingo !== undefined) next.bingo = mergeBingo(current.bingo, data.bingo, false, acc.nick);
      if (data.learning !== undefined) next.learning = mergeLearningAliases(current.learning, data.learning, (current.adminData && current.adminData.members) || {});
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
      next.promoSold = mergePromoSold(current.promoSold, data.promoSold);
      const me = normNick(acc.nick);
      const serverPrints = Array.isArray(current.matchPrints) ? current.matchPrints : [];
      const incomingPrints = Array.isArray(data.matchPrints) ? data.matchPrints : [];
      const newApproved = incomingPrints.filter(function (p) {
        return p && p.status === 'approved' && normNick(p.owner) === me &&
          !serverPrints.some(function (q) { return q && q.id === p.id && q.status === 'approved'; });
      });
      let autoIds = [];
      const validApproved = [];
      if (newApproved.length) {
        const sameVersion = !!(row && body.baseVersion && new Date(body.baseVersion).getTime() === new Date(row.updated_at).getTime());
        if (!sameVersion) return fail(res, 409, 'Dados desatualizados: atualize a página');
        const valid = newApproved.filter(function (p) { return validAutoPrint(p, serverPrints); });
        valid.forEach(function (p) { validApproved.push(p); });
        autoIds = valid.map(function (p) { return p.id; });
        if (valid.length) {
          // Servidor aplica os prêmios das partidas validadas em cima do estado
          // atual do banco (não confia no snapshot do navegador para os pontos).
          const adm = Object.assign({}, current.adminData || {});
          const members = Object.assign({}, adm.members || {});
          const baseMembers = (current.adminData && current.adminData.members) || {};
          applyPrintAwardsServer(members, valid, baseMembers);
          adm.members = members;
          next.adminData = adm;
          autoBase = row;
        }
      }
      // Cada jogador pode marcar só o próprio crédito nas partidas em que jogou.
      const myNormKey = normNick(canonicalDisplayNick(acc.nick));
      const baseList = serverPrints.map(function (q) {
        const credits = incomingPrints.some(function (p) {
          if (!p || p.id !== (q && q.id) || !p.credited || typeof p.credited !== 'object') return false;
          return Object.keys(p.credited).some(function (k) {
            return p.credited[k] && normNick(canonicalDisplayNick(k)) === myNormKey;
          });
        });
        const inMatch = Array.isArray(q && q.awards) && q.awards.some(function (a) { return a && normNick(canonicalDisplayNick(a.nick)) === myNormKey; });
        if (credits && inMatch && q.status === 'approved' && normNick(q.owner) !== me) {
          const mergedCred = creditFor(q.credited, { [acc.nick]: true }, acc.nick);
          const display = canonicalDisplayNick(acc.nick);
          if (display) mergedCred[display] = true;
          return Object.assign({}, q, { credited: mergedCred });
        }
        return q;
      });
      next.matchPrints = mergeMemberPrints(baseList, incomingPrints, acc.nick, autoIds);
      // Mantém o mapa de crédito calculado pelo servidor (dono + demais premiados)
      // nas partidas auto-aprovadas neste envio.
      if (autoIds.length && validApproved.length) {
        const validById = {};
        validApproved.forEach(function (p) { if (p && p.id) validById[String(p.id)] = p; });
        next.matchPrints = (next.matchPrints || []).map(function (q) {
          const vp = q && validById[String(q.id)];
          if (!vp) return q;
          return Object.assign({}, q, { credited: Object.assign({}, vp.credited || {}), fgClaimed: false, fgCredited: false, fgClaimedAt: null });
        });
      }
      // Auxiliar confere prints pendentes (conferência/reanálise de terceiros):
      // a decisão só vale validada aqui e com a base na mesma versão.
      if (isAuxStaff(acc, currentNow)) {
        const incomingById = {};
        incomingPrints.forEach(function (p) { if (p && p.id && !incomingById[p.id]) incomingById[p.id] = p; });
        const decidedApproved = [];
        const decisions = {};
        let hasDecision = false;
        (Array.isArray(next.matchPrints) ? next.matchPrints : []).forEach(function (q) {
          if (!q || q.status !== 'pending') return;
          const dec = auxPrintDecision(q, incomingById[q.id], serverPrints.concat(decidedApproved));
          if (dec) {
            decisions[q.id] = dec;
            hasDecision = true;
            if (dec.status === 'approved') decidedApproved.push(dec);
          }
        });
        if (hasDecision) {
          const sameVersion = !!(rowNow && body.baseVersion && new Date(body.baseVersion).getTime() === new Date(rowNow.updated_at).getTime());
          if (!sameVersion) return fail(res, 409, 'Dados desatualizados: atualize a página');
          next.matchPrints = next.matchPrints.map(function (q) { return (q && decisions[q.id]) || q; });
          if (decidedApproved.length) {
            const adm = Object.assign({}, currentNow.adminData || {});
            const members = Object.assign({}, adm.members || {});
            const baseMembers = (currentNow.adminData && currentNow.adminData.members) || {};
            applyPrintAwardsServer(members, decidedApproved, baseMembers);
            adm.members = members;
            next.adminData = adm;
          }
          autoBase = rowNow;
        }
      }
      // Reações do histórico: membro só grava as próprias curtidas; preserva as dos outros.
      next.reactions = mergeReactions(current.reactions, data.reactions, me);
      // Mascote equipado: membro só altera o próprio nick; preserva os dos outros.
      next.mascots = mergeMascots(current.mascots, data.mascots, acc.nick);
      data = next;
    } else {
      // Master: preserva logs/pedidos criados por membros em snapshots antigos.
      data = Object.assign({}, data);
      // Partidas: um snapshot antigo nunca apaga nem rebaixa partidas já
      // decididas/corrigidas no servidor (só a ação delete-print exclui).
      const masterDeletedPrints = cleanOrderIdList(
        (Array.isArray(currentNow.printsDeleted) ? currentNow.printsDeleted : []).concat(
          Array.isArray(data.printsDeleted) ? data.printsDeleted : []
        )
      );
      data.printsDeleted = masterDeletedPrints;
      data.matchPrints = mergePrintsForMaster(data.matchPrints, currentNow.matchPrints, masterDeletedPrints);
      if (data.bingo !== undefined) data.bingo = mergeBingo(currentNow.bingo, data.bingo, true, acc.nick);
      if (data.drawResults !== undefined) data.drawResults = mergeDrawResults(currentNow.drawResults, data.drawResults);
      if (data.learning !== undefined) data.learning = mergeLearningAliases(currentNow.learning, data.learning, (currentNow.adminData && currentNow.adminData.members) || {});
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
      data.promoSold = mergePromoSold(currentNow.promoSold, data.promoSold);
      // Sincronização oficial do PB é autoritativa no servidor: um snapshot
      // antigo do painel não pode apagar o progresso já sincronizado.
      if (currentNow.pbSync && typeof currentNow.pbSync === 'object') data.pbSync = currentNow.pbSync;
      // Partidas aprovadas neste snapshot: pontos/estatísticas aplicados no
      // servidor sobre o estado atual, garantindo distribuição 100% correta.
      reconcileMasterApproved(data, currentNow);
      // Estatísticas derivadas (base + partidas aprovadas) e créditos de FG
      // blindados contra snapshots atrasados.
      reconcileStatsGuard(data, currentNow);
      reconcileFgGuard(data, currentNow);
      reconcilePbRanks(data, currentNow);
    }

    // Impede que um snapshot antigo do Master recrie o registro "PAARK".
    if (applyPaarkMergeToSite(data)) {
      data.__migrations = Object.assign({}, data.__migrations || {}, {
        [PAARK_MERGE.marker]: (currentNow && currentNow.__migrations && currentNow.__migrations[PAARK_MERGE.marker]) || Date.now()
      });
    }

    // Prints excluídos pelo Master nunca voltam por snapshots antigos/outros aparelhos.
    const deletedPrintIds = cleanOrderIdList(
      (Array.isArray(currentNow.printsDeleted) ? currentNow.printsDeleted : []).concat(
        Array.isArray(data.printsDeleted) ? data.printsDeleted : []
      )
    );
    data.printsDeleted = deletedPrintIds;
    if (Array.isArray(data.matchPrints) && deletedPrintIds.length) {
      const delPrintSet = {};
      deletedPrintIds.forEach(function (id) { delPrintSet[String(id)] = true; });
      data.matchPrints = data.matchPrints.filter(function (p) { return p && !delPrintSet[String(p.id || '')]; });
    }

    // Contas excluídas pelo Master não voltam por snapshots antigos de outros aparelhos.
    const curDeletedAcc = (currentNow.deletedAccounts && typeof currentNow.deletedAccounts === 'object' && !Array.isArray(currentNow.deletedAccounts)) ? currentNow.deletedAccounts : {};
    const inDeletedAcc = (data.deletedAccounts && typeof data.deletedAccounts === 'object' && !Array.isArray(data.deletedAccounts)) ? data.deletedAccounts : {};
    const mergedDeletedAcc = Object.assign({}, curDeletedAcc, inDeletedAcc);
    data.deletedAccounts = mergedDeletedAcc;
    const delAccKeys = Object.keys(mergedDeletedAcc);
    if (delAccKeys.length) {
      data.adminData = (data.adminData && typeof data.adminData === 'object' && !Array.isArray(data.adminData)) ? data.adminData : {};
      const memAcc = (data.adminData.members && typeof data.adminData.members === 'object' && !Array.isArray(data.adminData.members)) ? data.adminData.members : (data.adminData.members = {});
      const findSameKey = function (dkNorm, row) {
        return function (k) {
          if (normNick(k) === dkNorm) return true;
          const r = memAcc[k];
          const rn = r && r.nick ? normNick(r.nick) : '';
          return !!(rn && rn === dkNorm);
        };
      };
      delAccKeys.forEach(function (dk) {
        const dkNorm = normNick(dk);
        Object.keys(memAcc).forEach(function (k) {
          if (!findSameKey(dkNorm)(k)) return;
          const row = memAcc[k];
          if (!row || row._deleted !== true) {
            memAcc[k] = { nick: (row && row.nick) || k, role: (row && row.role) || 'Membro', _deleted: true };
          }
        });
        const hasHidden = Object.keys(memAcc).some(function (k) {
          if (!findSameKey(dkNorm)(k)) return false;
          return !!(memAcc[k] && memAcc[k]._deleted === true);
        });
        if (!hasHidden) {
          const nm = (mergedDeletedAcc[dk] && mergedDeletedAcc[dk].nick) || dk;
          memAcc[nm] = { nick: nm, role: 'Membro', _deleted: true };
        }
      });
    }

    const size = JSON.stringify(data).length;
    if (size > 4000000) return fail(res, 413, 'Dados grandes demais');

    // Atualiza o rótulo do arquivo de treino da IA FANATIC para os prints que
    // mudaram de status/foram corrigidos nesta gravação (aprovada/recusada/corrigida).
    async function syncChangedTrainingLabels() {
      try {
        const prevList = Array.isArray(currentNow.matchPrints) ? currentNow.matchPrints : [];
        const prevById = {};
        prevList.forEach(function (p) { if (p && p.id) prevById[String(p.id)] = p; });
        const listNow = Array.isArray(data.matchPrints) ? data.matchPrints : [];
        let done = 0;
        for (let i = 0; i < listNow.length && done < 8; i++) {
          const p = listNow[i];
          if (!p || !p.id) continue;
          const old = prevById[String(p.id)];
          if (!old) continue; // print novo: amostra já gravada em /api/print/analyze
          const changed = old.status !== p.status ||
            (Number(old.correctedAt) || 0) !== (Number(p.correctedAt) || 0) ||
            String(old.rejectNote || '') !== String(p.rejectNote || '') ||
            ((old.awards || []).length !== (p.awards || []).length);
          if (!changed) continue;
          done++;
          await aiApprove.saveTrainingLabelForPrint(sql, p);
        }
      } catch (eLabels) { /* não bloqueia o salvamento */ }
    }

    if (autoBase) {
      const upd = (await sql`
        update site_state set data = ${JSON.stringify(data)}::jsonb, updated_at = now()
        where id = 1 and updated_at = ${autoBase.updated_at} returning updated_at`)[0];
      if (!upd) return fail(res, 409, 'Dados desatualizados: atualize a página');
      await syncChangedTrainingLabels();
      return send(res, 200, { ok: true, bytes: size, updatedAt: upd.updated_at, reactions: data.reactions || {} });
    }

    const saved = (await sql`
      insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(data)}::jsonb, now())
      on conflict (id) do update set data = excluded.data, updated_at = now()
      returning updated_at`)[0];
    await syncChangedTrainingLabels();
    return send(res, 200, { ok: true, bytes: size, updatedAt: saved ? saved.updated_at : null, reactions: data.reactions || {} });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
