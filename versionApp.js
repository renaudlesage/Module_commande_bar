import { createHash } from 'node:crypto'

/**
 * Plugin Vite « version de l'appli » (19/12, Ren : un bouton « Mettre à jour » dans toutes les applis,
 * repris d'Eventware).
 *
 * À chaque construction :
 *   — la version est l'empreinte des fichiers construits : elle ne change que si l'appli a vraiment changé
 *     (un déploiement qui ne touche pas cette appli ne propose pas de mise à jour) ;
 *   — elle est gravée dans index.html (<meta name="version-app">) : c'est la version chargée ;
 *   — elle est publiée dans /version.json : c'est la version en ligne, que le bandeau relit.
 */
export function versionApp() {
  return {
    name: 'version-app',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { name: 'version-app', content: '__VERSION_APP__' }, injectTo: 'head' }]
    },
    generateBundle(_options, bundle) {
      const empreinte = createHash('sha256')
      for (const nom of Object.keys(bundle).sort()) {
        if (nom.endsWith('.html') || nom.endsWith('.map') || nom === 'version.json') continue
        const f = bundle[nom]
        empreinte.update(nom).update(f.type === 'chunk' ? f.code : f.source)
      }
      const version = empreinte.digest('hex').slice(0, 12)
      for (const f of Object.values(bundle)) {
        if (f.type === 'asset' && f.fileName.endsWith('.html')) {
          f.source = String(f.source).replace('__VERSION_APP__', version)
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version, construit_le: new Date().toISOString() }),
      })
    },
  }
}
