'use strict';
const { db } = require('../../server/lib/db');
const { send, fail, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET'])) return;
  try {
    const sql = db();
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Sem sessão');
    return send(res, 200, { ok: true, player: { id: acc.player_id, nick: acc.nick }, role: acc.role });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
