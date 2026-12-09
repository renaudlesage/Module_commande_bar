import { supabase } from './supabase';
import { proposerCouleurs } from './couleurs';

const TYPES_ACCEPTES = ['image/png', 'image/jpeg', 'image/webp'];
export const TAILLE_MAX_FICHIER = 15 * 1024 * 1024; // avant réduction

function chargerImage(source) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image illisible.'));
    img.src = source;
  });
}

// Réduit l'image à `largeurMax` et la ré-encode. Un visuel de téléphone
// pèse 5 à 10 Mo : inutile de le servir tel quel à chaque client qui scanne.
// Le PNG est conservé tel quel (transparence des logos), le reste en JPEG.
export async function preparerImage(fichier, largeurMax) {
  if (!TYPES_ACCEPTES.includes(fichier.type)) {
    throw new Error('Format non pris en charge : utilise un PNG, JPEG ou WebP.');
  }
  if (fichier.size > TAILLE_MAX_FICHIER) {
    throw new Error('Fichier trop lourd (15 Mo maximum).');
  }

  const url = URL.createObjectURL(fichier);
  try {
    const img = await chargerImage(url);
    const echelle = Math.min(1, largeurMax / img.naturalWidth);
    const largeur = Math.max(1, Math.round(img.naturalWidth * echelle));
    const hauteur = Math.max(1, Math.round(img.naturalHeight * echelle));

    const canevas = document.createElement('canvas');
    canevas.width = largeur;
    canevas.height = hauteur;
    canevas.getContext('2d').drawImage(img, 0, 0, largeur, hauteur);

    const garderPng = fichier.type === 'image/png' || fichier.type === 'image/webp';
    const type = garderPng ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((res) => canevas.toBlob(res, type, 0.88));
    if (!blob) throw new Error("Conversion de l'image impossible.");
    return { blob, type, extension: garderPng ? 'png' : 'jpg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Couleurs suggérées à partir d'un fichier local ou d'une URL de l'événement.
export async function couleursDepuis(source) {
  let url = source;
  let aLiberer = null;
  if (source instanceof Blob) url = aLiberer = URL.createObjectURL(source);
  try {
    const img = await chargerImage(url);
    const cote = 96;
    const echelle = Math.min(1, cote / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * echelle));
    const h = Math.max(1, Math.round(img.naturalHeight * echelle));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return proposerCouleurs(ctx.getImageData(0, 0, w, h).data);
  } finally {
    if (aLiberer) URL.revokeObjectURL(aLiberer);
  }
}

// Envoie le visuel dans le dossier de l'événement (réservé aux propriétaires
// par la politique de stockage) et renvoie son URL publique. Le nom change à
// chaque envoi : pas de cache périmé chez les clients, pas d'upsert.
export async function televerserVisuel(evenementId, role, { blob, type, extension }) {
  const chemin = `${evenementId}/${role}-${Date.now()}.${extension}`;
  const { error } = await supabase.storage
    .from('bar-visuels')
    .upload(chemin, blob, { contentType: type, cacheControl: '31536000' });
  if (error) throw new Error("Envoi impossible : " + error.message);
  return supabase.storage.from('bar-visuels').getPublicUrl(chemin).data.publicUrl;
}

// Supprime l'ancien fichier une fois le nouveau en place. Un échec ici est
// sans conséquence (fichier orphelin), on ne le remonte pas.
export async function supprimerVisuel(url) {
  const marque = '/object/public/bar-visuels/';
  const i = url?.indexOf(marque) ?? -1;
  if (i < 0) return;
  await supabase.storage.from('bar-visuels').remove([decodeURIComponent(url.slice(i + marque.length))]);
}
