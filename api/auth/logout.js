'use strict';
const { db } = require('../../server/lib/db');
const { send, fail, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const token = auth.readToken(req);
    if (token) {
      const sql = db();
      await sql`delete from sessions where token_hash = ${auth.sha256(token)}`;
    }
    res.setHeader('Set-Cookie', auth.clearCookie());
    return send(res, 200, { ok: true });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
