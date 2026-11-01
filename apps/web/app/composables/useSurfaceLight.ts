/** Inclinaison maximale d'une tuile, en degrés : perceptible sans gêner la lecture des chiffres. */
const MAX_TILT = 3.5

/**
 * Reflet qui suit le curseur sur les surfaces. Écouteur unique délégué : les surfaces n'ont rien à
 * déclarer. Seules les tuiles s'inclinent : un formulaire penché se lit et se remplit mal.
 */
export function useSurfaceLight(): void {
  const { preferences } = usePreferences()
  const reducedMotion = useReducedMotion()
  const enabled = computed(() => preferences.value.surfaceEffects && !reducedMotion.value)

  onMounted(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return

    let active: HTMLElement | null = null
    // Rectangle pris une fois à l'entrée : mesuré sur une tuile déjà inclinée, il ferait trembler le calcul.
    let box: DOMRect | null = null

    function release(): void {
      active?.style.removeProperty('--lit')
      active?.style.removeProperty('transform')
      active = null
      box = null
    }

    function onPointerMove(event: PointerEvent): void {
      if (!enabled.value) return
      const hovered = (event.target as Element | null)?.closest<HTMLElement>('.card, .surface')
      if (active !== hovered) release()
      if (!hovered) return
      active = hovered
      box ??= hovered.getBoundingClientRect()
      const x = (event.clientX - box.left) / box.width
      const y = (event.clientY - box.top) / box.height
      hovered.style.setProperty('--lx', `${(x * 100).toFixed(1)}%`)
      hovered.style.setProperty('--ly', `${(y * 100).toFixed(1)}%`)
      hovered.style.setProperty('--lit', '1')
      if (hovered.classList.contains('tile')) {
        const tiltX = ((0.5 - y) * MAX_TILT).toFixed(2)
        const tiltY = ((x - 0.5) * MAX_TILT).toFixed(2)
        hovered.style.transform = `perspective(1000px) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`
      }
    }

    // La surface a bougé sous le curseur : le rectangle sera repris au prochain mouvement.
    function forgetBox(): void {
      box = null
    }

    // Réglage coupé en plein survol : la tuile ne doit pas rester penchée.
    watch(enabled, (on) => {
      if (!on) release()
    })

    const root = document.documentElement
    addEventListener('pointermove', onPointerMove, { passive: true })
    addEventListener('scroll', forgetBox, { passive: true })
    addEventListener('blur', release)
    root.addEventListener('pointerleave', release)
    onBeforeUnmount(() => {
      removeEventListener('pointermove', onPointerMove)
      removeEventListener('scroll', forgetBox)
      removeEventListener('blur', release)
      root.removeEventListener('pointerleave', release)
    })
  })
}
