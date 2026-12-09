import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase, definirValeurCase } from './supabase';
import { useSession } from './auth';
import { deriverTheme } from './couleurs';

const CLE_ACTIF = 'bar-evenement-actif';
const CLE_THEME = 'bar-theme';

function lire(cle) {
  try { return localStorage.getItem(cle); } catch { return null; }
}
function ecrire(cle, valeur) {
  try {
    if (valeur == null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, valeur);
  } catch { /* stockage bloqué : le thème se recalculera au prochain chargement */ }
}

/* ------------------------------------------------------------------ */
/* Application du thème au document                                    */
/* ------------------------------------------------------------------ */

// Accepte un événement (ou toute chose portant couleur_fond / couleur_accent /
// couleur_texte). Sans argument : retour au thème neutre de la plateforme.
export function appliquerTheme(evt, { memoriser = true } = {}) {
  const theme = deriverTheme({
    fond: evt?.couleur_fond,
    accent: evt?.couleur_accent,
    texte: evt?.couleur_texte,
  });
  const racine = document.documentElement;
  for (const [nom, valeur] of Object.entries(theme.vars)) racine.style.setProperty(nom, valeur);
  racine.style.colorScheme = theme.sombre ? 'dark' : 'light';

  // Barre d'état du navigateur / de l'app installée
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = theme.couleurs.fond;

  if (memoriser) {
    ecrire(CLE_THEME, evt ? JSON.stringify({
      couleur_fond: evt.couleur_fond, couleur_accent: evt.couleur_accent, couleur_texte: evt.couleur_texte,
    }) : null);
  }
  return theme;
}

// Appelé avant le premier rendu : évite l'éclair de couleurs par défaut
// quand un appareil d'équipe se rouvre. Jamais sur le formulaire client,
// dont le thème vient de la carte de la table scannée.
export function restaurerTheme() {
  if (window.location.pathname.startsWith('/c/')) return;
  try {
    const memo = JSON.parse(lire(CLE_THEME) || 'null');
    if (memo) appliquerTheme(memo, { memoriser: false });
  } catch { /* thème mémorisé illisible : on garde celui par défaut */ }
}

export function reinitialiserTheme() {
  appliquerTheme(null);
}

/* ------------------------------------------------------------------ */
/* Événement actif                                                     */
/* ------------------------------------------------------------------ */

const ContexteEvenement = createContext(null);

export function FournisseurEvenement({ children }) {
  const session = useSession();
  const [adhesions, setAdhesions] = useState([]); // [{ role, evenement }]
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState(null);
  const [actifId, setActifId] = useState(() => lire(CLE_ACTIF));

  const userId = session?.user?.id ?? null;

  const recharger = useCallback(async () => {
    if (!userId) { setAdhesions([]); setChargement(false); return []; }
    const { data, error } = await supabase
      .from('bar_equipe')
      .select('role, bar_evenements(*)')
      .eq('user_id', userId);
    if (error) {
      setErreur(error.message);
      setChargement(false);
      return [];
    }
    const liste = (data || [])
      .filter((a) => a.bar_evenements)
      .map((a) => ({ role: a.role, evenement: a.bar_evenements }))
      .sort((x, y) => x.evenement.created_at.localeCompare(y.evenement.created_at));
    setAdhesions(liste);
    setErreur(null);
    setChargement(false);
    return liste;
  }, [userId]);

  useEffect(() => {
    if (session === undefined) return;
    setChargement(true);
    recharger();
  }, [session, recharger]);

  const actif = useMemo(
    () => adhesions.find((a) => a.evenement.id === actifId) || adhesions[0] || null,
    [adhesions, actifId]
  );

  const evenement = actif?.evenement ?? null;

  // La valeur de la case doit être connue avant le rendu des prix : on la
  // fixe pendant le rendu, ce qui est sans effet de bord visible (idempotent).
  if (evenement) definirValeurCase(evenement.valeur_case);

  useEffect(() => {
    if (evenement) appliquerTheme(evenement);
  }, [evenement]);

  function choisir(id) {
    ecrire(CLE_ACTIF, id);
    setActifId(id);
  }

  const valeur = {
    chargement,
    erreur,
    evenement,
    evenements: adhesions.map((a) => a.evenement),
    role: actif?.role ?? null,
    estProprietaire: actif?.role === 'proprietaire',
    choisir,
    recharger,
  };

  return <ContexteEvenement.Provider value={valeur}>{children}</ContexteEvenement.Provider>;
}

export function useEvenement() {
  return useContext(ContexteEvenement);
}

// Pages d'équipe : un événement actif est indispensable. Sans événement,
// on envoie le compte vers l'écran de bienvenue (créer ou rejoindre).
export function RouteEvenement({ children }) {
  const { chargement, evenement, erreur } = useEvenement();
  if (chargement) return <div className="ecran centre"><p>Chargement…</p></div>;
  if (erreur) {
    return (
      <div className="ecran centre">
        <p className="erreur">Lecture impossible : {erreur}</p>
        <button className="btn" onClick={() => window.location.reload()}>Réessayer</button>
      </div>
    );
  }
  if (!evenement) return <Navigate to="/bienvenue" replace />;
  return children;
}
