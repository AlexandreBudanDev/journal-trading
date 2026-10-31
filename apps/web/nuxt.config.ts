// https://nuxt.com/docs/api/configuration/nuxt-config

/**
 * SPA (ssr: false) : application privée derrière une connexion, sans besoin de SEO.
 * Le build produit des fichiers statiques servis directement par Caddy, qui route /api vers l'API :
 * même origine en prod, donc cookies SameSite=Strict sans CORS.
 */
const apiProxyTarget = process.env.NUXT_API_PROXY_TARGET ?? 'http://localhost:3001'

export default defineNuxtConfig({
  compatibilityDate: '2026-10-01',
  ssr: false,
  devtools: { enabled: true },
  css: ['@fontsource-variable/plus-jakarta-sans/index.css', '~/assets/css/main.css'],
  typescript: { strict: true, typeCheck: false },
  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      title: 'Journal de trading',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'robots', content: 'noindex, nofollow' },
        { name: 'color-scheme', content: 'light' },
      ],
    },
  },
  nitro: {
    // En dev uniquement : reproduit le routage /api de Caddy.
    devProxy: { '/api': { target: `${apiProxyTarget}/api`, changeOrigin: false } },
  },
})
