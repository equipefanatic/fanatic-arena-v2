'use strict';
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

const AUX_NICKS = ['DéeppFNTC', 'GrowllarFNTC', 'KevinFANATIC', 'OrDepFNTC', 'OrDepFANATIC', 'RockLeeFANATIC'];
function normKey(v) { return String(v == null ? '' : v).normalize('NFKC').trim().toLowerCase(); }

function isMaster(acc) {
  if (!acc) return false;
  if (normKey(acc.role) === 'master') return true;
  const master = normKey(process.env.MASTER_NICK || 'neghajufntc');
  return normKey(acc.nick) === master;
}

/* Auxiliar ou Master: pelo cargo da conta, pelos nicks da equipe ou pelo
   cargo gravado no cadastro de membros do estado compartilhado. */
function isAuxStaff(acc, site) {
  if (!acc) return false;
  if (isMaster(acc)) return true;
  if (normKey(acc.role) === 'auxiliar') return true;
  const key = normKey(acc.nick);
  if (!key) return false;
  if (AUX_NICKS.some(function (n) { return normKey(n) === key; })) return true;
  const members = site && site.adminData && site.adminData.members;
  if (members && typeof members === 'object' && !Array.isArray(members)) {
    const hit = Object.keys(members).filter(function (k) { return normKey(k) === key; })[0];
    if (hit && /^(auxiliar|master)$/i.test(String((members[hit] || {}).role || ''))) return true;
  }
  return false;
}

/* GET  /api/auxiliar/members  -> membros recrutados pela conta logada
   POST /api/auxiliar/members  { nick, fg, spins } -> distribui da carteira do auxiliar */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET', 'POST'])) return;
  try {
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para continuar');

    if (req.method === 'GET') {
      const rows = await sql`
        select p.nick as nick, a.created_at as at,
               coalesce((ps.data ->> 'fg')::numeric, 0) as fg,
               coalesce((ps.data ->> 'bonusSpins')::int, 0) as spins
        from accounts a
        join players p on p.id = a.player_id
        left join player_state ps on ps.player_id = p.id
        where lower(a.aux_nick) = lower(${acc.nick})
        order by a.created_at desc
        limit 200`;
      return send(res, 200, {
        ok: true,
        members: rows.map(function (r) {
          return { nick: r.nick, at: r.at, fg: Number(r.fg) || 0, spins: Number(r.spins) || 0 };
        })
      });
    }

    const body = await readBody(req);
    const nick = String(body.nick || '').trim();
    const fg = Math.max(0, Math.round(Number(body.fg) || 0));
    const spins = Math.max(0, Math.round(Number(body.spins) || 0));
    if (!nick) return fail(res, 400, 'Informe o membro');
    if (!fg && !spins) return fail(res, 400, 'Informe FG ou giros');
    if (nick.toLowerCase() === String(acc.nick).toLowerCase()) return fail(res, 400, 'Não pode enviar para a própria conta');

    const siteRow = (await sql`select data from site_state where id = 1 limit 1`)[0];
    const site = (siteRow && siteRow.data) || {};
    // Distribuir FG/giros é ação exclusiva de Auxiliares e do Master.
    if (!isAuxStaff(acc, site)) return fail(res, 403, 'Somente Auxiliares e o Master podem distribuir FG/giros');

    const targetRows = await sql`
      select a.id as account_id, a.player_id, a.aux_nick, p.nick
      from players p join accounts a on a.player_id = p.id
      where p.nick_key = ${auth.nickKey(nick)} limit 1`;
    const target = targetRows[0];
    if (!target) return fail(res, 404, 'Membro não encontrado');
    if (!isMaster(acc) && String(target.aux_nick || '').toLowerCase() !== String(acc.nick).toLowerCase()) {
      return fail(res, 403, 'Este membro não foi recrutado por você');
    }

    const wallets = site.auxWallets || {};
    const wallet = wallets[acc.nick] || { fg: 100, spins: 100, at: Date.now() };
    if (fg > (Number(wallet.fg) || 0) || spins > (Number(wallet.spins) || 0)) {
      return fail(res, 400, 'Saldo insuficiente na carteira do auxiliar');
    }
    // Limite por membro: cada auxiliar envia no máximo 10 FG e 10 giros para o mesmo membro.
    const MAX_FG = 10, MAX_SPINS = 10;
    const fromKey = normKey(acc.nick);
    const toKey = auth.nickKey(target.nick);
    const auxGiven = site.auxGiven && typeof site.auxGiven === 'object' ? site.auxGiven : {};
    const givenBy = auxGiven[fromKey] && typeof auxGiven[fromKey] === 'object' ? auxGiven[fromKey] : {};
    const given = givenBy[toKey] || { fg: 0, spins: 0 };
    const usedFg = Math.max(0, Math.round(Number(given.fg) || 0));
    const usedSpins = Math.max(0, Math.round(Number(given.spins) || 0));
    if (usedFg >= MAX_FG && usedSpins >= MAX_SPINS) {
      return fail(res, 400, 'Limite atingido: você já enviou ' + MAX_FG + ' FG e ' + MAX_SPINS + ' giros para este membro');
    }
    if (usedFg + fg > MAX_FG || usedSpins + spins > MAX_SPINS) {
      return fail(res, 400, 'Limite por membro: restam ' + Math.max(0, MAX_FG - usedFg) + ' FG e ' + Math.max(0, MAX_SPINS - usedSpins) + ' giro(s) para este membro (máx. ' + MAX_FG + ' FG e ' + MAX_SPINS + ' giros)');
    }
    wallet.fg = (Number(wallet.fg) || 0) - fg;
    wallet.spins = (Number(wallet.spins) || 0) - spins;
    wallets[acc.nick] = wallet;
    site.auxWallets = wallets;
    givenBy[toKey] = { fg: usedFg + fg, spins: usedSpins + spins };
    auxGiven[fromKey] = givenBy;
    site.auxGiven = auxGiven;
    await sql`update site_state set data = ${JSON.stringify(site)}::jsonb, updated_at = now() where id = 1`;

    const psRow = (await sql`select data from player_state where player_id = ${target.player_id} limit 1`)[0];
    const ps = (psRow && psRow.data) || {};
    ps.fg = Math.round((((Number(ps.fg) || 0) + fg) + Number.EPSILON) * 100) / 100;
    ps.bonusSpins = Math.max(0, Math.round(Number(ps.bonusSpins) || 0) + spins);
    await sql`
      insert into player_state (player_id, data, updated_at) values (${target.player_id}, ${JSON.stringify(ps)}::jsonb, now())
      on conflict (player_id) do update set data = excluded.data, updated_at = now()`;
    return send(res, 200, { ok: true, wallet: wallet, target: { nick: target.nick, fg: ps.fg, spins: ps.bonusSpins } });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
