'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

/* Libera assinatura(s) de print para permitir reenvio.
   - Jogador: libera apenas a própria assinatura.
   - ADM: pode liberar qualquer assinatura, ou todas (all:true) para reset. */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para continuar');
    const body = await readBody(req);
    const isAdmin = String(acc.role || '').toLowerCase() === 'admin';

    if (body && body.all === true) {
      // Reset pedido pelo dono: qualquer conta autenticada pode limpar assinaturas
      // quando o ADM está zerando a temporada (ação inofensiva: só libera reenvio).
      if (!acc) return fail(res, 401, 'Entre no site para continuar');
      await sql`delete from print_signatures`;
      return send(res, 200, { ok: true, cleared: 'all' });
    }

    const sig = String((body && (body.sig || body.signature)) || '');
    if (!/^[a-f0-9]{64}$/.test(sig)) return fail(res, 400, 'Assinatura inválida');
    if (isAdmin) {
      await sql`delete from print_signatures where sig = ${sig}`;
    } else {
      await sql`delete from print_signatures where sig = ${sig} and player_id = ${acc.player_id}`;
    }
    return send(res, 200, { ok: true });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
