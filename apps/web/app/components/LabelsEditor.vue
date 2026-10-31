<script setup lang="ts">
import type { LabelItem } from '@tj/shared'

/** Liste éditable de setups ou d'émotions : ajout, renommage, désactivation (jamais de suppression). */
const props = defineProps<{
  kind: 'setups' | 'emotions'
  title: string
  items: LabelItem[]
  placeholder: string
}>()
const { refresh } = useReferentials()

const newName = ref('')
const message = ref<string | null>(null)
const pending = ref(false)

async function run(action: () => Promise<unknown>, fallback: string): Promise<boolean> {
  pending.value = true
  message.value = null
  try {
    await action()
    await refresh()
    return true
  } catch (error) {
    message.value = apiErrorMessage(error, fallback)
    return false
  } finally {
    pending.value = false
  }
}

async function add(): Promise<void> {
  if (
    await run(
      () => api(`/${props.kind}`, { method: 'POST', body: { name: newName.value } }),
      'Ajout impossible.',
    )
  ) {
    newName.value = ''
  }
}

function rename(item: LabelItem, event: Event): void {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name && name !== item.name) {
    void run(
      () => api(`/${props.kind}/${item.id}`, { method: 'PATCH', body: { name } }),
      'Renommage impossible.',
    )
  }
}

function toggle(item: LabelItem): void {
  void run(
    () => api(`/${props.kind}/${item.id}`, { method: 'PATCH', body: { isActive: !item.isActive } }),
    'Modification impossible.',
  )
}
</script>

<template>
  <article class="card">
    <div class="section-title">
      <h2>{{ title }}</h2>
    </div>
    <p v-if="message" class="alert-error" role="alert">{{ message }}</p>
    <ul class="labels">
      <li v-for="item in items" :key="item.id" :class="{ inactive: !item.isActive }">
        <input
          class="input"
          :value="item.name"
          :aria-label="`Renommer ${item.name}`"
          maxlength="50"
          :disabled="pending"
          @change="rename(item, $event)"
        />
        <button
          class="btn btn-ghost btn-sm"
          type="button"
          :disabled="pending"
          @click="toggle(item)"
        >
          {{ item.isActive ? 'Désactiver' : 'Réactiver' }}
        </button>
      </li>
    </ul>
    <form class="add" novalidate @submit.prevent="add">
      <input
        v-model="newName"
        class="input"
        :placeholder="placeholder"
        maxlength="50"
        :aria-label="`Ajouter : ${title}`"
      />
      <button class="btn btn-primary" type="submit" :disabled="pending || !newName.trim()">
        Ajouter
      </button>
    </form>
  </article>
</template>

<style scoped>
.labels {
  list-style: none;
  margin: 0 0 var(--space-6);
  padding: 0;
  display: grid;
  gap: var(--space-2);
}
.labels li,
.add {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.labels .input,
.add .input {
  flex: 1;
  min-width: 0;
}
.inactive .input {
  color: var(--text-muted);
  text-decoration: line-through;
}
</style>
