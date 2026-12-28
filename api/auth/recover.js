'use strict';
const crypto = require('crypto');
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');
const rate = require('../../server/lib/ratelimit');

/* Recuperação de senha com código mestre definido no servidor.
   Configure MASTER_RECOVERY_CODE nas variáveis de ambiente do Vercel. */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const root = process.env.MASTER_RECOVERY_CODE || '';
    if (!root) return fail(res, 503, 'Recuperação não configurada no servidor');
    const body = await readBody(req);
    const nick = String(body.nick || '').trim();
    const code = String(body.code || '');
    const newPassword = String(body.newPassword || '');
    if (!nick || !code) return fail(res, 400, 'Informe o ID e o código de recuperação');
    if (newPassword.length < 6) return fail(res, 400, 'A nova senha precisa ter pelo menos 6 caracteres');

    const rlKey = 'recover:' + rate.clientIp(req);
    const rl = await rate.check(sql, rlKey);
    if (rl.locked) return fail(res, 429, 'Muitas tentativas. Tente novamente em ' + Math.max(1, Math.ceil(rl.retrySec / 60)) + ' min.');

    const got = Buffer.from(code);
    const exp = Buffer.from(root);
    if (got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) {
      await rate.fail(sql, rlKey, 10, 30);
      return fail(res, 401, 'Código de recuperação inválido');
    }
    await rate.reset(sql, rlKey);

    let targetKey = auth.nickKey(nick);
    let rows = await sql`
      select a.id, p.nick from players p join accounts a on a.player_id = p.id
      where p.nick_key = ${targetKey} limit 1`;
    if (!rows[0]) {
      const aliasKey = await auth.resolveNickKey(sql, targetKey);
      if (aliasKey && aliasKey !== targetKey) {
        targetKey = aliasKey;
        rows = await sql`
          select a.id, p.nick from players p join accounts a on a.player_id = p.id
          where p.nick_key = ${targetKey} limit 1`;
      }
    }
    const acc = rows[0];
    if (!acc) return fail(res, 404, 'ID não encontrado');

    const hashed = auth.hashPassword(newPassword);
    await sql`update accounts set pass_salt = ${hashed.salt}, pass_hash = ${hashed.hash} where id = ${acc.id}`;
    await sql`delete from sessions where account_id = ${acc.id}`;
    return send(res, 200, { ok: true, player: { nick: acc.nick } });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
