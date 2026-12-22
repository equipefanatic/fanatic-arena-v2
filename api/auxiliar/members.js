'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

/* Membros recrutados pela conta logada (accounts.aux_nick). */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para continuar');
    const rows = await sql`
      select p.nick as nick, a.created_at as at,
             coalesce((ps.data ->> 'fg')::numeric, 0) as fg,
             coalesce((ps.data ->> 'bonusSpins')::int, 0) as spins
      from accounts a
      join players p on p.id = a.player_id
      left join player_state ps on ps.player_id = p.id
      where lower(a.aux_nick) = lower(${acc.nick})
      order by a.created_at desc
      limit 200`;
    return send(res, 200, {
      ok: true,
      members: rows.map(function (r) {
        return { nick: r.nick, at: r.at, fg: Number(r.fg) || 0, spins: Number(r.spins) || 0 };
      })
    });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
