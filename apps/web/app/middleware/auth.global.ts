/**
 * Garde globale : toute page est privée sauf celles marquées `definePageMeta({ public: true })`.
 * Privé par défaut = une nouvelle page oubliée ne peut pas fuiter.
 */
declare module '#app' {
  interface PageMeta {
    public?: boolean
  }
}

export default defineNuxtRouteMiddleware(async (to) => {
  const { user, checked, refresh } = useAuth()

  if (!checked.value) {
    try {
      await refresh()
    } catch {
      // API injoignable : on laisse la page s'afficher, elle montrera l'erreur à son premier appel.
      return
    }
  }

  if (to.meta.public) {
    if (user.value && to.path === '/login') return navigateTo('/')
    return
  }

  if (!user.value) {
    return navigateTo({
      path: '/login',
      query: to.fullPath === '/' ? {} : { redirect: to.fullPath },
    })
  }
})
