import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { supabase } from './supabase';

// undefined = lecture en cours, null = déconnecté, objet = session ouverte
const ContexteSession = createContext(undefined);

export function FournisseurSession({ children }) {
  const [session, setSession] = useState(undefined);
  // Vrai quand l'utilisateur arrive depuis un lien « mot de passe oublié »
  const [recuperation, setRecuperation] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((evenement, s) => {
      setSession(s);
      if (evenement === 'PASSWORD_RECOVERY') setRecuperation(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <ContexteSession.Provider value={{ session, recuperation, finRecuperation: () => setRecuperation(false) }}>
      {children}
    </ContexteSession.Provider>
  );
}

export function useSession() {
  return useContext(ContexteSession).session;
}

export function useRecuperation() {
  const { recuperation, finRecuperation } = useContext(ContexteSession);
  return { recuperation, finRecuperation };
}

// Réservé aux comptes connectés. La destination est mémorisée pour y revenir
// après la connexion.
export function RouteProtegee({ children }) {
  const session = useSession();
  const location = useLocation();
  if (session === undefined) {
    return <div className="ecran centre"><p>Vérification…</p></div>;
  }
  if (session === null) {
    return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  }
  return children;
}
