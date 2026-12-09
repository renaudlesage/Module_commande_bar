// Identité de l'événement : le logo s'il y en a un, sinon le nom en titre.
// Le nom sert toujours d'alternative textuelle.
export default function Marque({ evenement, className = '' }) {
  if (!evenement) return null;
  if (evenement.logo_url) {
    return <img className={'logo-evenement ' + className} src={evenement.logo_url} alt={evenement.nom} />;
  }
  return <p className={'nom-evenement ' + className}>{evenement.nom}</p>;
}

export function BandeauEvenement({ evenement }) {
  if (!evenement?.sous_titre) return null;
  return <span className="bandeau-event">{evenement.sous_titre}</span>;
}
