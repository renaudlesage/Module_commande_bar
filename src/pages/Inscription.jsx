import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export const LONGUEUR_MIN_MDP = 8;

export default function Inscription() {
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [mailEnvoye, setMailEnvoye] = useState(false);
  const navigate = useNavigate();

  async function creer(e) {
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
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password: motDePasse,
      options: { emailRedirectTo: window.location.origin + '/bienvenue' },
    });
    setEnvoi(false);

    if (error) {
      setErreur(
        /already|registered/i.test(error.message)
          ? 'Un compte existe déjà avec cette adresse. Connecte-toi plutôt.'
          : error.code === 'signup_disabled' || /signups? not allowed/i.test(error.message)
            ? "Les inscriptions sont fermées pour le moment. Contacte l'organisateur de la plateforme."
          : /password/i.test(error.message)
            ? 'Mot de passe refusé : ' + error.message
            : "Création impossible pour l'instant. Réessaie dans un instant."
      );
      return;
    }

    // Avec la confirmation par e-mail activée, une adresse déjà utilisée ne
    // renvoie pas d'erreur mais un utilisateur sans identité.
    if (data.user && data.user.identities?.length === 0) {
      setErreur('Un compte existe déjà avec cette adresse. Connecte-toi plutôt.');
      return;
    }

    if (data.session) navigate('/bienvenue', { replace: true });
    else setMailEnvoye(true); // confirmation par e-mail exigée par le projet
  }

  if (mailEnvoye) {
    return (
      <div className="ecran centre">
        <div className="confirmation">
          <h1>Vérifie ta boîte mail</h1>
          <p className="consigne">
            Un message de confirmation vient de partir à <strong>{email.trim()}</strong>.
            Clique sur le lien qu'il contient, puis reviens te connecter.
          </p>
          <Link className="btn" to="/connexion">Aller à la connexion</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ecran centre">
      <form className="confirmation" onSubmit={creer}>
        <h1>Créer un compte</h1>
        <p className="table-rappel">
          Tu pourras ensuite créer ton événement, ou rejoindre celui d'une équipe.
        </p>

        <input
          className="champ"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="Adresse e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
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

        <button className="btn" type="submit" disabled={envoi || !email || !motDePasse || !confirmation}>
          {envoi ? 'Création…' : 'Créer mon compte'}
        </button>

        <p className="liens-compte">
          <Link className="lien-discret" to="/connexion">J'ai déjà un compte</Link>
        </p>
      </form>
    </div>
  );
}
