'use strict';
const { send, allowMethods } = require('../server/lib/http');

/* Diagnóstico seguro: nunca devolve valores de variáveis, só os nomes
   relacionados a banco e se a conexão com o Postgres funciona. */
module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['GET'])) return;
  const names = Object.keys(process.env)
    .filter(function (k) { return /POSTGRES|SUPABASE|DATABASE|^PG/i.test(k); })
    .sort();
  let connected = false;
  let error = null;
  try {
    const { sql } = require('../server/lib/db');
    const rows = await sql`select 1 as ok`;
    connected = !!(rows && rows[0]);
  } catch (err) {
    error = err.message;
  }
  return send(res, 200, { ok: true, connected: connected, error: error, envNames: names });
};
