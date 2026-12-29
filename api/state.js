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
    // Sanidade dos campos de saldo/giros (nunca aceita NaN, negativo ou absurdo).
    if (data.fg !== undefined) {
      const fgN = Number(data.fg);
      if (!isFinite(fgN) || fgN < 0 || fgN > 1000000) return fail(res, 400, 'Saldo de FG inválido');
      data.fg = Math.round(fgN * 100) / 100;
    }
    if (data.bonusSpins !== undefined) {
      const spN = Number(data.bonusSpins);
      if (!isFinite(spN) || spN < 0 || spN > 100000) return fail(res, 400, 'Giros inválidos');
      data.bonusSpins = Math.round(spN);
    }
    if (data.ledger !== undefined && !Array.isArray(data.ledger)) data.ledger = [];
    if (data.ownedItems !== undefined && !Array.isArray(data.ownedItems)) data.ownedItems = [];
    if (data.readNotifications !== undefined && !Array.isArray(data.readNotifications)) data.readNotifications = [];
    // Meta de Patente PB: mantém sempre a versão mais recente (updatedAt).
    // Um snapshot atrasado de outro aparelho não sobrescreve a meta nova.
    if (data.pbGoal !== undefined) {
      try {
        const prevRow = (await sql`select data->'pbGoal' as g from player_state where player_id = ${acc.player_id} limit 1`)[0];
        const prevG = prevRow && prevRow.g;
        if (prevG && typeof prevG === 'object' && !Array.isArray(prevG)) {
          const incG = data.pbGoal;
          const prevAt = Number(prevG.updatedAt) || 0;
          if (!incG || typeof incG !== 'object' || Array.isArray(incG)) {
            data.pbGoal = prevG;
          } else {
            const incAt = Number(incG.updatedAt) || 0;
            if (prevAt > incAt) data.pbGoal = prevG;
          }
        }
      } catch (ePb) { /* segue */ }
    }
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
