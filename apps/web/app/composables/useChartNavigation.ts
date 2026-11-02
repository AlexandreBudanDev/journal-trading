/**
 * Largeur mesurée et point actif d'un graphique. Le SVG est redessiné à sa largeur réelle plutôt
 * qu'étiré : le texte et les traits gardent leur taille. Un seul arrêt de tabulation, puis les flèches,
 * pour lire au clavier ce que la souris lit au survol.
 */
export function useChartNavigation(count: () => number) {
  const root = ref<HTMLElement | null>(null)
  const width = ref(0)
  const active = ref<number | null>(null)
  let observer: ResizeObserver | undefined

  onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
      if (entry) width.value = Math.round(entry.contentRect.width)
    })
    if (root.value) observer.observe(root.value)
  })
  onBeforeUnmount(() => observer?.disconnect())

  function onKeydown(event: KeyboardEvent): void {
    const last = count() - 1
    if (last < 0) return
    const current = active.value
    const next: Record<string, number> = {
      ArrowLeft: Math.max((current ?? 1) - 1, 0),
      ArrowRight: Math.min((current ?? -1) + 1, last),
      Home: 0,
      End: last,
    }
    const target = next[event.key]
    if (target === undefined) return
    event.preventDefault()
    active.value = target
  }

  const clear = (): void => {
    active.value = null
  }

  return { root, width, active, onKeydown, clear }
}
