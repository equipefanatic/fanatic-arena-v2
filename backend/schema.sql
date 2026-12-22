-- ==========================================================================
-- FANATIC Arena 2.0 - Schema do backend (Postgres / Neon / Vercel)
-- Execute este arquivo no banco antes de ligar a API no index.html.
-- ==========================================================================

create extension if not exists pgcrypto;

-- Jogador (identidade permanente). O nick exibido pode mudar; a chave
-- normalizada (NFKC + minúsculas) é usada só para busca.
create table if not exists players (
  id         uuid primary key default gen_random_uuid(),
  nick       text not null,
  nick_key   text not null unique,
  created_at timestamptz not null default now()
);

-- Conta de acesso vinculada a um jogador (1 conta por jogador).
create table if not exists accounts (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references players (id) on delete cascade,
  role        text not null default 'membro',   -- master | auxiliar | membro
  aux_nick    text,
  pass_salt   text not null,
  pass_hash   text not null,
  pass_iter   integer not null default 0,
  created_at  timestamptz not null default now(),
  last_login  timestamptz
);

create unique index if not exists accounts_player_uq on accounts (player_id);

-- Sessões (cookie HttpOnly guarda o token; aqui fica só o hash).
create table if not exists sessions (
  id         uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists sessions_token_idx on sessions (token_hash);
create index if not exists sessions_expires_idx on sessions (expires_at);

-- Estado da conta (saldo, giros, bônus, extrato, conquistas, itens, prints,
-- prêmios, perfil etc.). Guardado como JSON por jogador para sincronizar
-- entre dispositivos sem reescrever cada tela em dezenas de tabelas.
create table if not exists player_state (
  player_id  uuid primary key references players (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Histórico de movimentações de FG (auditoria; o extrato completo fica no
-- player_state, esta tabela serve para conferência do Master).
create table if not exists fg_ledger (
  id         bigserial primary key,
  player_id  uuid not null references players (id) on delete cascade,
  kind       text not null,
  label      text not null,
  amount     numeric(12,2) not null,
  created_at timestamptz not null default now()
);

create index if not exists fg_ledger_player_idx on fg_ledger (player_id, created_at desc);

-- Assinaturas de prints já enviados (impede a mesma imagem de pontuar
-- duas vezes, mesmo que outro membro envie).
create table if not exists print_signatures (
  sig        text primary key,
  player_id  uuid references players (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Estado COMPARTILHADO do site (configuração, ranking, loja, bingo, sorteios,
-- XP do clã, carteiras dos auxiliares...). Todos os visitantes leem o mesmo.
create table if not exists site_state (
  id         integer primary key default 1,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into site_state (id, data) values (1, '{}'::jsonb) on conflict (id) do nothing;

-- Limpeza de sessões vencidas (rode no cron ou manualmente).
-- delete from sessions where expires_at < now();
