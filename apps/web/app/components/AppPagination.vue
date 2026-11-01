<script setup lang="ts">
import { JOURNAL_PAGE_SIZES } from '@tj/shared'

/** Pagination : première et dernière page toujours atteignables, voisines de la page en cours. */
const props = defineProps<{
  page: number
  pageCount: number
  pageSize: number
  total: number
}>()
const emit = defineEmits<{ page: [value: number]; pageSize: [value: number] }>()

const pages = computed<(number | 'gap')[]>(() => {
  const shown = [1, props.page - 1, props.page, props.page + 1, props.pageCount]
    .filter((page) => page >= 1 && page <= props.pageCount)
    .filter((page, index, list) => list.indexOf(page) === index)
    .sort((a, b) => a - b)
  return shown.flatMap((page, index) =>
    index > 0 && page - shown[index - 1]! > 1 ? (['gap', page] as const) : [page],
  )
})

const first = computed(() => (props.page - 1) * props.pageSize + 1)
const last = computed(() => Math.min(props.page * props.pageSize, props.total))
</script>

<template>
  <div class="pagination">
    <p class="hint range">Séances {{ first }} à {{ last }} sur {{ total }}</p>
    <nav v-if="pageCount > 1" aria-label="Pages du journal">
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        aria-label="Page précédente"
        :disabled="page === 1"
        @click="emit('page', page - 1)"
      >
        ←
      </button>
      <template v-for="(item, index) in pages" :key="index">
        <span v-if="item === 'gap'" class="gap" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          class="btn btn-sm"
          :class="item === page ? 'btn-primary' : 'btn-ghost'"
          :aria-label="`Page ${item}`"
          :aria-current="item === page ? 'page' : undefined"
          @click="emit('page', item)"
        >
          {{ item }}
        </button>
      </template>
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        aria-label="Page suivante"
        :disabled="page === pageCount"
        @click="emit('page', page + 1)"
      >
        →
      </button>
    </nav>
    <label class="size">
      <span class="hint">Par page</span>
      <select
        class="input"
        :value="pageSize"
        @change="emit('pageSize', Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="size in JOURNAL_PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
      </select>
    </label>
  </div>
</template>

<style scoped>
.pagination {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-4);
}
.range {
  margin: 0;
}
nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}
.btn-sm {
  min-width: var(--control-sm);
}
.gap {
  padding: 0 var(--space-1);
  color: var(--text-muted);
}
.size {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.size .input {
  width: 5.5rem;
  height: var(--control-sm);
}
</style>
