'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

function normKey(v) { return String(v == null ? '' : v).normalize('NFKC').trim().toLowerCase(); }

function isMaster(acc) {
  if (!acc) return false;
  if (normKey(acc.role) === 'master') return true;
  const master = normKey(process.env.MASTER_NICK || 'neghajufntc');
  return normKey(acc.nick) === master;
}

/* Libera assinatura(s) de print para permitir reenvio.
   - Jogador: libera apenas a própria assinatura.
   - Master: pode liberar qualquer assinatura e limpar todas (all:true). */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para continuar');
    const body = await readBody(req);

    try {
      await sql`create table if not exists print_signatures (
        sig text primary key,
        player_id uuid not null,
        created_at timestamptz not null default now()
      )`;
    } catch (eTable) { /* segue */ }

    if (body && body.all === true) {
      // Reset geral é ação exclusiva do Master.
      if (!isMaster(acc)) return fail(res, 403, 'Somente o Master pode limpar todas as assinaturas');
      await sql`delete from print_signatures`;
      return send(res, 200, { ok: true, cleared: 'all' });
    }

    const sig = String((body && (body.sig || body.signature)) || '');
    if (!/^[a-f0-9]{64}$/.test(sig)) return fail(res, 400, 'Assinatura inválida');
    if (isMaster(acc)) {
      await sql`delete from print_signatures where sig = ${sig}`;
    } else {
      await sql`delete from print_signatures where sig = ${sig} and player_id = ${acc.player_id}`;
    }
    return send(res, 200, { ok: true });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
