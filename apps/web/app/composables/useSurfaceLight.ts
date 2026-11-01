/** Inclinaison maximale d'une tuile, en degrés : perceptible sans gêner la lecture des chiffres. */
const MAX_TILT = 3.5

/**
 * Reflet qui suit le curseur sur les surfaces. Écouteur unique délégué : les surfaces n'ont rien à
 * déclarer. Seules les tuiles s'inclinent : un formulaire penché se lit et se remplit mal.
 */
export function useSurfaceLight(): void {
  onMounted(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return

    let active: HTMLElement | null = null

    function release(surface: HTMLElement): void {
      surface.style.removeProperty('--lit')
      surface.style.removeProperty('transform')
    }

    function onPointerMove(event: PointerEvent): void {
      const hovered = (event.target as Element | null)?.closest<HTMLElement>('.card, .surface')
      if (active && active !== hovered) release(active)
      active = hovered ?? null
      if (!active) return
      const box = active.getBoundingClientRect()
      const x = (event.clientX - box.left) / box.width
      const y = (event.clientY - box.top) / box.height
      active.style.setProperty('--lx', `${(x * 100).toFixed(1)}%`)
      active.style.setProperty('--ly', `${(y * 100).toFixed(1)}%`)
      active.style.setProperty('--lit', '1')
      if (active.classList.contains('tile')) {
        const tiltX = ((0.5 - y) * MAX_TILT).toFixed(2)
        const tiltY = ((x - 0.5) * MAX_TILT).toFixed(2)
        active.style.transform = `perspective(1000px) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`
      }
    }

    addEventListener('pointermove', onPointerMove, { passive: true })
    onBeforeUnmount(() => removeEventListener('pointermove', onPointerMove))
  })
}
