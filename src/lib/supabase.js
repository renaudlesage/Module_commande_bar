import { createClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

// Diagnostic de configuration. Sans ça, createClient lève une exception à
// l'import et l'app affiche une page vide — impossible à diagnostiquer sur
// un téléphone, un soir d'événement.
function diagnostiquer() {
  if (!url && !key) return 'Les deux variables sont absentes.';
  if (!url) return 'VITE_SUPABASE_URL est absente.';
  if (!key) return 'VITE_SUPABASE_ANON_KEY est absente.';

  // Erreur classique : la clé collée dans le champ URL
  if (/publishable|^eyJ/.test(url) || !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url)) {
    return "VITE_SUPABASE_URL ne ressemble pas à une URL de projet. Attendu : https://xxxxxxxx.supabase.co — c'est l'identifiant du projet, pas une clé.";
  }
  if (url.includes(key) || key.startsWith('https://')) {
    return 'URL et clé semblent inversées.';
  }
  return null;
}

export const erreurConfig = diagnostiquer();

if (erreurConfig) console.error('Configuration Supabase : ' + erreurConfig);

// Valeurs de repli : permettent à l'app de se charger et d'afficher l'écran
// d'erreur au lieu de planter à l'import.
export const supabase = createClient(
  erreurConfig ? 'https://exemple.supabase.co' : url,
  erreurConfig ? 'cle-absente' : key
);

// Format de paiement de l'événement (voir migration 008) :
//   unites : les prix sont des unités nommées (cases, jetons, tickets…)
//   euros  : les prix sont en euros ; l'unité de compte est alors le centime,
//            ce qui garde des entiers partout.
// Renseigné par l'événement actif (équipe) ou par la carte chargée (client),
// avant tout affichage de prix.
const FORMAT_DEFAUT = {
  mode: 'unites', singulier: 'case', pluriel: 'cases', valeur: 1,
  afficherEuros: true, parCarte: null, consigne: null,
};
let format = { ...FORMAT_DEFAUT };

export function definirFormat(evt) {
  if (!evt) { format = { ...FORMAT_DEFAUT }; return; }
  const euros = evt.mode_paiement === 'euros';
  format = {
    mode: euros ? 'euros' : 'unites',
    singulier: evt.unite_singulier || 'case',
    pluriel: evt.unite_pluriel || 'cases',
    valeur: euros ? 0.01 : (Number(evt.valeur_case) > 0 ? Number(evt.valeur_case) : 1),
    afficherEuros: evt.afficher_euros !== false,
    parCarte: evt.cases_par_carte || null,
    consigne: evt.consigne_paiement || null,
  };
}

export const modeEuros = () => format.mode === 'euros';
export const valeurCase = () => format.valeur;
export const unitePluriel = () => format.pluriel;
export const uniteSingulier = () => format.singulier;
export const unitesParCarte = () => format.parCarte;

export function formaterEuros(montant) {
  return montant.toFixed(2).replace('.', ',') + ' €';
}

// Conversion pure d'un nombre d'unités en euros
export function enEuros(n) {
  if (n === 0) return 'offert';
  return formaterEuros(n * format.valeur);
}

// Montant principal : « 6 jetons » ou « 7,50 € » selon le format
export function libelleCases(n) {
  if (n === 0) return 'Rien à régler';
  if (format.mode === 'euros') return formaterEuros(n * format.valeur);
  return n + ' ' + (n > 1 ? format.pluriel : format.singulier);
}

// Ligne secondaire : l'équivalent en euros, quand il a un sens
export function detailEuros(n) {
  if (format.mode === 'euros' || !format.afficherEuros || n === 0) return '';
  return formaterEuros(n * format.valeur);
}

// Valeur brute pour une cellule de tableau : « 12 » ou « 7,50 € »
export function nombreAffiche(n) {
  return format.mode === 'euros' ? formaterEuros(n * format.valeur) : String(n);
}

// Valeur pour un export CSV : euros décimaux, ou nombre d'unités
export function nombreExport(n) {
  return format.mode === 'euros' ? (n * format.valeur).toFixed(2) : n;
}

export function rappelTarif() {
  if (format.mode === 'euros') return null;
  const parts = [];
  if (format.afficherEuros) parts.push(`1 ${format.singulier} = ${formaterEuros(format.valeur)}`);
  if (format.parCarte) parts.push(`1 carte = ${format.parCarte} ${format.pluriel}`);
  return parts.length ? parts.join(' · ') : null;
}

// Phrase de fin de commande ; {montant} est remplacé par le montant principal
export function consigneApresCommande(n) {
  const modele = format.consigne ||
    (format.mode === 'euros'
      ? 'Prépare {montant} : tu régleras au serveur à la livraison.'
      : 'Prépare {montant} : tu les remettras au serveur à la livraison.');
  return modele.replaceAll('{montant}', libelleCases(n));
}
