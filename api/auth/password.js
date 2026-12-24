'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

function canManage(acc) {
  if (!acc) return false;
  if (String(acc.role || '').toLowerCase() === 'master') return true;
  const master = String(process.env.MASTER_NICK || 'neghajufntc').normalize('NFKC').trim().toLowerCase();
  return String(acc.nick || '').normalize('NFKC').trim().toLowerCase() === master;
}

/* ADM redefine a senha de uma conta de membro. */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site');
    if (!canManage(acc)) return fail(res, 403, 'Somente o Master pode alterar senhas');
    const body = await readBody(req);
    const nick = String(body.nick || '').trim();
    const newPassword = String(body.newPassword || '');
    if (!nick) return fail(res, 400, 'Informe o ID');
    if (newPassword.length < 6) return fail(res, 400, 'A senha precisa ter pelo menos 6 caracteres');
    let targetKey = auth.nickKey(nick);
    let rows = await sql`
      select a.id from players p join accounts a on a.player_id = p.id
      where p.nick_key = ${targetKey} limit 1`;
    if (!rows[0]) {
      const aliasKey = await auth.resolveNickKey(sql, targetKey);
      if (aliasKey && aliasKey !== targetKey) {
        targetKey = aliasKey;
        rows = await sql`
          select a.id from players p join accounts a on a.player_id = p.id
          where p.nick_key = ${targetKey} limit 1`;
      }
    }
    const target = rows[0];
    if (!target) return fail(res, 404, 'Conta não encontrada');
    const hashed = auth.hashPassword(newPassword);
    await sql`update accounts set pass_salt = ${hashed.salt}, pass_hash = ${hashed.hash} where id = ${target.id}`;
    await sql`delete from sessions where account_id = ${target.id}`;
    return send(res, 200, { ok: true });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
