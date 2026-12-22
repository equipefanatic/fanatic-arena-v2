'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

/* Libera uma assinatura de print do próprio jogador (usado quando o ADM
   exclui um envio, permitindo reenviar a mesma foto). */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para continuar');
    const body = await readBody(req);
    const sig = String(body.sig || '');
    if (!/^[a-f0-9]{64}$/.test(sig)) return fail(res, 400, 'Assinatura inválida');
    await sql`delete from print_signatures where sig = ${sig} and player_id = ${acc.player_id}`;
    return send(res, 200, { ok: true });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
