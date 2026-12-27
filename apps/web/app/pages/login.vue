<script setup lang="ts">
definePageMeta({ public: true, layout: 'blank' })
useHead({ title: 'Connexion · Journal de trading' })

const route = useRoute()
const { login } = useAuth()

const email = ref('')
const password = ref('')
const pending = ref(false)
const errorMessage = ref<string | null>(null)

async function onSubmit(): Promise<void> {
  pending.value = true
  errorMessage.value = null
  try {
    await login(email.value, password.value)
    await navigateTo(safeRedirectPath(route.query.redirect))
  } catch (error) {
    errorMessage.value = apiErrorMessage(error, 'Connexion impossible.')
    password.value = ''
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="page">
    <form class="card login" novalidate @submit.prevent="onSubmit">
      <div>
        <h1>Journal<span>.</span></h1>
        <p class="subtitle">Connecte-toi pour accéder à ton journal.</p>
      </div>

      <p v-if="errorMessage" class="alert-error" role="alert">{{ errorMessage }}</p>

      <div class="field">
        <label for="email">E-mail</label>
        <input
          id="email"
          v-model="email"
          class="input"
          type="email"
          autocomplete="username"
          required
          autofocus
        />
      </div>
      <div class="field">
        <label for="password">Mot de passe</label>
        <input
          id="password"
          v-model="password"
          class="input"
          type="password"
          autocomplete="current-password"
          required
        />
      </div>

      <button class="btn btn-primary" type="submit" :disabled="pending || !email || !password">
        {{ pending ? 'Connexion…' : 'Se connecter' }}
      </button>
    </form>
    <!-- Licence de Lightweight Charts : mention et lien sur une page accessible à tous. -->
    <p class="credits">
      Graphiques : TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.
      <a href="https://www.tradingview.com/" rel="noopener noreferrer">tradingview.com</a>
    </p>
  </div>
</template>

<style scoped>
.page {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  align-content: center;
  gap: var(--space-4);
  padding: var(--space-4);
}
.login {
  width: 100%;
  max-width: 25.3rem;
  display: grid;
  gap: var(--space-5);
  padding: var(--space-8);
}
h1 {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 800;
}
h1 span {
  color: var(--accent);
}
.credits {
  margin: 0;
  max-width: 25.3rem;
  text-align: center;
  font-size: var(--text-sm);
  color: var(--text-muted);
}
.subtitle {
  margin: var(--space-1) 0 0;
  color: var(--text-muted);
}
</style>
