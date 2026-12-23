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
const MASCOT_IDS = ['dragon3d'];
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
  if (!allowMethods(req, res, ['GET', 'PUT'])) return;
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
