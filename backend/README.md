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
  db.js           cliente do banco (pg / DATABASE_URL ou POSTGRES_URL)
  auth.js         scrypt + salt, sessões por cookie HttpOnly, chave de nick
  http.js         helpers de resposta/corpo
backend/schema.sql
```

## Como configurar

1. **Banco:** conecte o Supabase (ou Neon/Vercel Postgres) ao projeto no Vercel. A integração do Supabase injeta as variáveis `POSTGRES_URL`, `POSTGRES_PRISMA_URL` etc. automaticamente.
2. **Schema:** abra o **SQL Editor do Supabase** e rode o conteúdo de `backend/schema.sql` (cria jogadores, contas, sessões, estado e extrato).
3. **Publique** (push na `main`). O Vercel instala o `pg` e expõe as funções em `/api/...`.
4. **Ligue a API no front:** em `index.html`, mude
   ```html
   window.FANATIC_API_ENABLED = false;
   ```
   para `true` e publique de novo.

> Se o banco estiver em outro provedor, basta definir `DATABASE_URL` (string de conexão Postgres) nas variáveis de ambiente do Vercel.

## Segurança

- Senhas com **scrypt + salt** (nunca em texto puro).
- Sessão por **cookie HttpOnly/Secure/SameSite=Lax**; no banco fica só o hash do token.
- Sem autorização de admin vinda do navegador: cargos ficam no banco (`accounts.role`).
- **Recuperação de senha:** defina `MASTER_RECOVERY_CODE` nas variáveis do Vercel (um código longo e privado). O membro usa "Recuperar acesso" no login com o ID + esse código + a nova senha. Sem o código configurado, a recuperação responde 503.
- Faltam para produção: rate limit de login, verificação de e-mail/canal verificado, CSRF explícito e backups do banco.
