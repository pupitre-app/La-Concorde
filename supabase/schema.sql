-- =====================================================================
-- Appli La Concorde — base de données et règles de sécurité
-- À coller en entier dans Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans danger.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table if not exists public.profils (
  id        uuid primary key references auth.users on delete cascade,
  nom       text not null default '',
  email     text,
  statut    text not null default 'en_attente' check (statut in ('en_attente', 'valide', 'refuse')),
  role      text not null default 'musicien'   check (role in ('musicien', 'bureau')),
  pupitres  uuid[] not null default '{}',
  cree_le   timestamptz not null default now()
);

create table if not exists public.pupitres (
  id     uuid primary key default gen_random_uuid(),
  nom    text not null,
  ordre  int  not null default 0
);

create table if not exists public.carnets (
  id     uuid primary key default gen_random_uuid(),
  nom    text not null,
  ordre  int  not null default 0
);

create table if not exists public.partitions (
  id          uuid primary key default gen_random_uuid(),
  titre       text not null,
  numero      text not null default '',
  carnet_id   uuid references public.carnets  on delete set null,
  pupitre_id  uuid not null references public.pupitres on delete restrict,
  chemin      text not null,
  cree_le     timestamptz not null default now()
);

create table if not exists public.programmes (
  id         uuid primary key default gen_random_uuid(),
  titre      text not null,
  date_texte text not null default '',
  lieu       text not null default '',
  morceaux   text[] not null default '{}',
  remarques  text not null default '',
  ordre      int  not null default 0,
  publie     boolean not null default false
);

create table if not exists public.infos (
  id     text primary key,
  texte  text not null default ''
);

-- ---------- Création automatique de la demande à la première connexion ----------

create or replace function public.creer_profil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profils (id, nom, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.email, ''),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists creer_profil_apres_inscription on auth.users;
create trigger creer_profil_apres_inscription
  after insert on auth.users
  for each row execute function public.creer_profil();

-- ---------- Fonctions de contrôle des droits ----------

create or replace function public.est_valide()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profils where id = auth.uid() and statut = 'valide');
$$;

create or replace function public.est_bureau()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profils where id = auth.uid() and statut = 'valide' and role = 'bureau');
$$;

create or replace function public.mes_pupitres()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce((select pupitres from public.profils where id = auth.uid() and statut = 'valide'), '{}'::uuid[]);
$$;

-- Appelée deux fois par jour par GitHub pour éviter la mise en pause du projet gratuit.
create or replace function public.ping()
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.pupitres;
$$;
grant execute on function public.ping() to anon;

-- ---------- Règles (Row Level Security) ----------

alter table public.profils    enable row level security;
alter table public.pupitres   enable row level security;
alter table public.carnets    enable row level security;
alter table public.partitions enable row level security;
alter table public.programmes enable row level security;
alter table public.infos      enable row level security;

-- Profils : chacun voit le sien ; seul le bureau valide, attribue les pupitres et retire un accès.
drop policy if exists "profils lire"      on public.profils;
drop policy if exists "profils modifier"  on public.profils;
drop policy if exists "profils supprimer" on public.profils;
create policy "profils lire"      on public.profils for select to authenticated using (id = auth.uid() or public.est_bureau());
create policy "profils modifier"  on public.profils for update to authenticated using (public.est_bureau()) with check (public.est_bureau());
create policy "profils supprimer" on public.profils for delete to authenticated using (public.est_bureau());

-- Pupitres et carnets : lisibles par les musiciens validés, modifiables par le bureau.
drop policy if exists "pupitres lire"   on public.pupitres;
drop policy if exists "pupitres bureau" on public.pupitres;
create policy "pupitres lire"   on public.pupitres for select to authenticated using (public.est_valide());
create policy "pupitres bureau" on public.pupitres for all    to authenticated using (public.est_bureau()) with check (public.est_bureau());

drop policy if exists "carnets lire"   on public.carnets;
drop policy if exists "carnets bureau" on public.carnets;
create policy "carnets lire"   on public.carnets for select to authenticated using (public.est_valide());
create policy "carnets bureau" on public.carnets for all    to authenticated using (public.est_bureau()) with check (public.est_bureau());

-- Partitions : un musicien ne voit que celles de ses pupitres.
drop policy if exists "partitions lire"   on public.partitions;
drop policy if exists "partitions bureau" on public.partitions;
create policy "partitions lire"   on public.partitions for select to authenticated using (public.est_bureau() or pupitre_id = any (public.mes_pupitres()));
create policy "partitions bureau" on public.partitions for all    to authenticated using (public.est_bureau()) with check (public.est_bureau());

-- Programmes : les musiciens validés voient ceux qui sont publiés.
drop policy if exists "programmes lire"   on public.programmes;
drop policy if exists "programmes bureau" on public.programmes;
create policy "programmes lire"   on public.programmes for select to authenticated using (public.est_bureau() or (public.est_valide() and publie));
create policy "programmes bureau" on public.programmes for all    to authenticated using (public.est_bureau()) with check (public.est_bureau());

drop policy if exists "infos lire"   on public.infos;
drop policy if exists "infos bureau" on public.infos;
create policy "infos lire"   on public.infos for select to authenticated using (public.est_valide());
create policy "infos bureau" on public.infos for all    to authenticated using (public.est_bureau()) with check (public.est_bureau());

-- ---------- Stockage des PDF ----------
-- Dossier privé « partitions », rangé par pupitre : partitions/<id du pupitre>/<fichier>.pdf

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partitions', 'partitions', false, 31457280, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 31457280, allowed_mime_types = array['application/pdf'];

drop policy if exists "pdf lire"      on storage.objects;
drop policy if exists "pdf ajouter"   on storage.objects;
drop policy if exists "pdf modifier"  on storage.objects;
drop policy if exists "pdf supprimer" on storage.objects;
create policy "pdf lire" on storage.objects for select to authenticated using (
  bucket_id = 'partitions'
  and (public.est_bureau() or (storage.foldername(name))[1] = any (public.mes_pupitres()::text[]))
);
create policy "pdf ajouter"   on storage.objects for insert to authenticated with check (bucket_id = 'partitions' and public.est_bureau());
create policy "pdf modifier"  on storage.objects for update to authenticated using (bucket_id = 'partitions' and public.est_bureau());
create policy "pdf supprimer" on storage.objects for delete to authenticated using (bucket_id = 'partitions' and public.est_bureau());
