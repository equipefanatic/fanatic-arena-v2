'use strict';
/* Utilitários HTTP das funções serverless. */

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function fail(res, status, message) {
  send(res, status, { ok: false, error: message });
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    let raw = '';
    req.on('data', function (chunk) {
      raw += chunk;
      if (raw.length > 2e6) { reject(new Error('Corpo grande demais')); req.destroy(); }
    });
    req.on('end', function () {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (err) { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

function allowMethods(req, res, methods) {
  if (methods.indexOf(req.method) !== -1) return true;
  res.setHeader('Allow', methods.join(', '));
  fail(res, 405, 'Método não permitido');
  return false;
}

module.exports = { send, fail, readBody, allowMethods };
