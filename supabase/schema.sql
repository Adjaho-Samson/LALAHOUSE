-- ==========================================================================
-- LALAHOUSE — Catalogue Supabase (facultatif)
-- À exécuter dans l'éditeur SQL du projet Supabase.
-- Le site fonctionne sans cette table : `data/products.json` reste la source
-- publiée par défaut. Une fois la table alimentée, elle devient prioritaire.
--
-- Le payload stocké est exactement le format de data/products.json : le
-- back-office exporte le même JSON, il suffit donc de le publier ici.
-- ==========================================================================

create table if not exists public.store_products (
  id          text primary key,
  payload     jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id)
);

comment on table public.store_products is 'Catalogue publié LalaHouse (clé unique : catalog).';

-- Journal minimal des publications, utile pour revenir en arrière.
create table if not exists public.store_products_history (
  id          bigint generated always as identity primary key,
  payload     jsonb not null,
  published_at timestamptz not null default now(),
  published_by uuid references auth.users (id)
);

alter table public.store_products enable row level security;
alter table public.store_products_history enable row level security;

-- Lecture publique : la vitrine lit le catalogue sans authentification.
drop policy if exists "catalogue: lecture publique" on public.store_products;
create policy "catalogue: lecture publique"
  on public.store_products
  for select
  using (true);

-- Écriture réservée aux comptes authentifiés (administrateurs).
drop policy if exists "catalogue: écriture administrateur" on public.store_products;
create policy "catalogue: écriture administrateur"
  on public.store_products
  for insert
  to authenticated
  with check (true);

drop policy if exists "catalogue: mise à jour administrateur" on public.store_products;
create policy "catalogue: mise à jour administrateur"
  on public.store_products
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "historique: lecture administrateur" on public.store_products_history;
create policy "historique: lecture administrateur"
  on public.store_products_history
  for select
  to authenticated
  using (true);

-- Chaque publication conserve la version précédente.
create or replace function public.store_products_archive()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.store_products_history (payload, published_by)
  values (old.payload, auth.uid());
  return new;
end;
$$;

drop trigger if exists store_products_archive_update on public.store_products;
create trigger store_products_archive_update
  before update on public.store_products
  for each row
  execute function public.store_products_archive();

-- ==========================================================================
-- Mise en service
-- 1. Créer un utilisateur administrateur (Authentication > Users > Add user).
-- 2. Renseigner SUPABASE_URL et SUPABASE_ANON_KEY dans js/config/supabase.js.
-- 3. Ouvrir /admin/, se connecter, puis « Publier sur Supabase ».
-- ==========================================================================
