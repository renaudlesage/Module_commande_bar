-- ============================================================
-- Migration 008 — Format de paiement configurable par événement
--
--   mode_paiement = 'unites' : les prix sont en unités (cases, jetons,
--                              tickets…) nommées par l'événement ; la valeur
--                              en euros est facultative (afficher_euros).
--   mode_paiement = 'euros'  : les prix sont en euros, réglés directement
--                              (espèces, carte, QR de paiement…).
--
-- En mode euros, l'unité de compte est le centime (valeur_case = 0,01) :
-- les prix restent des entiers, tout le calcul existant est inchangé.
-- À coller dans le SQL Editor après 007. Idempotent.
-- ============================================================

alter table bar_evenements
  add column if not exists mode_paiement      text    not null default 'unites'
    check (mode_paiement in ('unites', 'euros')),
  add column if not exists unite_singulier    text    not null default 'case'
    check (char_length(btrim(unite_singulier)) between 1 and 30),
  add column if not exists unite_pluriel      text    not null default 'cases'
    check (char_length(btrim(unite_pluriel)) between 1 and 30),
  add column if not exists afficher_euros     boolean not null default true,
  -- Phrase affichée au client après sa commande. {montant} = « 6 jetons » ou « 7,50 € »
  add column if not exists consigne_paiement  text
    check (char_length(consigne_paiement) <= 240),
  -- Libellés de l'écran service
  add column if not exists libelle_a_percevoir text   not null default 'à encaisser'
    check (char_length(btrim(libelle_a_percevoir)) between 1 and 40),
  add column if not exists libelle_valider    text    not null default 'Servie et encaissée'
    check (char_length(btrim(libelle_valider)) between 1 and 40);

-- Les cartes à cocher sont un cas particulier : le champ devient facultatif
alter table bar_evenements alter column cases_par_carte drop not null;

do $$ begin
  alter table bar_evenements add constraint chk_euros_centime
    check (mode_paiement = 'unites' or valeur_case = 0.01);
exception when duplicate_object then null;
end $$;

-- L'événement historique garde ses libellés d'origine
update bar_evenements
   set consigne_paiement   = 'Prépare ta carte : le serveur cochera {montant} à la livraison.',
       libelle_a_percevoir = 'à cocher',
       libelle_valider     = 'Servie et cochée'
 where logo_url = '/logo-bucolique.png'
   and consigne_paiement is null;

-- ----------- Le format ne change plus une fois des commandes passées -----------
-- Leurs montants sont figés dans l'ancien format : les réinterpréter fausserait
-- le récapitulatif. Pour changer de format en cours de route, créer un nouvel événement.

create or replace function bar_verrouiller_format()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.mode_paiement is distinct from old.mode_paiement
     and exists (select 1 from bar_commandes where evenement_id = old.id) then
    raise exception 'Format de paiement verrouille : des commandes existent'
      using errcode = 'P0005';
  end if;
  return new;
end $$;

drop trigger if exists trg_verrouiller_format on bar_evenements;
create trigger trg_verrouiller_format
  before update on bar_evenements
  for each row execute function bar_verrouiller_format();

-- ----------- Changement de format, avec conversion facultative des prix -----------
-- Atomique : le mode, la valeur et les prix de la carte changent ensemble ou pas du tout.

create or replace function bar_changer_paiement(
  p_evenement uuid, p_mode text, p_valeur numeric, p_convertir boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_evt bar_evenements;
  v_ancienne numeric; v_nouvelle numeric;
  v_convertis int := 0; v_arrondis int := 0;
begin
  if not bar_est_proprietaire(p_evenement) then
    raise exception 'Reserve au proprietaire' using errcode = '42501';
  end if;
  if p_mode not in ('unites', 'euros') then
    raise exception 'Mode de paiement inconnu';
  end if;

  select * into v_evt from bar_evenements where id = p_evenement for update;

  v_ancienne := case v_evt.mode_paiement when 'euros' then 0.01 else v_evt.valeur_case end;
  v_nouvelle := case p_mode when 'euros' then 0.01 else p_valeur end;
  if v_nouvelle is null or v_nouvelle <= 0 then
    raise exception 'Valeur invalide';
  end if;

  if p_convertir and v_ancienne <> v_nouvelle then
    -- On garde les mêmes montants en euros : seul le nombre d'unités change
    select count(*) filter (where abs(prix_cases * v_ancienne / v_nouvelle
                                      - round(prix_cases * v_ancienne / v_nouvelle)) > 1e-9),
           count(*)
      into v_arrondis, v_convertis
      from bar_articles where evenement_id = p_evenement;

    update bar_articles
       set prix_cases = round(prix_cases * v_ancienne / v_nouvelle)::int
     where evenement_id = p_evenement;
  end if;

  update bar_evenements
     set mode_paiement = p_mode, valeur_case = v_nouvelle, updated_at = now()
   where id = p_evenement;

  return jsonb_build_object('convertis', v_convertis, 'arrondis', v_arrondis);
end $$;

revoke all on function bar_changer_paiement(uuid, text, numeric, boolean) from public, anon;
grant execute on function bar_changer_paiement(uuid, text, numeric, boolean) to authenticated;

-- ----------- Le menu public porte le format -----------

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
      'valeur_case', v_evt.valeur_case, 'cases_par_carte', v_evt.cases_par_carte,
      'mode_paiement', v_evt.mode_paiement,
      'unite_singulier', v_evt.unite_singulier, 'unite_pluriel', v_evt.unite_pluriel,
      'afficher_euros', v_evt.afficher_euros,
      'consigne_paiement', v_evt.consigne_paiement)
  );
end $$;

grant execute on function bar_menu(uuid) to anon, authenticated;
