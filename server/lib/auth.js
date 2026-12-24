'use strict';
/* Senhas com scrypt + salt, sessões por cookie HttpOnly e chave de nick
   normalizada (NFKC + trim + minúsculas), separada do nick exibido. */
const crypto = require('crypto');

const COOKIE = 'fanatic_session';
const SESSION_DAYS = 30;

function nickKey(nick) {
  return String(nick == null ? '' : nick).normalize('NFKC').trim().toLowerCase();
}

/* Resolve aliases de renomes feitos pelo ADM (nick antigo continua valendo
   para login/recuperacao e nao pode ser reutilizado por outra conta). */
async function resolveNickKey(sql, key) {
  let k = nickKey(key);
  if (!k) return k;
  try {
    for (let i = 0; i < 6; i++) {
      const row = (await sql`select data->'adminData'->'renames' as renames from site_state where id = 1 limit 1`)[0];
      const renames = row && row.renames && typeof row.renames === 'object' && !Array.isArray(row.renames) ? row.renames : null;
      if (!renames) break;
      let next = null;
      Object.keys(renames).forEach(function (from) {
        if (next == null && nickKey(from) === k && renames[from]) next = nickKey(renames[from]);
      });
      if (!next || next === k) break;
      k = next;
    }
  } catch (e) { /* site_state ainda sem renames */ }
  return k;
}

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), s, 64).toString('hex');
  return { salt: s, hash: hash };
}

function verifyPassword(password, salt, expected) {
  const got = Buffer.from(hashPassword(password, salt).hash, 'hex');
  const exp = Buffer.from(String(expected || ''), 'hex');
  return got.length === exp.length && crypto.timingSafeEqual(got, exp);
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function isSecure() {
  return process.env.NODE_ENV !== 'development';
}

function sessionCookie(token, maxAgeSec) {
  return COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeSec + (isSecure() ? '; Secure' : '');
}

function clearCookie() {
  return COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + (isSecure() ? '; Secure' : '');
}

function readToken(req) {
  const raw = String(req.headers.cookie || '');
  const m = raw.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]+)'));
  return m ? m[1] : null;
}

async function currentAccount(sql, req) {
  const token = readToken(req);
  if (!token) return null;
  const rows = await sql`
    select a.id as account_id, a.player_id, a.role, p.nick
    from sessions s
    join accounts a on a.id = s.account_id
    join players p on p.id = a.player_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()
    limit 1`;
  return rows[0] || null;
}

async function startSession(sql, res, accountId) {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
  await sql`insert into sessions (account_id, token_hash, expires_at) values (${accountId}, ${sha256(token)}, ${expires})`;
  res.setHeader('Set-Cookie', sessionCookie(token, SESSION_DAYS * 86400));
}

module.exports = {
  COOKIE, SESSION_DAYS, nickKey, hashPassword, verifyPassword, sha256,
  newToken, sessionCookie, clearCookie, readToken, currentAccount, startSession, resolveNickKey
};
