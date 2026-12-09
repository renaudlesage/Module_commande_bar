import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useRecuperation, useSession } from '../lib/auth';
import { LONGUEUR_MIN_MDP } from './Inscription';

// Étape 1 : demander le lien
export function MotDePasseOublie() {
  const [email, setEmail] = useState('');
  const [envoye, setEnvoye] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);

  async function envoyer(e) {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + '/nouveau-mot-de-passe',
    });
    setEnvoi(false);
    // Même réponse que l'adresse existe ou non : on ne révèle pas quels
    // comptes existent. Seule une vraie panne (réseau, quota) est signalée.
    if (error && /rate|limit|network|fetch/i.test(error.message)) {
      setErreur('Trop de demandes ou réseau indisponible. Réessaie dans quelques minutes.');
      return;
    }
    setEnvoye(true);
  }

  if (envoye) {
    return (
      <div className="ecran centre">
        <div className="confirmation">
          <h1>Lien envoyé</h1>
          <p className="consigne">
            Si un compte existe pour <strong>{email.trim()}</strong>, un message
            avec un lien de réinitialisation vient de partir.
          </p>
          <Link className="btn secondaire" to="/connexion">Retour à la connexion</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ecran centre">
      <form className="confirmation" onSubmit={envoyer}>
        <h1>Mot de passe oublié</h1>
        <p className="table-rappel">On t'envoie un lien pour en choisir un nouveau.</p>
        <input
          className="champ"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="off"
          placeholder="Adresse e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {erreur && <p className="erreur">{erreur}</p>}
        <button className="btn" type="submit" disabled={envoi || !email}>
          {envoi ? 'Envoi…' : 'Envoyer le lien'}
        </button>
        <p className="liens-compte">
          <Link className="lien-discret" to="/connexion">Retour</Link>
        </p>
      </form>
    </div>
  );
}

// Étape 2 : le lien du mail ouvre cette page avec une session de récupération
export function NouveauMotDePasse() {
  const session = useSession();
  const { finRecuperation } = useRecuperation();
  const [motDePasse, setMotDePasse] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const navigate = useNavigate();

  async function changer(e) {
    e.preventDefault();
    setErreur(null);
    if (motDePasse.length < LONGUEUR_MIN_MDP) {
      setErreur(`Le mot de passe doit faire au moins ${LONGUEUR_MIN_MDP} caractères.`);
      return;
    }
    if (motDePasse !== confirmation) {
      setErreur('Les deux mots de passe ne sont pas identiques.');
      return;
    }
    setEnvoi(true);
    const { error } = await supabase.auth.updateUser({ password: motDePasse });
    setEnvoi(false);
    if (error) {
      setErreur('Changement refusé : ' + error.message);
      return;
    }
    finRecuperation();
    navigate('/', { replace: true });
  }

  if (session === undefined) {
    return <div className="ecran centre"><p>Vérification du lien…</p></div>;
  }

  if (session === null) {
    return (
      <div className="ecran centre">
        <div className="confirmation">
          <h1>Lien expiré</h1>
          <p className="consigne">Ce lien n'est plus valable. Demande-en un nouveau.</p>
          <Link className="btn" to="/mot-de-passe-oublie">Nouveau lien</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ecran centre">
      <form className="confirmation" onSubmit={changer}>
        <h1>Nouveau mot de passe</h1>
        <input
          className="champ"
          type="password"
          autoComplete="new-password"
          placeholder={`Mot de passe (${LONGUEUR_MIN_MDP} caractères minimum)`}
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
        <input
          className="champ"
          type="password"
          autoComplete="new-password"
          placeholder="Confirmer le mot de passe"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
        />
        {erreur && <p className="erreur">{erreur}</p>}
        <button className="btn" type="submit" disabled={envoi || !motDePasse || !confirmation}>
          {envoi ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>
    </div>
  );
}
