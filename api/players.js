'use strict';
const { sql } = require('../server/lib/db');
const { send, fail, allowMethods } = require('../server/lib/http');

/* Perfis públicos: nick oficial + foto de perfil salva na conta.
   Não expõe senha, saldo, e-mail ou qualquer dado privado. */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET'])) return;
  try {
    const rows = await sql`
      select p.nick,
             coalesce(ps.data -> 'profile' ->> 'photo', '') as photo,
             ps.updated_at as last_seen
      from players p
      join accounts a on a.player_id = p.id
      left join player_state ps on ps.player_id = p.id
      order by p.nick asc
      limit 500`;
    return send(res, 200, {
      ok: true,
      players: rows.map(function (r) {
        var ts = r.last_seen ? new Date(r.last_seen).getTime() : 0;
        return { nick: r.nick, photo: r.photo || null, lastSeen: isFinite(ts) ? ts : 0 };
      })
    });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
