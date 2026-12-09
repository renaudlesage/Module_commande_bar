-- ============================================================
-- Migration 007 — Multi-événements, comptes d'équipe, identité visuelle
--
-- Avant : une seule soirée, tous les comptes connectés voyaient tout.
-- Après : chaque événement a sa carte, ses tables, ses commandes, son
-- identité visuelle (logo, affiche, couleurs) et son équipe. Un compte ne
-- voit que les événements dont il fait partie.
--
-- À coller dans le SQL Editor Supabase, après 006. Idempotent.
-- FAIRE UNE SAUVEGARDE AVANT (Database → Backups) : la migration réécrit
-- les politiques d'accès et rattache les données existantes à un événement.
--
-- Données existantes : elles sont rattachées à un événement « Bucolique
-- Blind Test » créé automatiquement, et tous les comptes déjà présents
-- en deviennent membres (le plus ancien est propriétaire).
-- ============================================================

-- ----------- 1. Événements ----------------------------------

create table if not exists bar_evenements (
  id               uuid primary key default gen_random_uuid(),
  nom              text not null check (char_length(btrim(nom)) between 1 and 80),
  sous_titre       text check (char_length(sous_titre) <= 120),  -- « Blind Test · 10 octobre »
  pied             text check (char_length(pied) <= 160),        -- adresse, mention légale…
  logo_url         text,
  affiche_url      text,
  -- Trois couleurs de base : le reste de la palette en est dérivé côté app,
  -- avec contrôle de contraste. Impossible de sauver un écran illisible.
  couleur_fond     text not null default '#2B2F4A' check (couleur_fond   ~ '^#[0-9a-fA-F]{6}$'),
  couleur_accent   text not null default '#7DD3B0' check (couleur_accent ~ '^#[0-9a-fA-F]{6}$'),
  couleur_texte    text not null default '#F4F1E6' check (couleur_texte  ~ '^#[0-9a-fA-F]{6}$'),
  valeur_case      numeric(8,2) not null default 1 check (valeur_case > 0),   -- en euros
  cases_par_carte  int not null default 10 check (cases_par_carte > 0),
  service_ouvert   boolean not null default true,
  message_ferme    text not null default 'Le service est fermé pour le moment.',
  -- Code à donner aux collègues pour qu'ils rejoignent l'équipe après avoir
  -- créé leur propre compte. Régénérable en cas de fuite.
  code_equipe      text not null unique
                   default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists bar_equipe (
  evenement_id uuid not null references bar_evenements(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null default 'equipe' check (role in ('proprietaire', 'equipe')),
  email        text,   -- copie à l'inscription : auth.users n'est pas lisible depuis l'app
  created_at   timestamptz not null default now(),
  primary key (evenement_id, user_id)
);

create index if not exists idx_equipe_user on bar_equipe(user_id);

-- Réglage global de la plateforme (une seule ligne). Si code_inscription est
-- renseigné, seul qui le connaît peut créer un événement.
--   update bar_plateforme set code_inscription = 'MON-CODE';   -- fermer
--   update bar_plateforme set code_inscription = null;          -- ouvrir
create table if not exists bar_plateforme (
  id               int primary key default 1 check (id = 1),
  code_inscription text
);
insert into bar_plateforme(id) values (1) on conflict (id) do nothing;
alter table bar_plateforme enable row level security;   -- aucune policy : illisible depuis l'app

-- ----------- 2. Rattachement des tables existantes ----------

alter table bar_categories add column if not exists evenement_id uuid references bar_evenements(id) on delete cascade;
alter table bar_articles   add column if not exists evenement_id uuid references bar_evenements(id) on delete cascade;
alter table bar_tables     add column if not exists evenement_id uuid references bar_evenements(id) on delete cascade;
alter table bar_commandes  add column if not exists evenement_id uuid references bar_evenements(id) on delete cascade;

-- Colonnes du bouton « Je prends » (écran service), présentes en production
-- mais jamais tracées dans un fichier de migration.
alter table bar_commandes add column if not exists pris_par text;
alter table bar_commandes add column if not exists pris_at  timestamptz;
alter table bar_commandes add column if not exists motif_annulation text;

do $$
declare
  v_id uuid;
  v_ouvert boolean := true;
  v_message text := 'Le service est fermé pour le moment.';
begin
  if exists (select 1 from bar_categories where evenement_id is null)
     or exists (select 1 from bar_articles  where evenement_id is null)
     or exists (select 1 from bar_tables    where evenement_id is null)
     or exists (select 1 from bar_commandes where evenement_id is null) then

    -- L'interrupteur de service existant est repris tel quel
    if to_regclass('public.bar_config') is not null then
      execute 'select service_ouvert, coalesce(message_ferme, $1) from bar_config where id = 1'
        into v_ouvert, v_message using v_message;
      v_ouvert := coalesce(v_ouvert, true);
    end if;

    insert into bar_evenements(
      nom, sous_titre, pied, logo_url,
      couleur_fond, couleur_accent, couleur_texte,
      valeur_case, cases_par_carte, service_ouvert, message_ferme
    ) values (
      'Bucolique Blind Test', 'Blind Test · 10 octobre',
      'Bucolique Club · Au Clocher 14, 4190 Ferrières', '/logo-bucolique.png',
      '#3A2B66', '#B0E1B6', '#ECE9CC',
      1, 10, v_ouvert, v_message
    ) returning id into v_id;

    update bar_categories set evenement_id = v_id where evenement_id is null;
    update bar_articles   set evenement_id = v_id where evenement_id is null;
    update bar_tables     set evenement_id = v_id where evenement_id is null;
    update bar_commandes  set evenement_id = v_id where evenement_id is null;

    insert into bar_equipe(evenement_id, user_id, role, email)
    select v_id, u.id,
           case when row_number() over (order by u.created_at, u.id) = 1
                then 'proprietaire' else 'equipe' end,
           u.email
    from auth.users u
    on conflict do nothing;
  end if;
end $$;

alter table bar_categories alter column evenement_id set not null;
alter table bar_articles   alter column evenement_id set not null;
alter table bar_tables     alter column evenement_id set not null;
alter table bar_commandes  alter column evenement_id set not null;

create index if not exists idx_cat_evt  on bar_categories(evenement_id, ordre);
create index if not exists idx_art_evt  on bar_articles(evenement_id);
create index if not exists idx_tab_evt  on bar_tables(evenement_id);
create index if not exists idx_cmd_evt  on bar_commandes(evenement_id, statut, created_at);

-- L'unicité devient locale à l'événement : deux clients peuvent chacun
-- avoir une « Table 1 » et une catégorie « Bières ».
alter table bar_categories drop constraint if exists uq_cat_nom;
alter table bar_tables     drop constraint if exists bar_tables_numero_key;

do $$ begin
  alter table bar_categories add constraint uq_cat_evt_nom unique (evenement_id, nom);
exception when duplicate_table or duplicate_object then null;
end $$;

do $$ begin
  alter table bar_tables add constraint uq_tab_evt_numero unique (evenement_id, numero);
exception when duplicate_table or duplicate_object then null;
end $$;

-- ----------- 3. Appartenance --------------------------------

create or replace function bar_est_membre(p_evenement uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from bar_equipe
    where evenement_id = p_evenement and user_id = auth.uid()
  );
$$;

create or replace function bar_est_proprietaire(p_evenement uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from bar_equipe
    where evenement_id = p_evenement and user_id = auth.uid() and role = 'proprietaire'
  );
$$;

revoke all on function bar_est_membre(uuid), bar_est_proprietaire(uuid) from public, anon;
grant execute on function bar_est_membre(uuid), bar_est_proprietaire(uuid) to authenticated;

-- ----------- 4. Politiques d'accès (RLS) --------------------
-- Remplace les anciennes « staff_all_* » qui donnaient tout à tout compte connecté.

drop policy if exists staff_all_cat on bar_categories;
drop policy if exists staff_all_art on bar_articles;
drop policy if exists staff_all_tab on bar_tables;
drop policy if exists staff_all_cmd on bar_commandes;
drop policy if exists staff_all_lig on bar_lignes;
drop policy if exists staff_all_cfg on bar_config;

drop policy if exists evt_cat on bar_categories;
drop policy if exists evt_art on bar_articles;
drop policy if exists evt_tab on bar_tables;
drop policy if exists evt_cmd on bar_commandes;
drop policy if exists evt_lig on bar_lignes;

create policy evt_cat on bar_categories for all to authenticated
  using (bar_est_membre(evenement_id)) with check (bar_est_membre(evenement_id));
create policy evt_art on bar_articles for all to authenticated
  using (bar_est_membre(evenement_id)) with check (bar_est_membre(evenement_id));
create policy evt_tab on bar_tables for all to authenticated
  using (bar_est_membre(evenement_id)) with check (bar_est_membre(evenement_id));
create policy evt_cmd on bar_commandes for all to authenticated
  using (bar_est_membre(evenement_id)) with check (bar_est_membre(evenement_id));
create policy evt_lig on bar_lignes for all to authenticated
  using (exists (select 1 from bar_commandes c
                 where c.id = bar_lignes.commande_id and bar_est_membre(c.evenement_id)))
  with check (exists (select 1 from bar_commandes c
                      where c.id = bar_lignes.commande_id and bar_est_membre(c.evenement_id)));

alter table bar_evenements enable row level security;
alter table bar_equipe     enable row level security;

drop policy if exists evt_lecture on bar_evenements;
drop policy if exists evt_modif   on bar_evenements;
drop policy if exists eq_lecture  on bar_equipe;
drop policy if exists eq_retrait  on bar_equipe;

-- Lecture : membres. Modification de l'identité : propriétaires seulement.
-- Création : uniquement via bar_creer_evenement().
create policy evt_lecture on bar_evenements for select to authenticated
  using (bar_est_membre(id));
create policy evt_modif on bar_evenements for update to authenticated
  using (bar_est_proprietaire(id)) with check (bar_est_proprietaire(id));

create policy eq_lecture on bar_equipe for select to authenticated
  using (user_id = auth.uid() or bar_est_proprietaire(evenement_id));
-- Un propriétaire peut retirer un membre, jamais lui-même (pas d'événement orphelin).
create policy eq_retrait on bar_equipe for delete to authenticated
  using (bar_est_proprietaire(evenement_id) and user_id <> auth.uid());

-- ----------- 5. Stockage des visuels ------------------------
-- Un seul bucket public (les clients voient le logo sans être connectés).
-- Écriture réservée aux propriétaires, dans le dossier de leur événement.
-- Pas de SVG : ouvert directement, il pourrait exécuter du script.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bar-visuels', 'bar-visuels', true, 3145728,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists bar_visuels_lecture on storage.objects;
drop policy if exists bar_visuels_ajout   on storage.objects;
drop policy if exists bar_visuels_retrait on storage.objects;

create policy bar_visuels_lecture on storage.objects for select to authenticated
  using (bucket_id = 'bar-visuels'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and bar_est_membre(((storage.foldername(name))[1])::uuid));
create policy bar_visuels_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'bar-visuels'
              and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
              and bar_est_proprietaire(((storage.foldername(name))[1])::uuid));
create policy bar_visuels_retrait on storage.objects for delete to authenticated
  using (bucket_id = 'bar-visuels'
         and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
         and bar_est_proprietaire(((storage.foldername(name))[1])::uuid));

-- ----------- 6. Création / adhésion -------------------------

create or replace function bar_creer_evenement(p_nom text, p_code text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '28000';
  end if;

  select code_inscription into v_code from bar_plateforme where id = 1;
  if v_code is not null and btrim(v_code) <> ''
     and coalesce(btrim(p_code), '') <> btrim(v_code) then
    raise exception 'Code d''inscription invalide' using errcode = 'P0004';
  end if;

  if coalesce(btrim(p_nom), '') = '' then
    raise exception 'Nom de l''evenement requis';
  end if;

  -- Garde-fou : pas de création en rafale depuis un seul compte
  if (select count(*) from bar_equipe where user_id = v_uid and role = 'proprietaire') >= 5 then
    raise exception 'Limite d''evenements atteinte pour ce compte' using errcode = 'P0001';
  end if;

  insert into bar_evenements(nom) values (left(btrim(p_nom), 80)) returning id into v_id;
  insert into bar_equipe(evenement_id, user_id, role, email)
  values (v_id, v_uid, 'proprietaire', auth.jwt() ->> 'email');

  return jsonb_build_object('id', v_id);
end $$;

create or replace function bar_rejoindre_evenement(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_evt bar_evenements;
begin
  if v_uid is null then
    raise exception 'Connexion requise' using errcode = '28000';
  end if;

  select * into v_evt from bar_evenements
   where code_equipe = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
  if not found then
    raise exception 'Code d''equipe inconnu' using errcode = 'P0002';
  end if;

  insert into bar_equipe(evenement_id, user_id, role, email)
  values (v_evt.id, v_uid, 'equipe', auth.jwt() ->> 'email')
  on conflict do nothing;

  return jsonb_build_object('id', v_evt.id, 'nom', v_evt.nom);
end $$;

create or replace function bar_regenerer_code_equipe(p_evenement uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not bar_est_proprietaire(p_evenement) then
    raise exception 'Reserve au proprietaire' using errcode = '42501';
  end if;
  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  update bar_evenements set code_equipe = v_code, updated_at = now() where id = p_evenement;
  return v_code;
end $$;

create or replace function bar_basculer_service(p_evenement uuid, p_ouvert boolean)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not bar_est_membre(p_evenement) then
    raise exception 'Acces refuse' using errcode = '42501';
  end if;
  update bar_evenements set service_ouvert = p_ouvert, updated_at = now() where id = p_evenement;
  return p_ouvert;
end $$;

-- ----------- 7. Parcours client (public) --------------------

create or replace function bar_menu(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_table bar_tables; v_evt bar_evenements; v_menu jsonb;
begin
  select * into v_table from bar_tables where token = p_token and actif;
  if not found then
    raise exception 'Table inconnue ou desactivee' using errcode = 'P0002';
  end if;

  select * into v_evt from bar_evenements where id = v_table.evenement_id;

  -- Tri numérique en SQL, avant l'agrégation (cf. migration 006)
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', a.id, 'nom', a.nom, 'prix_cases', a.prix_cases,
             'categorie', c.nom, 'cat_ordre', c.ordre, 'ordre', a.ordre)
           order by c.ordre nulls last, a.ordre, a.nom), '[]'::jsonb)
    into v_menu
  from bar_articles a
  left join bar_categories c on c.id = a.categorie_id
  where a.evenement_id = v_evt.id and a.disponible and coalesce(c.actif, true);

  return jsonb_build_object(
    'table', jsonb_build_object('id', v_table.id, 'numero', v_table.numero, 'zone', v_table.zone),
    'articles', v_menu,
    'service_ouvert', v_evt.service_ouvert,
    'message_ferme', v_evt.message_ferme,
    'evenement', jsonb_build_object(
      'nom', v_evt.nom, 'sous_titre', v_evt.sous_titre, 'pied', v_evt.pied,
      'logo_url', v_evt.logo_url, 'affiche_url', v_evt.affiche_url,
      'couleur_fond', v_evt.couleur_fond, 'couleur_accent', v_evt.couleur_accent,
      'couleur_texte', v_evt.couleur_texte,
      'valeur_case', v_evt.valeur_case, 'cases_par_carte', v_evt.cases_par_carte)
  );
end $$;

create or replace function bar_passer_commande(
  p_token uuid, p_lignes jsonb, p_commentaire text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_table bar_tables; v_evt bar_evenements;
  v_cmd_id uuid; v_total int := 0; v_recentes int; v_retenues int;
begin
  select * into v_table from bar_tables where token = p_token and actif;
  if not found then
    raise exception 'Table inconnue ou desactivee' using errcode = 'P0002';
  end if;

  select * into v_evt from bar_evenements where id = v_table.evenement_id;
  if not v_evt.service_ouvert then
    raise exception 'Service ferme' using errcode = 'P0003';
  end if;

  if jsonb_typeof(p_lignes) <> 'array'
     or jsonb_array_length(p_lignes) = 0 or jsonb_array_length(p_lignes) > 20 then
    raise exception 'Commande vide ou trop longue';
  end if;

  select count(*) into v_recentes from bar_commandes
   where table_id = v_table.id and created_at > now() - interval '1 minute';
  if v_recentes >= 3 then
    raise exception 'Trop de commandes pour cette table, patientez une minute'
      using errcode = 'P0001';
  end if;

  insert into bar_commandes(table_id, evenement_id, commentaire)
  values (v_table.id, v_evt.id, left(p_commentaire, 200))
  returning id into v_cmd_id;

  -- Prix relus en base, et uniquement parmi les articles de CET événement
  insert into bar_lignes(commande_id, article_id, libelle, prix_cases, quantite)
  select v_cmd_id, a.id, a.nom, a.prix_cases, (l->>'quantite')::int
  from jsonb_array_elements(p_lignes) l
  join bar_articles a on a.id = (l->>'article_id')::uuid
                     and a.evenement_id = v_evt.id and a.disponible;
  get diagnostics v_retenues = row_count;

  -- Une commande entièrement offerte est valide (migration 004) :
  -- le contrôle porte sur les lignes retenues, pas sur le total.
  if v_retenues = 0 then
    raise exception 'Aucun article disponible dans cette commande';
  end if;

  select coalesce(sum(prix_cases * quantite), 0) into v_total
    from bar_lignes where commande_id = v_cmd_id;

  update bar_commandes set cases_dues = v_total where id = v_cmd_id;

  return jsonb_build_object(
    'commande_id', v_cmd_id,
    'cases_dues', v_total,
    'euros', round(v_total * v_evt.valeur_case, 2)
  );
end $$;

-- ----------- 8. Outils d'équipe (authentifiés) --------------
-- Les anciennes versions, sans contrôle d'appartenance, DOIVENT disparaître :
-- elles agissaient sur toutes les données, quel que soit l'appelant.

drop function if exists bar_import_carte(jsonb, boolean);
drop function if exists bar_creer_tables(text, int, int, text);

create or replace function bar_import_carte(
  p_evenement uuid, p_lignes jsonb, p_remplacer boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_art_traites int := 0;
  v_art_supprimes int := 0;
  v_ordre int := 0;
  l jsonb;
  v_cat_id uuid;
begin
  if not bar_est_membre(p_evenement) then
    raise exception 'Acces refuse' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Aucune ligne à importer';
  end if;

  -- Validation de l'ensemble avant toute écriture
  for l in select * from jsonb_array_elements(p_lignes) loop
    if coalesce(btrim(l->>'nom'), '') = '' then
      raise exception 'Ligne sans nom d''article';
    end if;
    if coalesce(btrim(l->>'categorie'), '') = '' then
      raise exception 'Article "%" sans catégorie', l->>'nom';
    end if;
    if (l->>'prix_cases') is null or (l->>'prix_cases')::numeric < 0
       or (l->>'prix_cases')::numeric <> floor((l->>'prix_cases')::numeric) then
      raise exception 'Prix invalide pour "%": doit être un nombre entier de cases', l->>'nom';
    end if;
  end loop;

  if p_remplacer then
    -- Les lignes de commande gardent libellé et prix (snapshot) : l'historique survit.
    delete from bar_articles where evenement_id = p_evenement;
    get diagnostics v_art_supprimes = row_count;
    delete from bar_categories where evenement_id = p_evenement;
  end if;

  for l in select * from jsonb_array_elements(p_lignes) loop
    v_ordre := v_ordre + 1;

    insert into bar_categories(evenement_id, nom, ordre)
    values (
      p_evenement, btrim(l->>'categorie'),
      (select coalesce(max(ordre), 0) + 1 from bar_categories where evenement_id = p_evenement)
    )
    on conflict (evenement_id, nom) do update set nom = excluded.nom
    returning id into v_cat_id;

    insert into bar_articles(evenement_id, categorie_id, nom, prix_cases, ordre, disponible)
    values (p_evenement, v_cat_id, btrim(l->>'nom'), (l->>'prix_cases')::int, v_ordre, true)
    on conflict (categorie_id, nom) do update
      set prix_cases = excluded.prix_cases,
          ordre      = excluded.ordre,
          disponible = true;

    v_art_traites := v_art_traites + 1;
  end loop;

  return jsonb_build_object(
    'articles_importes', v_art_traites,
    'articles_supprimes', v_art_supprimes,
    'categories_total', (select count(*) from bar_categories where evenement_id = p_evenement)
  );
end $$;

create or replace function bar_creer_tables(
  p_evenement uuid,
  p_prefixe text default 'T',
  p_de int default 1,
  p_a int default 20,
  p_zone text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_creees int;
begin
  if not bar_est_membre(p_evenement) then
    raise exception 'Acces refuse' using errcode = '42501';
  end if;
  if p_a < p_de or (p_a - p_de) > 499 then
    raise exception 'Intervalle invalide (500 tables maximum)';
  end if;

  insert into bar_tables(evenement_id, numero, zone)
  select p_evenement, p_prefixe || lpad(i::text, 2, '0'), p_zone
  from generate_series(p_de, p_a) i
  on conflict (evenement_id, numero) do nothing;

  get diagnostics v_creees = row_count;

  return jsonb_build_object(
    'creees', v_creees,
    'total', (select count(*) from bar_tables where evenement_id = p_evenement)
  );
end $$;

create or replace function bar_annuler_commande(p_id uuid, p_motif text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_statut bar_statut; v_evt uuid;
begin
  select statut, evenement_id into v_statut, v_evt from bar_commandes where id = p_id;
  if not found or not bar_est_membre(v_evt) then
    raise exception 'Commande introuvable';
  end if;
  if v_statut = 'servie' then
    raise exception 'Commande deja servie : les cases ont ete cochees';
  end if;
  if v_statut = 'annulee' then
    return jsonb_build_object('deja_annulee', true);
  end if;

  update bar_commandes
     set statut = 'annulee',
         motif_annulation = nullif(btrim(coalesce(p_motif, '')), '')
   where id = p_id;

  return jsonb_build_object('annulee', true);
end $$;

-- ----------- 9. Vues de récapitulatif -----------------------
-- security_invoker : la vue applique les droits de l'appelant, donc la RLS.
-- Sans cela une vue (propriétaire = postgres) montrerait tous les événements.

drop view if exists bar_recap_soiree;
drop view if exists bar_recap_articles;

create view bar_recap_soiree with (security_invoker = true) as
select
  c.evenement_id,
  date_trunc('day', c.created_at - interval '6 hours')                       as soiree,
  count(*) filter (where c.statut = 'servie')                                as commandes_servies,
  sum(c.cases_dues) filter (where c.statut = 'servie')                       as cases_consommees,
  round(sum(c.cases_dues) filter (where c.statut = 'servie') * e.valeur_case, 2) as euros_equivalents,
  count(*) filter (where c.statut = 'annulee')                               as annulees
from bar_commandes c
join bar_evenements e on e.id = c.evenement_id
group by c.evenement_id, e.valeur_case, 2
order by 2 desc;

create view bar_recap_articles with (security_invoker = true) as
select c.evenement_id, l.libelle,
       sum(l.quantite)                as quantite_vendue,
       sum(l.quantite * l.prix_cases) as cases_generees
from bar_lignes l
join bar_commandes c on c.id = l.commande_id and c.statut = 'servie'
group by c.evenement_id, l.libelle
order by 3 desc;

-- ----------- 10. Droits -------------------------------------

revoke all on function bar_creer_evenement(text, text)        from public, anon;
revoke all on function bar_rejoindre_evenement(text)          from public, anon;
revoke all on function bar_regenerer_code_equipe(uuid)        from public, anon;
revoke all on function bar_basculer_service(uuid, boolean)    from public, anon;
revoke all on function bar_import_carte(uuid, jsonb, boolean) from public, anon;
revoke all on function bar_creer_tables(uuid, text, int, int, text) from public, anon;
revoke all on function bar_annuler_commande(uuid, text)       from public, anon;

grant execute on function bar_creer_evenement(text, text)        to authenticated;
grant execute on function bar_rejoindre_evenement(text)          to authenticated;
grant execute on function bar_regenerer_code_equipe(uuid)        to authenticated;
grant execute on function bar_basculer_service(uuid, boolean)    to authenticated;
grant execute on function bar_import_carte(uuid, jsonb, boolean) to authenticated;
grant execute on function bar_creer_tables(uuid, text, int, int, text) to authenticated;
grant execute on function bar_annuler_commande(uuid, text)       to authenticated;

grant execute on function bar_menu(uuid)                         to anon, authenticated;
grant execute on function bar_passer_commande(uuid, jsonb, text) to anon, authenticated;

revoke all on bar_recap_soiree, bar_recap_articles from anon;
grant select on bar_recap_soiree, bar_recap_articles to authenticated;

-- bar_config n'est plus lue par l'application (l'interrupteur de service vit
-- désormais dans bar_evenements). La table est laissée en place par prudence ;
-- elle peut être supprimée une fois la migration validée :
--   drop table bar_config;
