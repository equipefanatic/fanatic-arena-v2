'use strict';
/* Limite de tentativas (anti força-bruta) armazenado no Postgres.
   Chave = escopo + IP + (opcional) nick. Janela deslizante simples:
   ao atingir o máximo de falhas, a chave fica bloqueada por `windowMin`. */
let tableReady = false;

async function ensureTable(sql) {
  if (tableReady) return;
  try {
    await sql`create table if not exists auth_attempts (
      k text primary key,
      fails integer not null default 0,
      window_start timestamptz not null default now(),
      locked_until timestamptz
    )`;
    tableReady = true;
  } catch (e) { /* segue sem trava */ }
}

function clientIp(req) {
  const h = (req && req.headers) || {};
  const raw = String(h['x-forwarded-for'] || h['x-real-ip'] || '');
  const first = raw.split(',')[0].trim();
  return first || 'unknown';
}

async function check(sql, key) {
  try {
    await ensureTable(sql);
    const row = (await sql`select fails, locked_until from auth_attempts where k = ${key} limit 1`)[0];
    if (!row || !row.locked_until) return { locked: false, retrySec: 0, fails: row ? row.fails : 0 };
    const left = new Date(row.locked_until).getTime() - Date.now();
    if (left > 0) return { locked: true, retrySec: Math.ceil(left / 1000), fails: row.fails };
  } catch (e) { /* falha aberta: não bloqueia o login por erro de infra */ }
  return { locked: false, retrySec: 0, fails: 0 };
}

/* Registra uma falha. Depois de `max` falhas dentro da janela, tranca a chave. */
async function fail(sql, key, max, windowMin) {
  const win = Math.max(1, Math.round(Number(windowMin) || 15));
  const limit = Math.max(1, Math.round(Number(max) || 7));
  try {
    await ensureTable(sql);
    const row = (await sql`
      insert into auth_attempts (k, fails, window_start, locked_until)
      values (${key}, 1, now(), null)
      on conflict (k) do update set
        fails = case when auth_attempts.window_start < now() - (${win}::int * interval '1 minute')
                      or (auth_attempts.locked_until is not null and auth_attempts.locked_until <= now())
                     then 1 else auth_attempts.fails + 1 end,
        window_start = case when auth_attempts.window_start < now() - (${win}::int * interval '1 minute')
                             or (auth_attempts.locked_until is not null and auth_attempts.locked_until <= now())
                            then now() else auth_attempts.window_start end,
        locked_until = null
      returning fails`)[0];
    if (row && row.fails >= limit) {
      await sql`update auth_attempts set locked_until = now() + (${win}::int * interval '1 minute') where k = ${key}`;
    }
    return row ? row.fails : 0;
  } catch (e) { return 0; }
}

async function reset(sql, key) {
  try {
    await ensureTable(sql);
    await sql`delete from auth_attempts where k = ${key}`;
  } catch (e) { /* ignora */ }
}

module.exports = { clientIp, check, fail, reset };
