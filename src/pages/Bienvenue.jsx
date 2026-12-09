import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useEvenement } from '../lib/evenement';

// Premier écran d'un compte sans événement : créer le sien, ou rejoindre
// l'équipe d'un événement existant avec le code qu'on lui a transmis.
export default function Bienvenue() {
  const { chargement, evenement, recharger, choisir } = useEvenement();
  const navigate = useNavigate();
  const [mode, setMode] = useState('creer');
  const [nom, setNom] = useState('');
  const [codeInscription, setCodeInscription] = useState('');
  const [codeEquipe, setCodeEquipe] = useState('');
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  if (chargement) return <div className="ecran centre"><p>Chargement…</p></div>;
  if (evenement) return <Navigate to="/" replace />;

  async function creer(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    const { data, error } = await supabase.rpc('bar_creer_evenement', {
      p_nom: nom.trim(),
      p_code: codeInscription.trim() || null,
    });
    if (error) {
      setErreur(
        error.message.includes("Code d'inscription")
          ? "Code d'accès incorrect. Demande-le à la personne qui t'a invité."
          : error.message.includes('Limite')
            ? 'Tu as atteint le nombre maximum d\'événements pour ce compte.'
            : "Création impossible : " + error.message
      );
      setEnvoi(false);
      return;
    }
    choisir(data.id);
    await recharger();
    // On commence par l'apparence : c'est ce que le client veut voir en premier
    navigate('/admin?onglet=apparence', { replace: true });
  }

  async function rejoindre(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    const { data, error } = await supabase.rpc('bar_rejoindre_evenement', {
      p_code: codeEquipe,
    });
    if (error) {
      setErreur(
        error.message.includes('inconnu')
          ? "Ce code d'équipe n'existe pas. Vérifie-le avec le responsable de l'événement."
          : 'Impossible de rejoindre : ' + error.message
      );
      setEnvoi(false);
      return;
    }
    choisir(data.id);
    await recharger();
    navigate('/', { replace: true });
  }

  return (
    <div className="ecran centre">
      <div className="confirmation large">
        <h1>Bienvenue</h1>
        <p className="table-rappel">Que veux-tu faire ?</p>

        <nav className="onglets onglets-centres">
          <button
            type="button"
            className={'onglet' + (mode === 'creer' ? ' actif' : '')}
            onClick={() => { setMode('creer'); setErreur(null); }}
          >
            Créer mon événement
          </button>
          <button
            type="button"
            className={'onglet' + (mode === 'rejoindre' ? ' actif' : '')}
            onClick={() => { setMode('rejoindre'); setErreur(null); }}
          >
            Rejoindre une équipe
          </button>
        </nav>

        {mode === 'creer' ? (
          <form onSubmit={creer}>
            <input
              className="champ"
              placeholder="Nom de l'événement"
              maxLength={80}
              value={nom}
              onChange={(e) => setNom(e.target.value)}
            />
            <input
              className="champ"
              placeholder="Code d'accès (si on t'en a donné un)"
              autoCapitalize="off"
              autoCorrect="off"
              value={codeInscription}
              onChange={(e) => setCodeInscription(e.target.value)}
            />
            <p className="aide-mini">
              Tu ajouteras ensuite ton logo, tes couleurs, ta carte et tes tables.
            </p>
            {erreur && <p className="erreur">{erreur}</p>}
            <button className="btn" type="submit" disabled={envoi || !nom.trim()}>
              {envoi ? 'Création…' : "Créer l'événement"}
            </button>
          </form>
        ) : (
          <form onSubmit={rejoindre}>
            <input
              className="champ"
              placeholder="Code d'équipe"
              autoCapitalize="characters"
              autoCorrect="off"
              value={codeEquipe}
              onChange={(e) => setCodeEquipe(e.target.value)}
            />
            <p className="aide-mini">
              Le responsable de l'événement trouve ce code dans Administration → Équipe.
            </p>
            {erreur && <p className="erreur">{erreur}</p>}
            <button className="btn" type="submit" disabled={envoi || !codeEquipe.trim()}>
              {envoi ? 'Vérification…' : "Rejoindre l'équipe"}
            </button>
          </form>
        )}

        <button
          className="lien-discret bouton-lien"
          type="button"
          onClick={async () => { await supabase.auth.signOut(); navigate('/', { replace: true }); }}
        >
          Se déconnecter
        </button>
      </div>
    </div>
  );
}
