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

    // Se este nick foi excluído antes pelo ADM, o novo cadastro o libera
    // (remove o tombstone e a marcação de membro excluído).
    try {
      const nKeys = {};
      nKeys[auth.nickKey(nick)] = true;
      nKeys[key] = true;
      if (player && player.nick) nKeys[auth.nickKey(player.nick)] = true;
      const rowS = (await sql`select data from site_state where id = 1 limit 1`)[0];
      if (rowS && rowS.data && typeof rowS.data === 'object') {
        const sd = JSON.parse(JSON.stringify(rowS.data));
        let changed = false;
        if (sd.deletedAccounts && typeof sd.deletedAccounts === 'object' && !Array.isArray(sd.deletedAccounts)) {
          Object.keys(sd.deletedAccounts).forEach(function (dk) {
            const entry = sd.deletedAccounts[dk];
            const dn = entry && entry.nick ? auth.nickKey(entry.nick) : '';
            if (nKeys[auth.nickKey(dk)] || (dn && nKeys[dn])) { delete sd.deletedAccounts[dk]; changed = true; }
          });
        }
        const mem = sd.adminData && sd.adminData.members;
        if (mem && typeof mem === 'object' && !Array.isArray(mem)) {
          Object.keys(mem).forEach(function (mk) {
            const row = mem[mk];
            const rn = row && row.nick ? auth.nickKey(row.nick) : '';
            if (nKeys[auth.nickKey(mk)] || (rn && nKeys[rn])) {
              if (row && row._deleted === true) { delete mem[mk]; changed = true; }
            }
          });
        }
        if (changed) {
          await sql`update site_state set data = ${JSON.stringify(sd)}::jsonb, updated_at = now() where id = 1`;
        }
      }
    } catch (eClear) { /* não bloqueia o cadastro */ }

    await auth.startSession(sql, res, acc.id);
    return send(res, 201, { ok: true, player: { id: player.id, nick: player.nick }, role: acc.role });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
