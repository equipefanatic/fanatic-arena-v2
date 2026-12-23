'use strict';
const { sql } = require('../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../server/lib/http');
const auth = require('../server/lib/auth');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET', 'PUT'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para acessar seus dados');

    if (req.method === 'GET') {
      if (/[?&]meta=1/.test(req.url || '')) {
        const meta = (await sql`select updated_at from player_state where player_id = ${acc.player_id} limit 1`)[0];
        return send(res, 200, { ok: true, updatedAt: meta ? meta.updated_at : null });
      }
      const row = (await sql`select data, updated_at from player_state where player_id = ${acc.player_id} limit 1`)[0];
      return send(res, 200, { ok: true, data: row ? row.data : {}, updatedAt: row ? row.updated_at : null });
    }

    const body = await readBody(req);
    if (body && body.heartbeat === true) {
      await sql`
        insert into player_state (player_id, data, updated_at)
        values (${acc.player_id}, '{}'::jsonb, now())
        on conflict (player_id) do update set updated_at = now()`;
      const beat = (await sql`select updated_at from player_state where player_id = ${acc.player_id} limit 1`)[0];
      return send(res, 200, { ok: true, heartbeat: true, updatedAt: beat ? beat.updated_at : null });
    }
    const data = body && body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(res, 400, 'Dados inválidos');
    const size = JSON.stringify(data).length;
    if (size > 2000000) return fail(res, 413, 'Dados grandes demais');

    await sql`
      insert into player_state (player_id, data, updated_at)
      values (${acc.player_id}, ${JSON.stringify(data)}::jsonb, now())
      on conflict (player_id) do update set data = excluded.data, updated_at = now()`;
    const saved = (await sql`select updated_at from player_state where player_id = ${acc.player_id} limit 1`)[0];
    return send(res, 200, { ok: true, bytes: size, updatedAt: saved ? saved.updated_at : null });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
