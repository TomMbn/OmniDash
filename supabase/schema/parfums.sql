-- Onglet Parfums du dressing : parfums possédés et repérés.
-- À exécuter en entier dans le SQL Editor Supabase. Rejouable sans erreur ni perte de données.
-- Toujours lancer le fichier complet, jamais une sélection.
-- Ensuite, relancer dressing_mcp.sql et relire son audit.
-- Tout tient dans un seul bloc : la table n'existe jamais sans ses règles de sécurité.

begin;

create table if not exists public.perfumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slug text,
  name text not null,
  brand text,
  status text not null default 'repere' check (status in ('possede', 'repere')),
  category text,
  seasons text[] not null default '{}',
  occasions text[] not null default '{}',
  sprays text,
  zones text,
  tip text,
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  parfumo text,
  fragrantica text,
  parfumo_count int,
  fragrantica_count int,
  pros text,
  cons text,
  price_note text,
  surveyed_on date,
  position int not null default 0,
  created_at timestamptz default now(),
  unique (user_id, slug)
);

create index if not exists perfumes_user_position on public.perfumes (user_id, position);

-- Sécurité : chaque utilisateur ne voit que ses lignes
alter table public.perfumes enable row level security;

drop policy if exists "Users manage their own perfumes" on public.perfumes;
create policy "Users manage their own perfumes"
  on public.perfumes for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Un jeton OAuth (mention client_id) n'a aucun accès. Même règle que dans dressing_mcp.sql.
drop policy if exists oauth_interdit on public.perfumes;
create policy oauth_interdit on public.perfumes as restrictive for all to authenticated
  using ((auth.jwt() ->> 'client_id') is null) with check ((auth.jwt() ->> 'client_id') is null);

-- Droits d'accès par l'API : ils ne sont plus accordés d'office aux nouvelles tables.
revoke all on table public.perfumes from anon;
grant select, insert, update, delete on table public.perfumes to authenticated;

commit;
