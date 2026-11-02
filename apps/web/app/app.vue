<script setup lang="ts">
usePreferenceSync()
useSurfaceLight()
</script>

<template>
  <!-- Annonce le titre de chaque page aux lecteurs d'écran : une SPA ne recharge rien. -->
  <NuxtRouteAnnouncer />
  <AppBackground />
  <div class="app-layer">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
