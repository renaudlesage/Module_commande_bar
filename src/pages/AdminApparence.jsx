import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, formaterEuros } from '../lib/supabase';
import { useEvenement } from '../lib/evenement';
import { COULEURS_PAR_DEFAUT, deriverTheme, hexValide } from '../lib/couleurs';
import { couleursDepuis, preparerImage, supprimerVisuel, televerserVisuel } from '../lib/images';
import Marque, { BandeauEvenement } from '../composants/Marque';

const LARGEUR_LOGO = 900;
const LARGEUR_AFFICHE = 1600;

function formulaireDepuis(e) {
  return {
    nom: e.nom,
    sous_titre: e.sous_titre || '',
    pied: e.pied || '',
    message_ferme: e.message_ferme || '',
    couleur_fond: e.couleur_fond,
    couleur_accent: e.couleur_accent,
    couleur_texte: e.couleur_texte,
    mode_paiement: e.mode_paiement,
    unite_singulier: e.unite_singulier,
    unite_pluriel: e.unite_pluriel,
    afficher_euros: e.afficher_euros,
    // En mode euros la valeur stockée est le centime : on garde une valeur
    // d'unité sensible si l'on repasse en mode unités.
    valeur_case: e.mode_paiement === 'euros' ? '1' : String(e.valeur_case),
    cases_par_carte: e.cases_par_carte == null ? '' : String(e.cases_par_carte),
    consigne_paiement: e.consigne_paiement || '',
    libelle_a_percevoir: e.libelle_a_percevoir,
    libelle_valider: e.libelle_valider,
  };
}

const UNITES_COURANTES = [
  ['case', 'cases'], ['jeton', 'jetons'], ['ticket', 'tickets'],
  ['point', 'points'], ['bon', 'bons'],
];

export default function Apparence() {
  const { evenement, estProprietaire, recharger } = useEvenement();
  const [form, setForm] = useState(() => formulaireDepuis(evenement));
  const [erreur, setErreur] = useState(null);
  const [info, setInfo] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [imageEnCours, setImageEnCours] = useState(null); // 'logo' | 'affiche'
  const refLogo = useRef(null);
  const refAffiche = useRef(null);
  const [nbCommandes, setNbCommandes] = useState(0);
  const [nbArticles, setNbArticles] = useState(0);
  const [convertir, setConvertir] = useState(true);

  // Le format est verrouillé dès qu'une commande existe (voir migration 008)
  useEffect(() => {
    (async () => {
      const [c, a] = await Promise.all([
        supabase.from('bar_commandes').select('id', { count: 'exact', head: true }).eq('evenement_id', evenement.id),
        supabase.from('bar_articles').select('id', { count: 'exact', head: true }).eq('evenement_id', evenement.id),
      ]);
      setNbCommandes(c.count || 0);
      setNbArticles(a.count || 0);
    })();
  }, [evenement.id]);

  const maj = (champ) => (e) => setForm((f) => ({ ...f, [champ]: e.target.value }));

  const theme = useMemo(
    () => deriverTheme({ fond: form.couleur_fond, accent: form.couleur_accent, texte: form.couleur_texte }),
    [form.couleur_fond, form.couleur_accent, form.couleur_texte]
  );

  const enEuro = form.mode_paiement === 'euros';
  const valeurCase = enEuro ? 0.01 : parseFloat(String(form.valeur_case).replace(',', '.'));
  const casesParCarte = form.cases_par_carte.trim() === '' ? null : parseInt(form.cases_par_carte, 10);
  const changeDeMode = form.mode_paiement !== evenement.mode_paiement;

  // Aperçu des prix avec le format en cours d'édition (indépendant du format actif)
  const exemple = (unites) => {
    if (enEuro) return { principal: formaterEuros(unites * 0.01), detail: '' };
    const nom = unites > 1 ? form.unite_pluriel : form.unite_singulier;
    return {
      principal: `${unites} ${nom}`,
      detail: form.afficher_euros && isFinite(valeurCase) ? formaterEuros(unites * valeurCase) : '',
    };
  };
  const prixPils = exemple(enEuro ? 300 : 3);
  const totalExemple = exemple(enEuro ? 600 : 6);

  // Aperçu : l'événement tel qu'il serait avec le formulaire en cours
  const apercu = {
    ...evenement,
    nom: form.nom || evenement.nom,
    sous_titre: form.sous_titre,
  };

  function appliquerCouleurs(c) {
    setForm((f) => ({ ...f, couleur_fond: c.fond, couleur_accent: c.accent, couleur_texte: c.texte }));
  }

  const couleursInchangees =
    form.couleur_fond.toLowerCase() === COULEURS_PAR_DEFAUT.fond.toLowerCase() &&
    form.couleur_accent.toLowerCase() === COULEURS_PAR_DEFAUT.accent.toLowerCase() &&
    form.couleur_texte.toLowerCase() === COULEURS_PAR_DEFAUT.texte.toLowerCase();

  // Envoi immédiat du visuel : l'URL est enregistrée tout de suite, le reste
  // du formulaire attend le bouton « Enregistrer ».
  async function envoyerImage(e, role) {
    const fichier = e.target.files?.[0];
    e.target.value = '';
    if (!fichier) return;
    setErreur(null);
    setInfo(null);
    setImageEnCours(role);
    try {
      const prepare = await preparerImage(fichier, role === 'logo' ? LARGEUR_LOGO : LARGEUR_AFFICHE);
      const suggestion = await couleursDepuis(prepare.blob).catch(() => null);
      const url = await televerserVisuel(evenement.id, role, prepare);
      const colonne = role === 'logo' ? 'logo_url' : 'affiche_url';
      const ancienne = evenement[colonne];

      const { error } = await supabase
        .from('bar_evenements')
        .update({ [colonne]: url, updated_at: new Date().toISOString() })
        .eq('id', evenement.id);
      if (error) throw new Error(error.message);

      if (ancienne) supprimerVisuel(ancienne);
      await recharger();

      // Événement tout neuf : on adopte directement les couleurs du visuel.
      if (suggestion && couleursInchangees) {
        appliquerCouleurs(suggestion);
        setInfo('Visuel enregistré. Couleurs adaptées automatiquement — vérifie l\'aperçu, puis enregistre.');
      } else {
        setInfo('Visuel enregistré.');
      }
    } catch (err) {
      setErreur(err.message);
    }
    setImageEnCours(null);
  }

  async function retirerImage(role) {
    setErreur(null);
    setInfo(null);
    const colonne = role === 'logo' ? 'logo_url' : 'affiche_url';
    const ancienne = evenement[colonne];
    const { error } = await supabase
      .from('bar_evenements')
      .update({ [colonne]: null, updated_at: new Date().toISOString() })
      .eq('id', evenement.id);
    if (error) { setErreur(error.message); return; }
    if (ancienne) supprimerVisuel(ancienne);
    await recharger();
  }

  async function adapterDepuis(url, libelle) {
    setErreur(null);
    setInfo(null);
    try {
      appliquerCouleurs(await couleursDepuis(url));
      setInfo(`Couleurs reprises de ${libelle}. Ajuste si besoin, puis enregistre.`);
    } catch {
      setErreur('Impossible de lire cette image pour en extraire les couleurs.');
    }
  }

  async function enregistrer(e) {
    e.preventDefault();
    setErreur(null);
    setInfo(null);

    if (!form.nom.trim()) { setErreur("Le nom de l'événement est obligatoire."); return; }
    if (![form.couleur_fond, form.couleur_accent, form.couleur_texte].every(hexValide)) {
      setErreur('Une couleur est invalide.'); return;
    }
    if (!enEuro) {
      if (!form.unite_singulier.trim() || !form.unite_pluriel.trim()) { setErreur("Nomme l'unité (singulier et pluriel)."); return; }
      if (!isFinite(valeurCase) || valeurCase <= 0) { setErreur("La valeur d'une unité doit être supérieure à 0."); return; }
      if (casesParCarte !== null && (!Number.isInteger(casesParCarte) || casesParCarte < 1)) {
        setErreur("Le nombre d'unités par carte doit être un entier positif, ou vide."); return;
      }
    }

    setEnvoi(true);

    // Mode et valeur passent par une fonction atomique : changer de format
    // convertit en même temps les prix de la carte, ou rien ne change.
    const valeurActuelle = evenement.mode_paiement === 'euros' ? null : Number(evenement.valeur_case);
    if (changeDeMode || (!enEuro && valeurCase !== valeurActuelle)) {
      const { data: res, error: errFormat } = await supabase.rpc('bar_changer_paiement', {
        p_evenement: evenement.id,
        p_mode: form.mode_paiement,
        p_valeur: enEuro ? null : valeurCase,
        p_convertir: changeDeMode && convertir && nbArticles > 0,
      });
      if (errFormat) {
        setEnvoi(false);
        setErreur(errFormat.message.includes('verrouille')
          ? 'Le format de paiement ne peut plus changer : des commandes ont déjà été passées.'
          : errFormat.message);
        return;
      }
      if (res?.arrondis > 0) {
        setInfo(`${res.arrondis} prix ont dû être arrondis à l'unité : vérifie la carte.`);
      }
    }

    const { error } = await supabase
      .from('bar_evenements')
      .update({
        nom: form.nom.trim(),
        sous_titre: form.sous_titre.trim() || null,
        pied: form.pied.trim() || null,
        message_ferme: form.message_ferme.trim() || 'Le service est fermé pour le moment.',
        // On enregistre les couleurs corrigées : ce que l'équipe voit est ce
        // que les clients verront.
        couleur_fond: theme.couleurs.fond,
        couleur_accent: theme.couleurs.accent,
        couleur_texte: theme.couleurs.texte,
        unite_singulier: form.unite_singulier.trim() || 'case',
        unite_pluriel: form.unite_pluriel.trim() || 'cases',
        afficher_euros: form.afficher_euros,
        cases_par_carte: enEuro ? null : casesParCarte,
        consigne_paiement: form.consigne_paiement.trim() || null,
        libelle_a_percevoir: form.libelle_a_percevoir.trim() || 'à encaisser',
        libelle_valider: form.libelle_valider.trim() || 'Servie et encaissée',
        updated_at: new Date().toISOString(),
      })
      .eq('id', evenement.id);
    setEnvoi(false);

    if (error) { setErreur(error.message); return; }
    await recharger();
    setForm((f) => ({
      ...f,
      couleur_fond: theme.couleurs.fond,
      couleur_accent: theme.couleurs.accent,
      couleur_texte: theme.couleurs.texte,
    }));
    setInfo((i) => i || 'Enregistré. Les changements s\'appliquent immédiatement à tous les écrans, y compris le formulaire client.');
  }

  return (
    <form onSubmit={enregistrer}>
      {!estProprietaire && (
        <p className="avertissement">
          Seul le propriétaire de l'événement peut modifier l'apparence.
        </p>
      )}

      <fieldset className="groupe" disabled={!estProprietaire || envoi}>
        <section className="bloc">
          <h2>Identité</h2>

          <label className="champ-label">
            Nom de l'événement
            <input className="champ" maxLength={80} value={form.nom} onChange={maj('nom')} />
          </label>
          <label className="champ-label">
            Ligne d'accroche <span className="optionnel">(facultatif)</span>
            <input
              className="champ"
              maxLength={120}
              placeholder="Soirée Blind Test · 10 octobre"
              value={form.sous_titre}
              onChange={maj('sous_titre')}
            />
          </label>
          <label className="champ-label">
            Pied de page <span className="optionnel">(facultatif)</span>
            <input
              className="champ"
              maxLength={160}
              placeholder="Adresse, mention légale…"
              value={form.pied}
              onChange={maj('pied')}
            />
          </label>
          <label className="champ-label">
            Message affiché quand le service est fermé
            <input className="champ" maxLength={200} value={form.message_ferme} onChange={maj('message_ferme')} />
          </label>
        </section>

        <section className="bloc">
          <h2>Visuels</h2>
          <p className="aide">
            PNG, JPEG ou WebP. Les images sont réduites automatiquement.
            Le logo apparaît en tête de chaque écran ; l'affiche en bandeau sur
            le formulaire client.
          </p>

          <div className="visuels">
            <div className="visuel">
              <span className="visuel-titre">Logo</span>
              <div className="visuel-cadre">
                {evenement.logo_url
                  ? <img src={evenement.logo_url} alt="Logo actuel" />
                  : <span className="vide">Aucun logo</span>}
              </div>
              <input ref={refLogo} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => envoyerImage(e, 'logo')} />
              <div className="visuel-actions">
                <button type="button" className="btn secondaire petit" onClick={() => refLogo.current.click()} disabled={imageEnCours === 'logo'}>
                  {imageEnCours === 'logo' ? 'Envoi…' : evenement.logo_url ? 'Remplacer' : 'Ajouter un logo'}
                </button>
                {evenement.logo_url && (
                  <>
                    <button type="button" className="bascule" onClick={() => adapterDepuis(evenement.logo_url, 'le logo')}>
                      Couleurs du logo
                    </button>
                    <button type="button" className="bascule discret" onClick={() => retirerImage('logo')}>Retirer</button>
                  </>
                )}
              </div>
            </div>

            <div className="visuel">
              <span className="visuel-titre">Affiche</span>
              <div className="visuel-cadre">
                {evenement.affiche_url
                  ? <img src={evenement.affiche_url} alt="Affiche actuelle" />
                  : <span className="vide">Aucune affiche</span>}
              </div>
              <input ref={refAffiche} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => envoyerImage(e, 'affiche')} />
              <div className="visuel-actions">
                <button type="button" className="btn secondaire petit" onClick={() => refAffiche.current.click()} disabled={imageEnCours === 'affiche'}>
                  {imageEnCours === 'affiche' ? 'Envoi…' : evenement.affiche_url ? 'Remplacer' : 'Ajouter une affiche'}
                </button>
                {evenement.affiche_url && (
                  <>
                    <button type="button" className="bascule" onClick={() => adapterDepuis(evenement.affiche_url, "l'affiche")}>
                      Couleurs de l'affiche
                    </button>
                    <button type="button" className="bascule discret" onClick={() => retirerImage('affiche')}>Retirer</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="bloc">
          <h2>Couleurs</h2>
          <p className="aide">
            Trois couleurs suffisent : le reste de la palette (cartes, bordures,
            textes secondaires) en est déduit, et les contrastes sont corrigés
            pour que tout reste lisible, de nuit comme de jour.
          </p>

          <div className="couleurs">
            {[
              ['couleur_fond', 'Fond'],
              ['couleur_accent', 'Accent'],
              ['couleur_texte', 'Texte'],
            ].map(([champ, titre]) => (
              <label key={champ} className="couleur">
                <span>{titre}</span>
                <input
                  type="color"
                  value={hexValide(form[champ]) ? form[champ] : '#000000'}
                  onChange={maj(champ)}
                />
                <input
                  className="champ-mini hex"
                  value={form[champ]}
                  maxLength={7}
                  spellCheck={false}
                  onChange={maj(champ)}
                />
              </label>
            ))}
          </div>

          <button
            type="button"
            className="bascule"
            onClick={() => appliquerCouleurs(COULEURS_PAR_DEFAUT)}
          >
            Couleurs par défaut
          </button>

          {theme.corrige && (
            <p className="avertissement">
              Une couleur a été légèrement ajustée pour rester lisible sur ce fond.
              L'aperçu ci-dessous montre le résultat réel.
            </p>
          )}

          <div className="apercu-theme" style={{ ...theme.vars, colorScheme: theme.sombre ? 'dark' : 'light' }}>
            <p className="apercu-etiquette">Aperçu du formulaire client</p>
            <div className="entete">
              {evenement.affiche_url && <img className="affiche-evenement" src={evenement.affiche_url} alt="" />}
              <Marque evenement={apercu} />
              <BandeauEvenement evenement={apercu} />
            </div>
            <section className="categorie">
              <h2>Bières</h2>
              <div className="article actif">
                <div className="article-info">
                  <span className="article-nom">Pils 25cl</span>
                  <span className="article-prix">
                    {[prixPils.principal, prixPils.detail].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="stepper"><button type="button">−</button><span className="qte">2</span><button type="button">+</button></div>
              </div>
              <div className="article">
                <div className="article-info">
                  <span className="article-nom">Eau plate</span>
                  <span className="article-prix offert">Offert</span>
                </div>
                <div className="stepper"><button type="button" disabled>−</button><span className="qte">0</span><button type="button">+</button></div>
              </div>
            </section>
            <div className="apercu-barre">
              <span><strong>{totalExemple.principal}</strong>{totalExemple.detail && ` · ${totalExemple.detail}`}</span>
              <span className="btn petit">Vérifier la commande</span>
            </div>
          </div>
        </section>

        <section className="bloc">
          <h2>Paiement</h2>
          <p className="aide">
            Comment tes clients règlent-ils ? Le choix s'applique à la carte, au
            formulaire client, aux écrans bar et service et au récapitulatif.
          </p>

          {nbCommandes > 0 && (
            <p className="avertissement">
              {nbCommandes} commande(s) déjà passée(s) : le format (unités ou euros) est
              verrouillé pour garder des totaux cohérents. Pour en changer, crée un nouvel événement.
              Le nom de l'unité, sa valeur et les textes restent modifiables.
            </p>
          )}

          <label className="champ-label">
            Format
            <select
              className="champ"
              value={form.mode_paiement}
              disabled={nbCommandes > 0}
              onChange={maj('mode_paiement')}
            >
              <option value="unites">Unités : cases, jetons, tickets… (carte à cocher, jetons achetés à l'avance)</option>
              <option value="euros">Euros directement (espèces, carte bancaire, QR de paiement à la livraison)</option>
            </select>
          </label>

          {changeDeMode && nbArticles > 0 && (
            <label className="case-a-cocher">
              <input type="checkbox" checked={convertir} onChange={(e) => setConvertir(e.target.checked)} />
              Convertir les prix de la carte ({nbArticles} articles) en gardant les mêmes montants en euros
            </label>
          )}

          {!enEuro && (
            <>
              <div className="presets">
                {UNITES_COURANTES.map(([sing, plur]) => (
                  <button
                    key={sing}
                    type="button"
                    className={'bascule' + (form.unite_singulier === sing ? ' son actif' : '')}
                    onClick={() => setForm((f) => ({ ...f, unite_singulier: sing, unite_pluriel: plur }))}
                  >
                    {plur}
                  </button>
                ))}
              </div>

              <div className="ligne-champs">
                <label>
                  Nom de l'unité (singulier)
                  <input className="champ" maxLength={30} value={form.unite_singulier} onChange={maj('unite_singulier')} />
                </label>
                <label>
                  Pluriel
                  <input className="champ" maxLength={30} value={form.unite_pluriel} onChange={maj('unite_pluriel')} />
                </label>
              </div>

              <div className="ligne-champs">
                <label>
                  Valeur d'une unité (€)
                  <input className="champ" inputMode="decimal" value={form.valeur_case} onChange={maj('valeur_case')} />
                </label>
                <label>
                  Unités par carte <span className="optionnel">(facultatif)</span>
                  <input className="champ" inputMode="numeric" value={form.cases_par_carte} onChange={maj('cases_par_carte')} />
                </label>
              </div>

              <label className="case-a-cocher">
                <input
                  type="checkbox"
                  checked={form.afficher_euros}
                  onChange={(e) => setForm((f) => ({ ...f, afficher_euros: e.target.checked }))}
                />
                Afficher aussi l'équivalent en euros aux clients et à l'équipe
              </label>

              <p className="aide">
                Changer la valeur ne modifie pas les prix en {form.unite_pluriel}, seulement leur équivalent en euros.
                {isFinite(valeurCase) && Number.isInteger(casesParCarte) && (
                  <> Carte de {formaterEuros(valeurCase * casesParCarte)} = {casesParCarte} {form.unite_pluriel}.</>
                )}
              </p>
            </>
          )}

          <label className="champ-label">
            Message au client après sa commande <span className="optionnel">(facultatif)</span>
            <textarea
              className="commentaire"
              rows={2}
              maxLength={240}
              placeholder={enEuro
                ? 'Prépare {montant} : tu régleras au serveur à la livraison.'
                : 'Prépare {montant} : tu les remettras au serveur à la livraison.'}
              value={form.consigne_paiement}
              onChange={maj('consigne_paiement')}
            />
            <span className="aide-mini">{'{montant}'} est remplacé par le total de la commande ({exemple(enEuro ? 750 : 6).principal} par exemple).</span>
          </label>

          <div className="ligne-champs">
            <label>
              Écran service : texte sous le montant
              <input className="champ" maxLength={40} value={form.libelle_a_percevoir} onChange={maj('libelle_a_percevoir')} />
            </label>
            <label>
              Écran service : bouton de fin
              <input className="champ" maxLength={40} value={form.libelle_valider} onChange={maj('libelle_valider')} />
            </label>
          </div>
        </section>

        {erreur && <p className="erreur">{erreur}</p>}
        {info && <p className="succes">{info}</p>}

        <button className="btn" type="submit" disabled={envoi || !estProprietaire}>
          {envoi ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </fieldset>
    </form>
  );
}
