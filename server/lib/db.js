'use strict';
/* Cliente do banco (Neon/Vercel Postgres). Configure DATABASE_URL no Vercel. */
const { neon } = require('@neondatabase/serverless');

function db() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL não configurada no ambiente');
  return neon(url);
}

module.exports = { db };
