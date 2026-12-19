import { useEffect, useState } from 'react'

/**
 * Bandeau « Nouvelle version disponible · Mettre à jour » (19/12, Ren : dans toutes les applis, repris
 * d'Eventware).
 *
 * La version chargée est gravée dans index.html au build (plugin versionApp) ; /version.json donne la
 * version en ligne. On la relit toutes les 15 minutes, au retour sur l'appli et au retour du réseau.
 * Si elles diffèrent, le bandeau propose la mise à jour, sans jamais l'imposer : pas de rechargement
 * sous les doigts. « Plus tard » le cache une heure.
 *
 * « Mettre à jour » demande au service worker (s'il y en a un) d'aller chercher la nouvelle version,
 * attend qu'elle prenne la main, puis recharge la page.
 */
const INTERVALLE_MS = 15 * 60 * 1000
const PLUS_TARD_MS = 60 * 60 * 1000
const CLE_PLUS_TARD = 'version-app.plus-tard'

function versionChargee() {
  if (typeof document === 'undefined') return null
  const v = document.querySelector('meta[name="version-app"]')?.getAttribute('content')
  return v && v !== '__VERSION_APP__' ? v : null
}

/** La version en ligne, ou null (hors réseau, développement, fichier absent). */
async function versionEnLigne() {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return null
    const j = await r.json()
    return typeof j?.version === 'string' ? j.version : null
  } catch {
    return null
  }
}

const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** Fait prendre la main à la nouvelle version du service worker (s'il y en a un), puis recharge. */
export async function appliquerMiseAJour() {
  try {
    const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null
    const reg = sw ? await sw.getRegistration() : null
    if (reg) {
      await Promise.race([reg.update().catch(() => {}), attendre(5000)])
      const neuf = reg.waiting || reg.installing
      if (neuf && sw.controller) {
        const priseEnMain = new Promise((ok) => sw.addEventListener('controllerchange', ok, { once: true }))
        neuf.postMessage({ type: 'SKIP_WAITING' })
        await Promise.race([priseEnMain, attendre(10000)])
      }
    }
  } catch {
    /* sans service worker : on recharge simplement */
  }
  window.location.reload()
}

function remisAPlusTard() {
  try {
    return Number(sessionStorage.getItem(CLE_PLUS_TARD) ?? 0) > Date.now()
  } catch {
    return false
  }
}

export default function MiseAJour() {
  const [disponible, setDisponible] = useState(false)
  const [cache, setCache] = useState(remisAPlusTard)
  const [enCours, setEnCours] = useState(false)

  useEffect(() => {
    const chargee = versionChargee()
    if (!chargee) return undefined
    let vivant = true
    async function verifier() {
      if (document.visibilityState === 'hidden') return
      const enLigne = await versionEnLigne()
      if (!vivant) return
      if (enLigne && enLigne !== chargee) setDisponible(true)
      if (!remisAPlusTard()) setCache(false)
    }
    verifier()
    const minuterie = setInterval(verifier, INTERVALLE_MS)
    const auRetour = () => {
      if (document.visibilityState === 'visible') verifier()
    }
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener('online', verifier)
    return () => {
      vivant = false
      clearInterval(minuterie)
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener('online', verifier)
    }
  }, [])

  if (!disponible || cache) return null
  return (
    <div className="maj-bandeau" role="status">
      <span>Nouvelle version de Commande bar disponible.</span>
      <button
        type="button"
        className="maj-bouton"
        disabled={enCours}
        onClick={() => {
          setEnCours(true)
          appliquerMiseAJour()
        }}
      >
        {enCours ? 'Mise à jour…' : 'Mettre à jour'}
      </button>
      <button
        type="button"
        className="maj-bouton maj-plus-tard"
        onClick={() => {
          try {
            sessionStorage.setItem(CLE_PLUS_TARD, String(Date.now() + PLUS_TARD_MS))
          } catch {
            /* rien */
          }
          setCache(true)
        }}
      >
        Plus tard
      </button>
    </div>
  )
}
