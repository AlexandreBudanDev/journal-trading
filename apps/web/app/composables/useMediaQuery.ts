/** Suit une requête média : un réglage du système peut changer pendant que l'app est ouverte. */
export function useMediaQuery(query: string): Ref<boolean> {
  const list = matchMedia(query)
  const matches = ref(list.matches)
  const onChange = (event: MediaQueryListEvent): void => {
    matches.value = event.matches
  }
  onMounted(() => list.addEventListener('change', onChange))
  onBeforeUnmount(() => list.removeEventListener('change', onChange))
  return matches
}

/** Mouvement à éviter : à la demande du système ou du réglage du compte. */
export function useReducedMotion(): ComputedRef<boolean> {
  const system = useMediaQuery('(prefers-reduced-motion: reduce)')
  const { preferences } = usePreferences()
  return computed(() => system.value || preferences.value.reduceMotion)
}
