<script setup lang="ts">
import { EXIT_REASON_LABELS, type ExitReason, type Statistics } from '@tj/shared'

/** Où se fait le résultat : mêmes colonnes pour chaque découpage, du meilleur au moins bon. */
const props = defineProps<{ groups: Statistics['groups'] }>()

const { setupsById, emotionsById, ensureLoaded } = useReferentials()
onMounted(ensureLoaded)

/** Sous ce nombre de trades, une espérance relève du hasard : mieux vaut le dire que la laisser trompeuse. */
const SMALL_SAMPLE = 10
const MISSING = 'Non renseigné'

const VIEWS = [
  { id: 'setup', label: 'Setup' },
  { id: 'instrument', label: 'Actif' },
  { id: 'emotion', label: 'Émotion' },
  { id: 'direction', label: 'Sens' },
  { id: 'exitReason', label: 'Sortie' },
] as const
type View = (typeof VIEWS)[number]['id']
const view = ref<View>('setup')

const DIRECTIONS: Record<string, string> = { long: 'Achat', short: 'Vente' }

function name(key: string | null): string {
  if (key === null) return MISSING
  switch (view.value) {
    case 'setup':
      return setupsById.value.get(key)?.name ?? MISSING
    case 'emotion':
      return emotionsById.value.get(key)?.name ?? MISSING
    case 'direction':
      return DIRECTIONS[key] ?? key
    case 'exitReason':
      return EXIT_REASON_LABELS[key as ExitReason] ?? key
    default:
      return key
  }
}

const rows = computed(() => props.groups[view.value])
const widest = computed(() => Math.max(...rows.value.map((row) => Math.abs(row.totalR)), 1))
</script>

<template>
  <div class="section-title">
    <h2>Où se fait le résultat</h2>
    <div class="segmented" role="group" aria-label="Découpage">
      <button
        v-for="option in VIEWS"
        :key="option.id"
        type="button"
        :aria-pressed="view === option.id"
        @click="view = option.id"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
  <div class="table-wrap">
    <table class="data">
      <thead>
        <tr>
          <th scope="col">{{ VIEWS.find((option) => option.id === view)?.label }}</th>
          <th scope="col" class="num">Trades</th>
          <th scope="col" class="num">Réussite</th>
          <th scope="col" class="num">Espérance</th>
          <th scope="col" class="num">Total</th>
          <th scope="col" aria-hidden="true" class="meter-head" />
          <th scope="col" class="num">€</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key ?? 'none'">
          <td>
            {{ name(row.key) }}
            <span v-if="row.closedTrades < SMALL_SAMPLE" class="badge sample">Peu de trades</span>
          </td>
          <td class="num">{{ row.closedTrades }}</td>
          <td class="num">{{ formatPercent(row.winRate) }}</td>
          <td class="num" :class="resultClass(row.expectancyR)">{{ formatR(row.expectancyR) }}</td>
          <td class="num" :class="resultClass(row.totalR)">{{ formatR(row.totalR) }}</td>
          <td class="meter-cell" aria-hidden="true">
            <span class="meter">
              <i
                :class="row.totalR >= 0 ? 'up' : 'down'"
                :style="{ width: `${(Math.abs(row.totalR) / widest) * 50}%` }"
              />
            </span>
          </td>
          <td class="num" :class="resultClass(row.totalPnl)">{{ formatMoney(row.totalPnl) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
/* Cinq découpages ne tiennent pas sur 390 px, ni à 200 % : les boutons passent à la ligne. */
.segmented {
  flex-wrap: wrap;
  height: auto;
  min-height: var(--control);
  max-width: 100%;
}
.segmented button {
  min-height: calc(var(--control) - 8px);
}
.sample {
  margin-left: var(--space-2);
  font-weight: 600;
}
.meter-head,
.meter-cell {
  width: 9rem;
  min-width: 9rem;
}
/* Barre autour d'un zéro central : le sens se lit à la position, pas seulement à la couleur. */
.meter {
  position: relative;
  display: block;
  height: 8px;
  border-left: 0;
  background: linear-gradient(var(--text-muted), var(--text-muted)) center / 1px 100% no-repeat;
}
.meter i {
  position: absolute;
  top: 0;
  bottom: 0;
}
.meter .up {
  left: 50%;
  border-radius: 0 4px 4px 0;
  background: var(--chart-gain);
}
.meter .down {
  right: 50%;
  border-radius: 4px 0 0 4px;
  background: var(--chart-loss);
}
</style>
