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
function mergeMemberPrints(serverList, incoming, nick) {
  const me = String(nick || '').normalize('NFKC').trim().toLowerCase();
  const ownerOf = function (p) { return String((p && p.owner) || '').normalize('NFKC').trim().toLowerCase(); };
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
        spinsOwed: cur.spinsOwed != null ? cur.spinsOwed : 0
      }));
      return;
    }
    const safe = Object.assign({}, p, { owner: nick });
    if (ALLOWED.indexOf(safe.status) === -1) safe.status = 'pending';
    if (safe.status === 'rejected' && !safe.rejectNote) safe.rejectNote = 'Recusada';
    delete safe.awards; delete safe.review; delete safe.spinsOwed;
    safe.fgAmount = 0; safe.fgClaimed = false; safe.fgCredited = false;
    out.push(safe);
  });
  Object.keys(mine).forEach(function (id) { if (!done[id]) out.push(mine[id]); });
  out.sort(function (a, b) { return (Number(b.at) || 0) - (Number(a.at) || 0); });
  return out.slice(0, 60);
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

    if (!canManage(acc)) {
      // Membros comuns só podem alterar o andamento dos jogos, não a configuração.
      const row = (await sql`select data from site_state where id = 1 limit 1`)[0];
      const current = (row && row.data) || {};
      const MEMBER_WRITABLE = ['bingo', 'drawResults', 'learning'];
      const next = Object.assign({}, current);
      MEMBER_WRITABLE.forEach(function (k) { if (data[k] !== undefined) next[k] = data[k]; });
      if (Array.isArray(data.matchPrints)) next.matchPrints = mergeMemberPrints(current.matchPrints, data.matchPrints, acc.nick);
      data = next;
    }

    const size = JSON.stringify(data).length;
    if (size > 4000000) return fail(res, 413, 'Dados grandes demais');

    const saved = (await sql`
      insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(data)}::jsonb, now())
      on conflict (id) do update set data = excluded.data, updated_at = now()
      returning updated_at`)[0];
    return send(res, 200, { ok: true, bytes: size, updatedAt: saved ? saved.updated_at : null });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
