<script setup lang="ts">
import { changeEmailSchema, type PublicUser } from '@tj/shared'

/** Identité du compte : nom affiché, et e-mail de connexion protégé par le mot de passe. */
const { user, setUser } = useAuth()

const displayName = ref(user.value?.displayName ?? '')
const nameError = ref<string | null>(null)
const nameSaved = ref(false)
const namePending = ref(false)

const email = ref(user.value?.email ?? '')
const emailPassword = ref('')
const emailErrors = ref<Record<string, string>>({})
const emailFailure = ref<string | null>(null)
const emailSaved = ref(false)
const emailPending = ref(false)

// Le compte arrive parfois après le montage de la page, au premier chargement.
watch(user, (current) => {
  if (!current) return
  displayName.value = current.displayName ?? ''
  email.value = current.email
})

async function saveName(): Promise<void> {
  namePending.value = true
  nameError.value = null
  nameSaved.value = false
  try {
    const response = await api<{ user: PublicUser }>('/profile', {
      method: 'PATCH',
      body: { displayName: textOrNull(displayName.value) },
    })
    setUser(response.user)
    nameSaved.value = true
  } catch (error) {
    nameError.value = apiErrorMessage(error, 'Enregistrement impossible.')
  } finally {
    namePending.value = false
  }
}

async function saveEmail(): Promise<void> {
  emailErrors.value = {}
  emailFailure.value = null
  emailSaved.value = false
  const body = changeEmailSchema.safeParse({
    email: email.value,
    currentPassword: emailPassword.value,
  })
  if (!body.success) {
    emailErrors.value = fieldErrorsFrom(body.error.issues)
    return
  }
  emailPending.value = true
  try {
    const response = await api<{ user: PublicUser }>('/profile/email', {
      method: 'POST',
      body: body.data,
    })
    setUser(response.user)
    emailPassword.value = ''
    emailSaved.value = true
  } catch (error) {
    emailErrors.value = fieldErrorsFrom(apiErrorDetails(error))
    if (Object.keys(emailErrors.value).length === 0) {
      emailFailure.value = apiErrorMessage(error, 'Changement impossible.')
    }
  } finally {
    emailPending.value = false
  }
}
</script>

<template>
  <section id="compte" class="card profile-section" aria-labelledby="compte-title">
    <h2 id="compte-title">Compte</h2>

    <form class="profile-form" novalidate @submit.prevent="saveName">
      <FormField
        v-slot="{ id, invalid, describedBy }"
        label="Nom affiché"
        hint="Son initiale remplace celle de l’e-mail dans l’en-tête."
        :error="nameError ?? undefined"
      >
        <input
          :id="id"
          v-model="displayName"
          class="input"
          maxlength="60"
          autocomplete="name"
          :aria-invalid="invalid"
          :aria-describedby="describedBy"
        />
      </FormField>
      <div class="form-row">
        <button class="btn btn-primary" type="submit" :disabled="namePending">Enregistrer</button>
        <p v-if="nameSaved" class="form-success" role="status">Nom enregistré.</p>
      </div>
    </form>

    <form class="profile-form" novalidate @submit.prevent="saveEmail">
      <h3>E-mail de connexion</h3>
      <p v-if="emailFailure" class="alert-error" role="alert">{{ emailFailure }}</p>
      <div class="form-grid">
        <FormField v-slot="{ id, invalid, describedBy }" label="E-mail" :error="emailErrors.email">
          <input
            :id="id"
            v-model="email"
            class="input"
            type="email"
            autocomplete="email"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
          />
        </FormField>
        <FormField
          v-slot="{ id, invalid, describedBy }"
          label="Mot de passe actuel"
          :error="emailErrors.currentPassword"
        >
          <input
            :id="id"
            v-model="emailPassword"
            class="input"
            type="password"
            autocomplete="current-password"
            :aria-invalid="invalid"
            :aria-describedby="describedBy"
          />
        </FormField>
      </div>
      <div class="form-row">
        <button class="btn btn-ghost" type="submit" :disabled="emailPending">
          Changer l’e-mail
        </button>
        <p v-if="emailSaved" class="form-success" role="status">E-mail modifié.</p>
      </div>
    </form>
  </section>
</template>
