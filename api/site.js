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
      const row = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
      return send(res, 200, { ok: true, data: row ? row.data : {}, updatedAt: row ? row.updated_at : null });
    }

    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para alterar');

    const body = await readBody(req);
    let data = body && body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(res, 400, 'Dados inválidos');

    let autoBase = null;
    if (!canManage(acc)) {
      // Membros comuns só podem alterar o andamento dos jogos, não a configuração.
      const row = (await sql`select data, updated_at from site_state where id = 1 limit 1`)[0];
      const current = (row && row.data) || {};
      const MEMBER_WRITABLE = ['bingo', 'drawResults', 'learning'];
      const next = Object.assign({}, current);
      MEMBER_WRITABLE.forEach(function (k) { if (data[k] !== undefined) next[k] = data[k]; });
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
      data = next;
    }

    const size = JSON.stringify(data).length;
    if (size > 4000000) return fail(res, 413, 'Dados grandes demais');

    if (autoBase) {
      const upd = (await sql`
        update site_state set data = ${JSON.stringify(data)}::jsonb, updated_at = now()
        where id = 1 and updated_at = ${autoBase.updated_at} returning updated_at`)[0];
      if (!upd) return fail(res, 409, 'Dados desatualizados: atualize a página');
      return send(res, 200, { ok: true, bytes: size, updatedAt: upd.updated_at });
    }

    const saved = (await sql`
      insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(data)}::jsonb, now())
      on conflict (id) do update set data = excluded.data, updated_at = now()
      returning updated_at`)[0];
    return send(res, 200, { ok: true, bytes: size, updatedAt: saved ? saved.updated_at : null });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
