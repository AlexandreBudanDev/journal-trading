<script setup lang="ts">
/** Échantillon fait des vraies classes de l'app : ce qu'on y voit est ce qu'on aura sur le journal. */
const SAMPLES = [
  { instrument: 'US100', direction: 'Long', r: 1.25, pnl: 240 },
  { instrument: 'DE40', direction: 'Short', r: -0.8, pnl: -152.5 },
] as const
</script>

<template>
  <aside class="preview card" aria-label="Aperçu des réglages">
    <h3>Aperçu</h3>
    <p class="muted">
      Le prix a respecté le niveau prévu.
      <a href="#accessibilite">Un lien dans le texte.</a>
    </p>
    <div class="table-wrap">
      <table class="data">
        <caption class="sr-only">
          Exemple de trades
        </caption>
        <thead>
          <tr>
            <th scope="col">Actif</th>
            <th scope="col">Sens</th>
            <th scope="col" class="num">R</th>
            <th scope="col" class="num">Net</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="sample in SAMPLES" :key="sample.instrument">
            <td>{{ sample.instrument }}</td>
            <td>
              <span class="badge" :class="sample.r > 0 ? 'badge-gain' : 'badge-loss'">{{
                sample.direction
              }}</span>
            </td>
            <td class="num" :class="resultClass(sample.r)">{{ formatR(sample.r) }}</td>
            <td class="num" :class="resultClass(sample.pnl)">{{ formatMoney(sample.pnl) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="actions">
      <button type="button" class="btn btn-primary btn-sm">Action</button>
      <button type="button" class="btn btn-ghost btn-sm">Secondaire</button>
      <span class="badge badge-warn">Attention</span>
    </div>
  </aside>
</template>

<style scoped>
h3 {
  margin: 0 0 var(--space-2);
  font-size: 1rem;
}
p {
  margin: 0 0 var(--space-3);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-4);
}
</style>
