begin;
create schema arena_private;
revoke all on schema arena_private from public, anon, authenticated;
create table public.arena_players (
 id uuid primary key default gen_random_uuid(),
 nick text not null unique check (nick = btrim(nick) and length(nick) between 1 and 64),
 points integer check (points >= 0),
 wins integer check (wins >= 0),
 losses integer check (losses >= 0),
 matches integer check (matches >= 0 and matches = wins + losses),
 kills integer check (kills >= 0),
 deaths integer check (deaths >= 0),
 assists integer check (assists >= 0),
 patente text,
 snapshot_date date
);
create unique index arena_players_nick_ci on public.arena_players(lower(nick));
create index arena_players_points on public.arena_players(points desc nulls last, nick);
alter table public.arena_players enable row level security;
revoke all on public.arena_players from public, anon, authenticated;
grant select on public.arena_players to anon, authenticated;
create policy "Public read of player ranking" on public.arena_players for select to anon, authenticated using (true);
create table arena_private.player_origins (
 player_id uuid primary key references public.arena_players(id),
 origin text not null check (origin in ('CONTA_APROVADA','SEM_CONTA_HISTORICO','SEM_CONTA_CATALOGO'))
);
create table arena_private.player_aliases (
 alias text primary key,
 player_id uuid not null references public.arena_players(id)
);
create unique index arena_alias_ci on arena_private.player_aliases(lower(alias));
create index arena_alias_player_id on arena_private.player_aliases(player_id);
create table arena_private.opening_accounts (
 player_id uuid primary key references public.arena_players(id),
 previous_role text not null check (previous_role in ('Membro','Auxiliar','Master')),
 previous_status text not null,
 previous_created_at timestamptz,
 previous_approved_at timestamptz,
 previous_last_login timestamptz,
 fg_cents bigint not null check(fg_cents >= 0),
 spins_performed integer not null check(spins_performed >= 0),
 recorded_bonus_spins integer not null check(recorded_bonus_spins >= 0),
 recorded_results integer not null check(recorded_results >= 0),
 imported_on date not null
);
create table public.arena_member_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 player_id uuid not null unique references public.arena_players(id),
 role text not null default 'member' check(role in ('member','auxiliary','master')),
 approved_at timestamptz not null default now(),
 fg_cents bigint not null default 0 check(fg_cents >= 0),
 available_spins integer not null default 0 check(available_spins >= 0)
);
alter table public.arena_member_accounts enable row level security;
revoke all on public.arena_member_accounts from public, anon, authenticated;
grant select on public.arena_member_accounts to authenticated;
create policy "Read own verified account only" on public.arena_member_accounts for select to authenticated using ((select auth.uid()) = user_id);
alter table arena_private.player_origins enable row level security;
alter table arena_private.player_aliases enable row level security;
alter table arena_private.opening_accounts enable row level security;
revoke all on all tables in schema arena_private from public, anon, authenticated;
-- Opening data is imported separately. No historical login, role or balance is activated without verification.
commit;