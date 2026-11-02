<script setup lang="ts">
import { changePasswordSchema, type AccountSecurity } from '@tj/shared'

/** Mot de passe et appareils connectés. */
const security = ref<AccountSecurity | null>(null)
const loadError = ref<string | null>(null)

const currentPassword = ref('')
const newPassword = ref('')
const confirmation = ref('')
const errors = ref<Record<string, string>>({})
const failure = ref<string | null>(null)
const pending = ref(false)
const changed = ref(false)

const revokePending = ref(false)
const revokeMessage = ref<string | null>(null)

const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' })
const formatDate = (iso: string): string => longDate.format(new Date(iso))

async function load(): Promise<void> {
  try {
    security.value = await api<AccountSecurity>('/profile/security')
    loadError.value = null
  } catch (error) {
    loadError.value = apiErrorMessage(error, 'Informations de sécurité indisponibles.')
  }
}
onMounted(load)

async function changePassword(): Promise<void> {
  errors.value = {}
  failure.value = null
  changed.value = false
  if (newPassword.value !== confirmation.value) {
    errors.value = { confirmation: 'Les deux saisies diffèrent.' }
    return
  }
  // Même schéma que l'API : ses erreurs de route ne disent pas à quel champ elles se rapportent.
  const body = changePasswordSchema.safeParse({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
  })
  if (!body.success) {
    errors.value = fieldErrorsFrom(body.error.issues)
    return
  }
  pending.value = true
  try {
    await api('/profile/password', {
      method: 'POST',
      body: body.data,
    })
    currentPassword.value = ''
    newPassword.value = ''
    confirmation.value = ''
    changed.value = true
    await load()
  } catch (error) {
    errors.value = fieldErrorsFrom(apiErrorDetails(error))
    if (Object.keys(errors.value).length === 0) {
      failure.value = apiErrorMessage(error, 'Changement impossible.')
    }
  } finally {
    pending.value = false
  }
}

async function revokeOthers(): Promise<void> {
  revokePending.value = true
  revokeMessage.value = null
  try {
    const { revoked } = await api<{ revoked: number }>('/profile/sessions', { method: 'DELETE' })
    revokeMessage.value =
      revoked === 1 ? '1 appareil déconnecté.' : `${revoked} appareils déconnectés.`
    await load()
  } catch (error) {
    revokeMessage.value = apiErrorMessage(error, 'Déconnexion impossible.')
  } finally {
    revokePending.value = false
  }
}
</script>

<template>
  <section id="securite" class="card profile-section" aria-labelledby="securite-title">
    <h2 id="securite-title">Sécurité</h2>

    <form class="profile-form" novalidate @submit.prevent="changePassword">
      <h3>Mot de passe</h3>
      <p v-if="failure" class="alert-error" role="alert">{{ failure }}</p>
      <div class="form-grid">
        <FormField
          v-slot="{ id, invalid, describedBy }"
          label="Mot de passe actuel"
          :error="errors.currentPassword"
          span
        >
          <input
            :id="id"
            v-model="currentPassword"
            class="input"
            type="password"
            autocomplete="current-password"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
          />
        </FormField>
        <FormField
          v-slot="{ id, invalid, describedBy }"
          label="Nouveau mot de passe"
          hint="Au moins 12 caractères."
          :error="errors.newPassword"
        >
          <input
            :id="id"
            v-model="newPassword"
            class="input"
            type="password"
            autocomplete="new-password"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
          />
        </FormField>
        <FormField
          v-slot="{ id, invalid, describedBy }"
          label="Confirmation"
          :error="errors.confirmation"
        >
          <input
            :id="id"
            v-model="confirmation"
            class="input"
            type="password"
            autocomplete="new-password"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
          />
        </FormField>
      </div>
      <div class="form-row">
        <button class="btn btn-primary" type="submit" :disabled="pending">
          Changer le mot de passe
        </button>
        <p v-if="changed" class="form-success" role="status">
          Mot de passe changé, les autres appareils sont déconnectés.
        </p>
      </div>
    </form>

    <div class="profile-form">
      <h3>Appareils connectés</h3>
      <p v-if="loadError" class="field-error" role="alert">{{ loadError }}</p>
      <template v-else-if="security">
        <p class="sessions-count">
          <template v-if="security.otherSessions === 0">Seul cet appareil est connecté.</template>
          <template v-else-if="security.otherSessions === 1">
            1 autre appareil est connecté.
          </template>
          <template v-else>{{ security.otherSessions }} autres appareils sont connectés.</template>
        </p>
        <div class="form-row">
          <ConfirmButton
            v-if="security.otherSessions > 0"
            label="Déconnecter les autres appareils"
            confirm-label="Confirmer la déconnexion ?"
            :disabled="revokePending"
            @confirm="revokeOthers"
          />
          <p v-if="revokeMessage" class="form-success" role="status">{{ revokeMessage }}</p>
        </div>
        <dl class="facts">
          <div>
            <dt>Compte créé le</dt>
            <dd>{{ formatDate(security.createdAt) }}</dd>
          </div>
          <div>
            <dt>Mot de passe changé</dt>
            <dd>
              {{
                security.passwordChangedAt
                  ? `le ${formatDate(security.passwordChangedAt)}`
                  : 'Jamais depuis la création'
              }}
            </dd>
          </div>
        </dl>
      </template>
    </div>
  </section>
</template>

<style scoped>
.sessions-count {
  margin: 0;
}
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-8);
  margin: 0;
}
dt {
  font-size: var(--text-sm);
  color: var(--text-muted);
}
dd {
  margin: 0;
  font-weight: 600;
}
</style>
