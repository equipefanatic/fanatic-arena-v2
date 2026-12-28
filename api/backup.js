'use strict';
const { sql } = require('../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../server/lib/http');
const auth = require('../server/lib/auth');
const backup = require('../server/lib/backup');

function normKey(v) { return String(v == null ? '' : v).normalize('NFKC').trim().toLowerCase(); }
function isMaster(acc) {
  if (!acc) return false;
  if (normKey(acc.role) === 'master') return true;
  const master = normKey(process.env.MASTER_NICK || 'neghajufntc');
  return normKey(acc.nick) === master;
}

/* /api/backup
   GET  (sem args): cria um snapshot automático do site_state (pula se o último tem < 12h).
   GET  ?list=1    : Master lista os backups.
   POST { action:'snapshot' }        : Master força um snapshot.
   POST { action:'restore', id }     : Master restaura o site_state pelo backup. */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET', 'POST'])) return;
  try {
    await backup.ensureBackupTable();

    if (req.method === 'GET') {
      const url = String(req.url || '');
      if (/[?&]list=1/.test(url)) {
        const acc = await auth.currentAccount(sql, req);
        if (!isMaster(acc)) return fail(res, 403, 'Somente o Master pode ver os backups');
        const rows = await sql`select id, label, created_at, length(data::text) as bytes from site_backups order by id desc limit 60`;
        return send(res, 200, {
          ok: true,
          backups: rows.map(function (r) {
            return { id: r.id, label: r.label, at: r.created_at, bytes: Number(r.bytes) || 0 };
          })
        });
      }
      const out = await backup.maybeAutoBackup();
      if (out && out.error) return fail(res, 500, 'Não foi possível criar o backup agora');
      if (out && out.skipped) return send(res, 200, { ok: true, skipped: true, lastBackupId: out.lastId, lastBackupAt: out.lastAt });
      return send(res, 200, { ok: true, backupId: out.id, createdAt: out.createdAt });
    }

    const acc = await auth.currentAccount(sql, req);
    if (!isMaster(acc)) return fail(res, 403, 'Somente o Master pode gerenciar backups');
    const body = await readBody(req);
    const action = String((body && body.action) || '');

    if (action === 'snapshot') {
      const saved = await backup.createSnapshot('manual ' + backup.autoLabel().replace('auto ', '') + ' por ' + acc.nick);
      return send(res, 200, { ok: true, backupId: saved.id, createdAt: saved.created_at });
    }

    if (action === 'restore') {
      const id = parseInt(body && body.id, 10) || 0;
      if (!id) return fail(res, 400, 'Informe o backup');
      const b = (await sql`select id, data, created_at from site_backups where id = ${id} limit 1`)[0];
      if (!b) return fail(res, 404, 'Backup não encontrado');
      await sql`
        insert into site_state (id, data, updated_at) values (1, ${JSON.stringify(b.data)}::jsonb, now())
        on conflict (id) do update set data = excluded.data, updated_at = now()`;
      return send(res, 200, { ok: true, restoredFrom: b.id, backupAt: b.created_at, restoredBy: acc.nick });
    }

    return fail(res, 400, 'Ação inválida');
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
