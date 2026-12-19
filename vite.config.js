import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { versionApp } from './versionApp.js';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  server: { host: true },
  plugins: [
    react(), versionApp(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'apple-touch-icon.png',
        'favicon-32.png',
        'logo-bucolique.png', // logo de l'événement historique, référencé en base
        'modele-carte.csv',
      ],
      manifest: {
        // Manifeste commun à tous les événements : le nom et l'icône de l'app
        // installée sont ceux de la plateforme. La couleur de la barre d'état,
        // elle, suit l'événement (voir appliquerTheme).
        name: 'Commande bar',
        short_name: 'Commande bar',
        description: 'Commande de boissons par QR code pour vos événements',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // Pas de verrou d'orientation : l'écran bar à trois colonnes
        // est fait pour le paysage sur tablette, le formulaire client
        // pour le portrait sur téléphone.
        orientation: 'any',
        background_color: '#2B2F4A',
        theme_color: '#2B2F4A',
        icons: [
          { src: '/icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icone-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icone-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          { name: 'Écran bar', url: '/bar' },
          { name: 'Écran service', url: '/service' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,svg,woff2}'],
        navigateFallback: '/index.html',
        // Les appels Supabase ne doivent JAMAIS être servis depuis le cache :
        // une commande ou un statut périmé au bar ferait plus de dégâts
        // qu'une erreur réseau visible.
        navigateFallbackDenylist: [/^\/rest\//, /^\/auth\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co'),
            handler: 'NetworkOnly',
          },
        ],
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
});
