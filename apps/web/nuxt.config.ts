// https://nuxt.com/docs/api/configuration/nuxt-config

/**
 * SPA (ssr: false) : application privée derrière une connexion, sans besoin de SEO.
 * Le build produit des fichiers statiques servis directement par Caddy, qui route /api vers l'API :
 * même origine en prod, donc cookies SameSite=Strict sans CORS.
 */
const apiProxyTarget = process.env.NUXT_API_PROXY_TARGET ?? 'http://localhost:3001'

/**
 * Pose les réglages avant le premier rendu : une personne malvoyante ne doit pas voir passer la page
 * en petit texte le temps que l'app démarre. Script inline autorisé par son empreinte (scripts/csp.mjs).
 */
const applySavedPreferences = `try{var a=JSON.parse(localStorage.getItem('tj-preferences')).attributes;for(var k in a)document.documentElement.setAttribute(k,a[k])}catch(e){}`

export default defineNuxtConfig({
  compatibilityDate: '2026-10-01',
  ssr: false,
  devtools: { enabled: true },
  // Les polices de lecture ne sont téléchargées que si un réglage les utilise.
  css: [
    '@fontsource-variable/inter-tight/index.css',
    '@fontsource/atkinson-hyperlegible/400.css',
    '@fontsource/atkinson-hyperlegible/700.css',
    '@fontsource/opendyslexic/400.css',
    '@fontsource/opendyslexic/700.css',
    '~/assets/css/main.css',
    '~/assets/css/accessibility.css',
  ],
  typescript: { strict: true, typeCheck: false },
  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      title: 'Journal de trading',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'robots', content: 'noindex, nofollow' },
        { name: 'color-scheme', content: 'dark' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      script: [{ innerHTML: applySavedPreferences }],
    },
  },
  nitro: {
    // En dev uniquement : reproduit le routage /api de Caddy.
    devProxy: { '/api': { target: `${apiProxyTarget}/api`, changeOrigin: false } },
  },
})
