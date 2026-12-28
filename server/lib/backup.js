'use strict';
/* Backups do estado compartilhado (site_state) gravados no próprio banco.
   - maybeAutoBackup(): cria um snapshot se o último tiver mais de 12h (chamado
     pelas visitas ao site — funciona sem depender de cron).
   - createSnapshot(label): cria um snapshot manual.
   Mantém sempre os 30 backups mais recentes. */
const { sql } = require('./db');

const MAX_BACKUPS = 30;
const MIN_GAP_MS = 12 * 3600 * 1000;

let tableReady = false;
async function ensureBackupTable() {
  if (tableReady) return;
  await sql`create table if not exists site_backups (
    id bigserial primary key,
    label text not null default '',
    data jsonb not null,
    created_at timestamptz not null default now()
  )`;
  tableReady = true;
}

async function createSnapshot(label) {
  await ensureBackupTable();
  const row = (await sql`select data from site_state where id = 1 limit 1`)[0];
  const data = row && row.data && typeof row.data === 'object' ? row.data : {};
  const saved = (await sql`
    insert into site_backups (label, data) values (${String(label || '').slice(0, 120)}, ${JSON.stringify(data)}::jsonb)
    returning id, created_at`)[0];
  await sql`delete from site_backups where id not in (select id from site_backups order by id desc limit ${MAX_BACKUPS})`;
  return saved;
}

function autoLabel() {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  return 'auto ' + stamp;
}

async function maybeAutoBackup() {
  try {
    await ensureBackupTable();
    const last = (await sql`select id, created_at from site_backups order by id desc limit 1`)[0];
    if (last && (Date.now() - new Date(last.created_at).getTime()) < MIN_GAP_MS) {
      return { skipped: true, lastId: last.id, lastAt: last.created_at };
    }
    const saved = await createSnapshot(autoLabel());
    return { skipped: false, id: saved.id, createdAt: saved.created_at };
  } catch (e) {
    return { error: true };
  }
}

module.exports = { MAX_BACKUPS, MIN_GAP_MS, ensureBackupTable, createSnapshot, autoLabel, maybeAutoBackup };
