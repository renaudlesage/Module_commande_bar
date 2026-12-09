import { BrowserRouter, Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import Commande from './pages/Commande';
import Connexion from './pages/Connexion';
import Inscription from './pages/Inscription';
import { MotDePasseOublie, NouveauMotDePasse } from './pages/MotDePasse';
import Bienvenue from './pages/Bienvenue';
import Bar from './pages/Bar';
import Service from './pages/Service';
import Admin from './pages/Admin';
import AdminQR from './pages/AdminQR';
import Recap from './pages/Recap';
import { FournisseurSession, RouteProtegee, useSession } from './lib/auth';
import { FournisseurEvenement, RouteEvenement, useEvenement, reinitialiserTheme } from './lib/evenement';
import { supabase } from './lib/supabase';
import InviteInstallation from './composants/InviteInstallation';
import Marque, { BandeauEvenement } from './composants/Marque';
import './styles.css';

// Page publique de la plateforme : ni marque d'un client, ni données.
function Presentation() {
  return (
    <div className="ecran centre">
      <h1 className="titre-plateforme">Commande bar</h1>
      <p className="sous-titre">
        Tes clients commandent en scannant le QR code de leur table.
        Ton équipe prépare et sert, en temps réel.
      </p>
      <nav className="menu-postes">
        <Link className="btn" to="/connexion">Se connecter</Link>
        <Link className="btn secondaire" to="/inscription">Créer un compte</Link>
      </nav>
    </div>
  );
}

function Accueil() {
  const session = useSession();
  const { chargement, evenement, evenements, choisir } = useEvenement();
  const navigate = useNavigate();

  if (session === undefined || (session && chargement)) {
    return <div className="ecran centre"><p>Chargement…</p></div>;
  }
  if (!session) return <Presentation />;
  if (!evenement) return <Navigate to="/bienvenue" replace />;

  async function deconnecter() {
    await supabase.auth.signOut();
    reinitialiserTheme();
    navigate('/', { replace: true });
  }

  return (
    <div className="ecran centre">
      <Marque evenement={evenement} />
      <BandeauEvenement evenement={evenement} />
      <p className="sous-titre">
        Les clients commandent en scannant le QR code de leur table.
      </p>

      {evenements.length > 1 && (
        <label className="choix-evenement">
          Événement
          <select
            className="champ"
            value={evenement.id}
            onChange={(e) => choisir(e.target.value)}
          >
            {evenements.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
          </select>
        </label>
      )}

      <nav className="menu-postes">
        <Link className="btn" to="/bar">Écran bar</Link>
        <Link className="btn secondaire" to="/service">Écran service</Link>
        <Link className="btn secondaire" to="/admin">Administration</Link>
        <Link className="btn secondaire" to="/admin/recap">Récapitulatif</Link>
      </nav>

      <InviteInstallation />
      {evenement.pied && <p className="pied-event">{evenement.pied}</p>}
      <button className="lien-discret bouton-lien" onClick={deconnecter}>Se déconnecter</button>
    </div>
  );
}

function Equipe({ children }) {
  return (
    <RouteProtegee>
      <RouteEvenement>{children}</RouteEvenement>
    </RouteProtegee>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <FournisseurSession>
        <FournisseurEvenement>
          <Routes>
            <Route path="/" element={<Accueil />} />
            <Route path="/c/:token" element={<Commande />} />
            <Route path="/connexion" element={<Connexion />} />
            <Route path="/inscription" element={<Inscription />} />
            <Route path="/mot-de-passe-oublie" element={<MotDePasseOublie />} />
            <Route path="/nouveau-mot-de-passe" element={<NouveauMotDePasse />} />
            <Route path="/bienvenue" element={<RouteProtegee><Bienvenue /></RouteProtegee>} />
            <Route path="/bar" element={<Equipe><Bar /></Equipe>} />
            <Route path="/service" element={<Equipe><Service /></Equipe>} />
            <Route path="/admin" element={<Equipe><Admin /></Equipe>} />
            <Route path="/admin/qr" element={<Equipe><AdminQR /></Equipe>} />
            <Route path="/admin/recap" element={<Equipe><Recap /></Equipe>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </FournisseurEvenement>
      </FournisseurSession>
    </BrowserRouter>
  );
}
