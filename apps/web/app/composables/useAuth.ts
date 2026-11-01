import type { PublicUser } from '@tj/shared'

/**
 * État d'authentification partagé par toute l'app.
 * `checked` évite de rappeler /me à chaque navigation une fois la session connue.
 */
export function useAuth() {
  const user = useState<PublicUser | null>('auth:user', () => null)
  const checked = useState<boolean>('auth:checked', () => false)

  async function refresh(): Promise<PublicUser | null> {
    try {
      const response = await api<{ user: PublicUser }>('/auth/me')
      user.value = response.user
    } catch (error) {
      if (!isUnauthorized(error)) throw error
      user.value = null
    } finally {
      checked.value = true
    }
    return user.value
  }

  async function login(email: string, password: string): Promise<void> {
    const response = await api<{ user: PublicUser }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    user.value = response.user
    checked.value = true
  }

  async function logout(): Promise<void> {
    try {
      await api('/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
      await navigateTo('/login')
    }
  }

  /** Compte renvoyé par une route du profil : l'en-tête et la page suivent sans rappeler /me. */
  function setUser(next: PublicUser): void {
    user.value = next
  }

  return { user: readonly(user), checked: readonly(checked), refresh, login, logout, setUser }
}
