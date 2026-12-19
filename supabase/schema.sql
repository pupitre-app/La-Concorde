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

-- Famille de chaque musicien : harmonie, instruments d'ordonnance, ou les deux.
alter table public.profils add column if not exists famille text not null default 'harmonie';
alter table public.profils drop constraint if exists profils_famille_check;
alter table public.profils add constraint profils_famille_check check (famille in ('harmonie', 'ordonnance', 'les_deux'));

-- Fonction dans l'association (texte libre : Président, Trésorier adjoint, Bibliothécaire…)
-- et droits partiels sur l'appli. Le rôle « bureau » donne tous les droits (administrateur).
alter table public.profils add column if not exists fonction text not null default '';
alter table public.profils add column if not exists droits text[] not null default '{}';
alter table public.profils drop constraint if exists profils_droits_check;
alter table public.profils add constraint profils_droits_check
  check (droits <@ array['membres', 'agenda', 'partitions', 'programmes', 'infos', 'presences', 'materiel', 'medailles']::text[]);

-- Agenda : répétitions, répétitions de pupitre, générales et sorties.
-- L'harmonie est convoquée à chaque répétition ; les instruments d'ordonnance s'y ajoutent
-- quand « ordonnance » est coché ; une générale ou une sortie convoque tout le monde.
create table if not exists public.seances (
  id          uuid primary key default gen_random_uuid(),
  type        text not null default 'repetition' check (type in ('repetition', 'pupitre', 'generale', 'sortie')),
  titre       text not null default '',
  jour        date not null,
  heure       text not null default '',
  lieu        text not null default '',
  morceaux    text[] not null default '{}',
  ordonnance  boolean not null default false,
  pupitres    uuid[] not null default '{}',
  tenue       text not null default '',
  remarques   text not null default ''
);

-- Réponses des musiciens : présent, absent ou peut-être, date par date.
create table if not exists public.reponses (
  seance_id  uuid not null references public.seances on delete cascade,
  profil_id  uuid not null references public.profils on delete cascade,
  reponse    text not null check (reponse in ('oui', 'non', 'peut_etre')),
  maj_le     timestamptz not null default now(),
  primary key (seance_id, profil_id)
);

-- Pointage des présences, fait par le bureau.
create table if not exists public.presences (
  seance_id  uuid not null references public.seances on delete cascade,
  profil_id  uuid not null references public.profils on delete cascade,
  present    boolean not null default true,
  primary key (seance_id, profil_id)
);

-- Inventaire : instruments, tenues et autre matériel de l'association.
create table if not exists public.materiel (
  id         uuid primary key default gen_random_uuid(),
  categorie  text not null default 'instrument' check (categorie in ('instrument', 'tenue', 'autre')),
  nom        text not null,
  reference  text not null default '',
  taille     text not null default '',
  etat       text not null default '',
  remarques  text not null default '',
  cree_le    timestamptz not null default now()
);

-- Prêts : qui a quoi, depuis quand ; « fin » remplie au retour. L'historique est conservé.
create table if not exists public.prets (
  id           uuid primary key default gen_random_uuid(),
  materiel_id  uuid not null references public.materiel on delete cascade,
  profil_id    uuid not null references public.profils on delete restrict,
  debut        date not null default current_date,
  fin          date,
  remarques    text not null default ''
);
create unique index if not exists un_seul_pret_en_cours on public.prets (materiel_id) where fin is null;

-- Médailles : ancienneté de chaque musicien et distinctions déjà reçues.
create table if not exists public.anciennete (
  profil_id        uuid primary key references public.profils on delete cascade,
  debut            date,
  annees_retirees  int not null default 0 check (annees_retirees >= 0),
  remarques        text not null default ''
);

create table if not exists public.medailles (
  id         uuid primary key default gen_random_uuid(),
  profil_id  uuid not null references public.profils on delete cascade,
  code       text not null,
  annee      int not null check (annee between 1900 and 2200),
  unique (profil_id, code)
);

-- Types de dates : sorties détaillées (concert, cérémonie patriotique, animation) pour le code couleur.
alter table public.seances drop constraint if exists seances_type_check;
alter table public.seances add constraint seances_type_check
  check (type in ('repetition', 'defile', 'pupitre', 'generale', 'concert', 'ceremonie', 'animation', 'sortie', 'vie_asso', 'repos'));
alter table public.seances add column if not exists a_apporter text not null default '';
-- Statut vide = acquis ; sinon ce qui reste incertain (« à confirmer », « horaire inconnu »…).
alter table public.seances add column if not exists statut text not null default '';

-- Anniversaire : jour et mois seulement (pas l'année), renseigné librement par le musicien.
alter table public.profils add column if not exists anniv_jour int check (anniv_jour between 1 and 31);
alter table public.profils add column if not exists anniv_mois int check (anniv_mois between 1 and 12);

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

-- Droit précis : un administrateur a tous les droits ; sinon il faut le droit coché.
create or replace function public.a_droit(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profils
    where id = auth.uid() and statut = 'valide' and (role = 'bureau' or d = any (droits))
  );
$$;

-- Seul un administrateur peut changer le rôle ou les droits de quelqu'un (y compris les siens).
create or replace function public.proteger_droits()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.est_bureau()
     and (new.role is distinct from old.role or new.droits is distinct from old.droits or old.role = 'bureau') then
    raise exception 'Seul un administrateur peut modifier les rôles, les droits ou le compte d''un administrateur' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists proteger_droits on public.profils;
create trigger proteger_droits before update on public.profils
  for each row execute function public.proteger_droits();

-- Chaque musicien peut renseigner ou effacer son propre anniversaire (et rien d'autre).
create or replace function public.definir_anniversaire(jour int, mois int)
returns void language sql security definer set search_path = public as $$
  update public.profils set anniv_jour = jour, anniv_mois = mois where id = auth.uid();
$$;
grant execute on function public.definir_anniversaire(int, int) to authenticated;

-- Anniversaires des N prochains jours (prénom et nom, jour, mois), pour les musiciens validés seulement.
create or replace function public.anniversaires(jours int default 0)
returns table (nom text, jour int, mois int, dans int) language sql stable security definer set search_path = public as $$
  with d as (select generate_series(0, greatest(0, least(jours, 31))) as n)
  select p.nom, p.anniv_jour, p.anniv_mois, d.n
  from public.profils p join d
    on extract(day from current_date + d.n) = p.anniv_jour and extract(month from current_date + d.n) = p.anniv_mois
  where p.statut = 'valide' and public.est_valide()
  order by d.n, p.nom;
$$;
grant execute on function public.anniversaires(int) to authenticated;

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
alter table public.seances    enable row level security;
alter table public.reponses   enable row level security;
alter table public.presences  enable row level security;
alter table public.materiel   enable row level security;
alter table public.prets      enable row level security;
alter table public.anciennete enable row level security;
alter table public.medailles  enable row level security;

-- Médailles : suivies par qui a le droit ; chacun voit les siennes.
drop policy if exists "anciennete lire"   on public.anciennete;
drop policy if exists "anciennete bureau" on public.anciennete;
create policy "anciennete lire"   on public.anciennete for select to authenticated using (profil_id = auth.uid() or public.a_droit('medailles'));
create policy "anciennete bureau" on public.anciennete for all    to authenticated using (public.a_droit('medailles')) with check (public.a_droit('medailles'));
drop policy if exists "medailles lire"   on public.medailles;
drop policy if exists "medailles bureau" on public.medailles;
create policy "medailles lire"   on public.medailles for select to authenticated using (profil_id = auth.uid() or public.a_droit('medailles'));
create policy "medailles bureau" on public.medailles for all    to authenticated using (public.a_droit('medailles')) with check (public.a_droit('medailles'));

-- Réponses : chacun répond pour lui-même ; le bureau (agenda ou présences) voit tout.
drop policy if exists "reponses lire"     on public.reponses;
drop policy if exists "reponses repondre" on public.reponses;
drop policy if exists "reponses changer"  on public.reponses;
drop policy if exists "reponses retirer"  on public.reponses;
create policy "reponses lire"     on public.reponses for select to authenticated
  using (profil_id = auth.uid() or public.a_droit('agenda') or public.a_droit('presences'));
create policy "reponses repondre" on public.reponses for insert to authenticated with check (profil_id = auth.uid() and public.est_valide());
create policy "reponses changer"  on public.reponses for update to authenticated using (profil_id = auth.uid() and public.est_valide()) with check (profil_id = auth.uid());
create policy "reponses retirer"  on public.reponses for delete to authenticated using (profil_id = auth.uid());

-- Présences : pointées par qui a le droit ; chacun peut voir les siennes.
drop policy if exists "presences lire"   on public.presences;
drop policy if exists "presences bureau" on public.presences;
create policy "presences lire"   on public.presences for select to authenticated using (profil_id = auth.uid() or public.a_droit('presences'));
create policy "presences bureau" on public.presences for all    to authenticated using (public.a_droit('presences')) with check (public.a_droit('presences'));

-- Matériel et prêts : gérés par qui a le droit ; chacun voit ce qu'on lui a prêté.
drop policy if exists "materiel lire"   on public.materiel;
drop policy if exists "materiel bureau" on public.materiel;
create policy "materiel lire"   on public.materiel for select to authenticated using (
  public.a_droit('materiel')
  or exists (select 1 from public.prets p where p.materiel_id = materiel.id and p.profil_id = auth.uid() and p.fin is null)
);
create policy "materiel bureau" on public.materiel for all to authenticated using (public.a_droit('materiel')) with check (public.a_droit('materiel'));

drop policy if exists "prets lire"   on public.prets;
drop policy if exists "prets bureau" on public.prets;
create policy "prets lire"   on public.prets for select to authenticated using (profil_id = auth.uid() or public.a_droit('materiel'));
create policy "prets bureau" on public.prets for all    to authenticated using (public.a_droit('materiel')) with check (public.a_droit('materiel'));

drop policy if exists "seances lire"   on public.seances;
drop policy if exists "seances bureau" on public.seances;
create policy "seances lire"   on public.seances for select to authenticated using (public.est_valide());
create policy "seances bureau" on public.seances for all    to authenticated using (public.a_droit('agenda')) with check (public.a_droit('agenda'));

-- Profils : chacun voit le sien ; seul le bureau valide, attribue les pupitres et retire un accès.
drop policy if exists "profils lire"      on public.profils;
drop policy if exists "profils modifier"  on public.profils;
drop policy if exists "profils supprimer" on public.profils;
create policy "profils lire"      on public.profils for select to authenticated using (
  id = auth.uid() or public.a_droit('membres') or public.a_droit('agenda') or public.a_droit('presences')
  or public.a_droit('materiel') or public.a_droit('medailles')
);
create policy "profils modifier"  on public.profils for update to authenticated using (public.a_droit('membres')) with check (public.a_droit('membres'));
create policy "profils supprimer" on public.profils for delete to authenticated using (public.est_bureau());

-- Pupitres et carnets : lisibles par les musiciens validés, modifiables par le bureau.
drop policy if exists "pupitres lire"   on public.pupitres;
drop policy if exists "pupitres bureau" on public.pupitres;
create policy "pupitres lire"   on public.pupitres for select to authenticated using (public.est_valide());
create policy "pupitres bureau" on public.pupitres for all    to authenticated using (public.a_droit('partitions')) with check (public.a_droit('partitions'));

drop policy if exists "carnets lire"   on public.carnets;
drop policy if exists "carnets bureau" on public.carnets;
create policy "carnets lire"   on public.carnets for select to authenticated using (public.est_valide());
create policy "carnets bureau" on public.carnets for all    to authenticated using (public.a_droit('partitions')) with check (public.a_droit('partitions'));

-- Partitions : un musicien ne voit que celles de ses pupitres.
drop policy if exists "partitions lire"   on public.partitions;
drop policy if exists "partitions bureau" on public.partitions;
create policy "partitions lire"   on public.partitions for select to authenticated using (public.a_droit('partitions') or pupitre_id = any (public.mes_pupitres()));
create policy "partitions bureau" on public.partitions for all    to authenticated using (public.a_droit('partitions')) with check (public.a_droit('partitions'));

-- Programmes : les musiciens validés voient ceux qui sont publiés.
drop policy if exists "programmes lire"   on public.programmes;
drop policy if exists "programmes bureau" on public.programmes;
create policy "programmes lire"   on public.programmes for select to authenticated using (public.a_droit('programmes') or (public.est_valide() and publie));
create policy "programmes bureau" on public.programmes for all    to authenticated using (public.a_droit('programmes')) with check (public.a_droit('programmes'));

drop policy if exists "infos lire"   on public.infos;
drop policy if exists "infos bureau" on public.infos;
create policy "infos lire"   on public.infos for select to authenticated using (public.est_valide());
create policy "infos bureau" on public.infos for all    to authenticated using (public.a_droit('infos')) with check (public.a_droit('infos'));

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
  and (public.a_droit('partitions') or (storage.foldername(name))[1] = any (public.mes_pupitres()::text[]))
);
create policy "pdf ajouter"   on storage.objects for insert to authenticated with check (bucket_id = 'partitions' and public.a_droit('partitions'));
create policy "pdf modifier"  on storage.objects for update to authenticated using (bucket_id = 'partitions' and public.a_droit('partitions'));
create policy "pdf supprimer" on storage.objects for delete to authenticated using (bucket_id = 'partitions' and public.a_droit('partitions'));
