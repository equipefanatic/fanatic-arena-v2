'use strict';
/* Cliente do banco (Postgres: Supabase, Neon, Vercel Postgres...).
   A integração do Supabase no Vercel injeta POSTGRES_URL / DATABASE_URL.
   Expõe um `sql` no formato de template tag para o resto da API. */
const { Pool } = require('pg');

let pool = null;

function connectionString() {
  const direct = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING || process.env.SUPABASE_DB_URL;
  if (direct) return direct;
  // Integrações às vezes injetam as partes separadas.
  const host = process.env.POSTGRES_HOST;
  const user = process.env.POSTGRES_USER;
  const name = process.env.POSTGRES_DATABASE;
  if (host && user && name) {
    return 'postgres://' + encodeURIComponent(user) + ':' + encodeURIComponent(process.env.POSTGRES_PASSWORD || '') + '@' + host + ':5432/' + name;
  }
  return null;
}

function getPool() {
  const url = connectionString();
  if (!url) throw new Error('DATABASE_URL não configurada no ambiente');
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      max: 1,
      idleTimeoutMillis: 10000,
      ssl: /supabase|neon|render|amazonaws|sslmode=require/i.test(url) ? { rejectUnauthorized: false } : undefined
    });
  }
  return pool;
}

/* sql`select * from players where id = ${id}` -> array de linhas */
function sql(strings) {
  const values = Array.prototype.slice.call(arguments, 1);
  let text = '';
  strings.forEach(function (part, i) {
    text += part;
    if (i < values.length) text += '$' + (i + 1);
  });
  return getPool().query(text, values).then(function (result) { return result.rows; });
}

module.exports = { sql, getPool };
