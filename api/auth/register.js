'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const body = await readBody(req);
    const nick = String(body.nick || '').trim();
    const password = String(body.password || '');
    const aux = String(body.aux || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
    if (nick.length < 2 || nick.length > 32 || /[;\u0000-\u001f\u007f]/.test(nick)) {
      return fail(res, 400, 'ID inválido (use de 2 a 32 caracteres, sem ";" ou caracteres de controle)');
    }
    if (password.length < 6) return fail(res, 400, 'A senha precisa ter pelo menos 6 caracteres');

    const key = await auth.resolveNickKey(sql, auth.nickKey(nick));

    let player = (await sql`select id, nick from players where nick_key = ${key} limit 1`)[0] || null;
    if (player) {
      const has = await sql`select id from accounts where player_id = ${player.id} limit 1`;
      if (has[0]) return fail(res, 409, 'Este ID já tem conta. Use Entrar.');
    } else {
      try {
        player = (await sql`insert into players (nick, nick_key) values (${nick}, ${key}) returning id, nick`)[0];
      } catch (err) {
        return fail(res, 409, 'Este ID acabou de ser cadastrado. Tente entrar.');
      }
    }

    const hashed = auth.hashPassword(password);
    const acc = (await sql`
      insert into accounts (player_id, aux_nick, pass_salt, pass_hash)
      values (${player.id}, ${aux || null}, ${hashed.salt}, ${hashed.hash})
      returning id, role`)[0];
    await sql`insert into player_state (player_id) values (${player.id}) on conflict (player_id) do nothing`;
    await auth.startSession(sql, res, acc.id);
    return send(res, 201, { ok: true, player: { id: player.id, nick: player.nick }, role: acc.role });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
