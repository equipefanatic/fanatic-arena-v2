# Backend de contas e dados reais

API serverless do FANATIC Arena 2.0, feita para rodar no **Vercel** com um banco **Postgres** (Neon, Vercel Postgres ou qualquer Postgres).

## Estrutura

```
api/
  auth/
    register.js   POST /api/auth/register  { nick, password, aux }
    login.js      POST /api/auth/login     { nick, password }
    logout.js     POST /api/auth/logout
    me.js         GET  /api/auth/me
  state.js        GET/PUT /api/state        (dados da conta logada)
  players.js      GET  /api/players         (perfis públicos: nick + foto)
server/lib/
  db.js           cliente do banco (DATABASE_URL)
  auth.js         scrypt + salt, sessões por cookie HttpOnly, chave de nick
  http.js         helpers de resposta/corpo
backend/schema.sql
```

## Como configurar

1. Crie um banco Postgres (no Vercel: **Storage → Create Database → Postgres/Neon**).
2. Copie a string de conexão e configure no projeto:
   - No Vercel: **Settings → Environment Variables** → `DATABASE_URL` = a string do banco.
3. Rode o schema no banco (SQL Editor do Neon/Supabase ou `psql`):
   ```
   psql "$DATABASE_URL" -f backend/schema.sql
   ```
4. Publique (push na `main`). O Vercel instala `@neondatabase/serverless` e expõe as funções em `/api/...`.
5. Ligue a API no front: em `index.html`, mude
   ```html
   window.FANATIC_API_ENABLED = false;
   ```
   para `true` e publique de novo.

## Segurança

- Senhas com **scrypt + salt** (nunca em texto puro).
- Sessão por **cookie HttpOnly/Secure/SameSite=Lax**; no banco fica só o hash do token.
- Sem autorização de admin vinda do navegador: cargos ficam no banco (`accounts.role`).
- Faltam para produção: rate limit de login, verificação de e-mail/canal verificado, recuperação de senha, CSRF explícito e backups do banco.
