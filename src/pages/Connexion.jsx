import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function Connexion() {
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const destination = location.state?.from || '/';

  async function connecter(e) {
    e?.preventDefault();
    setEnvoi(true);
    setErreur(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: motDePasse,
    });
    if (error) {
      setErreur(
        /confirm/i.test(error.message)
          ? "Adresse e-mail pas encore confirmée : ouvre le message reçu à l'inscription."
          : 'E-mail ou mot de passe incorrect.'
      );
      setEnvoi(false);
      return;
    }
    navigate(destination, { replace: true });
  }

  return (
    <div className="ecran centre">
      <form className="confirmation" onSubmit={connecter}>
        <h1>Connexion</h1>
        <p className="table-rappel">Espace réservé à l'équipe</p>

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
          autoComplete="current-password"
          placeholder="Mot de passe"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />

        {erreur && <p className="erreur">{erreur}</p>}

        <button className="btn" type="submit" disabled={envoi || !email || !motDePasse}>
          {envoi ? 'Connexion…' : 'Se connecter'}
        </button>

        <p className="liens-compte">
          <Link className="lien-discret" to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
          <Link className="lien-discret" to="/inscription">Créer un compte</Link>
        </p>
      </form>
    </div>
  );
}
