'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const token = auth.readToken(req);
    if (token) {
      const tokenHash = auth.sha256(token);
      // Marca a presença como offline na hora ao sair da sessão (o card
      // Equipe FANATIC usa o último heartbeat para saber quem está online).
      try {
        const rows = await sql`
          select a.player_id from sessions s
          join accounts a on a.id = s.account_id
          where s.token_hash = ${tokenHash}
          limit 1`;
        const playerId = rows && rows[0] ? rows[0].player_id : null;
        if (playerId) {
          await sql`update player_state set updated_at = now() - interval '1 hour' where player_id = ${playerId}`;
        }
      } catch (ePresence) { /* não bloqueia o logout */ }
      await sql`delete from sessions where token_hash = ${tokenHash}`;
    }
    res.setHeader('Set-Cookie', auth.clearCookie());
    return send(res, 200, { ok: true });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
