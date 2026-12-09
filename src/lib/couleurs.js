// Moteur de thème : à partir de trois couleurs de base (fond, accent, texte),
// dérive toute la palette de l'app et garantit un contraste lisible.
// Fonctions pures, sans dépendance : testables hors navigateur.

/* ------------------------------------------------------------------ */
/* Conversions                                                         */
/* ------------------------------------------------------------------ */

const HEX = /^#[0-9a-f]{6}$/i;

export function hexValide(h) {
  return typeof h === 'string' && HEX.test(h.trim());
}

function versRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function versHex([r, g, b]) {
  const c = (x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

export function rgbVersHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

export function hslVersHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return versHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

/* ------------------------------------------------------------------ */
/* Contraste (WCAG 2.x)                                                */
/* ------------------------------------------------------------------ */

function luminance(hex) {
  const [r, g, b] = versRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function melanger(a, b, t) {
  const [ra, ga, ba] = versRgb(a);
  const [rb, gb, bb] = versRgb(b);
  return versHex([ra + (rb - ra) * t, ga + (gb - ga) * t, ba + (bb - ba) * t]);
}

// Éclaircit ou assombrit `couleur` jusqu'à atteindre le contraste voulu
// contre `fond`, en gardant sa teinte. Ne bouge pas si elle est déjà bonne.
function atteindreContraste(couleur, fond, minimum) {
  if (contraste(couleur, fond) >= minimum) return couleur;
  const versBlanc = contraste('#ffffff', fond) >= contraste('#000000', fond);
  const cible = versBlanc ? '#ffffff' : '#000000';
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const essai = melanger(couleur, cible, t);
    if (contraste(essai, fond) >= minimum) return essai;
  }
  return cible;
}

// Première couleur de la liste qui passe le seuil (l'ordre exprime la
// préférence : teintes de la marque d'abord, noir/blanc en dernier recours).
function premierLisible(sur, candidats) {
  for (const seuil of [7, 4.5]) {
    const ok = candidats.find((c) => contraste(c, sur) >= seuil);
    if (ok) return ok;
  }
  return candidats.reduce((m, c) => (contraste(c, sur) > contraste(m, sur) ? c : m));
}

// Décale la luminosité en gardant la teinte : les surfaces restent dans la
// couleur du fond au lieu de virer au gris, ce qui arrive en mélangeant
// simplement avec la couleur du texte.
function decaler(hex, delta) {
  const [h, s, l] = rgbVersHsl(versRgb(hex));
  return hslVersHex(h, Math.min(1, s * 1.05), Math.max(0, Math.min(1, l + delta)));
}

/* ------------------------------------------------------------------ */
/* Thème                                                               */
/* ------------------------------------------------------------------ */

export const COULEURS_PAR_DEFAUT = {
  fond: '#2B2F4A',
  accent: '#7DD3B0',
  texte: '#F4F1E6',
};

function nettoyer(c, defaut) {
  return hexValide(c) ? c.trim().toLowerCase() : defaut;
}

// Renvoie les variables CSS, les couleurs effectivement retenues, et si
// quelque chose a dû être corrigé pour rester lisible.
export function deriverTheme(base = {}) {
  const fond = nettoyer(base.fond, COULEURS_PAR_DEFAUT.fond);
  const accentDemande = nettoyer(base.accent, COULEURS_PAR_DEFAUT.accent);
  const texteDemande = nettoyer(base.texte, COULEURS_PAR_DEFAUT.texte);

  const sombre = contraste('#ffffff', fond) >= contraste('#000000', fond);

  const texte = atteindreContraste(texteDemande, fond, 7);
  const accent = atteindreContraste(accentDemande, fond, 4.5);

  const sens = sombre ? 1 : -1;
  const carte = decaler(fond, 0.07 * sens);
  const carteActif = decaler(fond, 0.15 * sens);
  const trait = decaler(fond, 0.23 * sens);
  const texteDoux = atteindreContraste(melanger(texte, trait, 0.4), carteActif, 4.5);

  const surAccent = premierLisible(accent, [
    decaler(fond, -0.1 * sens), fond, texte, '#101010', '#ffffff',
  ]);
  const danger = atteindreContraste(sombre ? '#f0846f' : '#b3341f', carte, 4.5);

  // Couleur de marque pour ce qui s'imprime sur fond blanc (fiches QR)
  const impression = atteindreContraste(sombre ? fond : accentDemande, '#ffffff', 4.5);

  return {
    vars: {
      '--fond': fond,
      '--carte': carte,
      '--carte-actif': carteActif,
      '--trait': trait,
      '--texte': texte,
      '--texte-doux': texteDoux,
      '--accent': accent,
      '--sur-accent': surAccent,
      '--danger': danger,
      '--marque-impression': impression,
    },
    couleurs: { fond, accent, texte },
    sombre,
    corrige: texte !== texteDemande || accent !== accentDemande,
  };
}

/* ------------------------------------------------------------------ */
/* Palette suggérée à partir d'une image                               */
/* ------------------------------------------------------------------ */

// `pixels` : Uint8ClampedArray RGBA (ex. getImageData sur une miniature).
// On ne cherche pas la « vraie » palette, seulement un fond sombre et un
// accent vif cohérents avec l'image ; deriverTheme s'occupe de la lisibilité.
export function proposerCouleurs(pixels) {
  const seaux = new Map();
  let total = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue; // transparent
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const [, s, l] = rgbVersHsl(rgb);
    if (l > 0.93 && s < 0.2) continue; // blanc du papier
    const cle = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
    const seau = seaux.get(cle) || { n: 0, r: 0, g: 0, b: 0 };
    seau.n++; seau.r += rgb[0]; seau.g += rgb[1]; seau.b += rgb[2];
    seaux.set(cle, seau);
    total++;
  }

  if (total < 20) return { ...COULEURS_PAR_DEFAUT };

  const liste = [...seaux.values()].map((x) => {
    const hsl = rgbVersHsl([x.r / x.n, x.g / x.n, x.b / x.n]);
    return { n: x.n, h: hsl[0], s: hsl[1], l: hsl[2] };
  });

  const colores = liste.filter((c) => c.s > 0.2 && c.l > 0.1 && c.l < 0.95);
  if (colores.length === 0) return { ...COULEURS_PAR_DEFAUT }; // image en niveaux de gris

  // Teinte dominante, pondérée par la surface
  const dominante = colores.reduce((m, c) => (c.n > m.n ? c : m));

  // Accent : vif et clair, de préférence très présent
  const candidats = colores.filter((c) => c.l >= 0.4 && c.l <= 0.85 && c.s >= 0.3);
  const accentSource = candidats.length
    ? candidats.reduce((m, c) => (c.n * (0.3 + c.s) ** 2 > m.n * (0.3 + m.s) ** 2 ? c : m))
    : dominante;

  const fond = hslVersHex(
    dominante.h,
    Math.max(0.25, Math.min(0.55, dominante.s * 0.7)),
    0.2
  );
  const accent = hslVersHex(
    accentSource.h,
    Math.max(0.4, Math.min(0.85, accentSource.s)),
    Math.max(0.58, Math.min(0.78, accentSource.l))
  );
  const texte = hslVersHex(dominante.h, 0.22, 0.93);

  return { fond, accent, texte };
}
