<script setup lang="ts">
/** Page de compte : l'API n'expose que l'e-mail pour l'instant. */
useHead({ title: 'Profil · Journal de trading' })

const { user } = useAuth()
</script>

<template>
  <section>
    <header class="page-header">
      <h1>Profil</h1>
    </header>
    <article class="card">
      <h2>Compte</h2>
      <dl>
        <dt>E-mail</dt>
        <dd>{{ user?.email }}</dd>
      </dl>
    </article>
  </section>
</template>

<style scoped>
.card {
  max-width: 560px;
}
h2 {
  margin: 0 0 var(--space-4);
  font-size: 1rem;
}
dl {
  margin: 0;
}
dt {
  font-size: 0.875rem;
  color: var(--text-muted);
}
dd {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
</style>
