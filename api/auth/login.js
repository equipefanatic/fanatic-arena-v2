'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');
const rate = require('../../server/lib/ratelimit');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const body = await readBody(req);
    const nick = String(body.nick || '').trim();
    const password = String(body.password || '');
    if (!nick || !password) return fail(res, 400, 'Informe ID e senha');

    const ip = rate.clientIp(req);
    const keyIp = 'login-ip:' + ip;
    const keyNick = 'login:' + ip + ':' + auth.nickKey(nick);
    const lockIp = await rate.check(sql, keyIp);
    const lockNick = await rate.check(sql, keyNick);
    if (lockIp.locked || lockNick.locked) {
      const sec = Math.max(lockIp.locked ? lockIp.retrySec : 0, lockNick.locked ? lockNick.retrySec : 0);
      return fail(res, 429, 'Muitas tentativas de login. Tente novamente em ' + Math.max(1, Math.ceil(sec / 60)) + ' min.');
    }

    let key = auth.nickKey(nick);
    let rows = await sql`
      select a.id, a.role, a.pass_salt, a.pass_hash, p.id as player_id, p.nick
      from players p join accounts a on a.player_id = p.id
      where p.nick_key = ${key} limit 1`;
    if (!rows[0]) {
      const aliasKey = await auth.resolveNickKey(sql, key);
      if (aliasKey && aliasKey !== key) {
        key = aliasKey;
        rows = await sql`
          select a.id, a.role, a.pass_salt, a.pass_hash, p.id as player_id, p.nick
          from players p join accounts a on a.player_id = p.id
          where p.nick_key = ${key} limit 1`;
      }
    }
    const acc = rows[0];
    if (!acc) {
      await rate.fail(sql, keyNick, 8, 15);
      await rate.fail(sql, keyIp, 30, 15);
      return fail(res, 404, 'Este ID ainda não tem conta. Crie uma conta.');
    }
    if (!auth.verifyPassword(password, acc.pass_salt, acc.pass_hash)) {
      await rate.fail(sql, keyNick, 8, 15);
      await rate.fail(sql, keyIp, 30, 15);
      return fail(res, 401, 'Senha incorreta');
    }
    await rate.reset(sql, keyNick);
    await sql`update accounts set last_login = now() where id = ${acc.id}`;
    await auth.startSession(sql, res, acc.id);
    return send(res, 200, { ok: true, player: { id: acc.player_id, nick: acc.nick }, role: acc.role });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
