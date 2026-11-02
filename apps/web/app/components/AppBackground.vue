<script setup lang="ts">
/**
 * Fond animé : des faisceaux de lignes dessinent des rubans à trois profondeurs. Ils suivent la souris
 * et le défilement avec de l'inertie, et s'écartent du curseur. Dessiné sur un canevas, sans flou CSS :
 * plusieurs backdrop-filter voisins faisaient apparaître des bandes sombres au survol (ADR-016).
 */
interface Bundle {
  y: number
  lines: number
  gap: number
  amplitude: number
  frequency: number
  speed: number
  depth: number
  alpha: number
  width: number
}

const BUNDLES: readonly Bundle[] = [
  {
    y: 0.22,
    lines: 26,
    gap: 5,
    amplitude: 90,
    frequency: 0.0032,
    speed: 0.16,
    depth: 18,
    alpha: 0.1,
    width: 1,
  },
  {
    y: 0.55,
    lines: 34,
    gap: 6.5,
    amplitude: 130,
    frequency: 0.0024,
    speed: 0.11,
    depth: 44,
    alpha: 0.17,
    width: 1.1,
  },
  {
    y: 0.86,
    lines: 40,
    gap: 8.5,
    amplitude: 170,
    frequency: 0.0018,
    speed: 0.08,
    depth: 90,
    alpha: 0.26,
    width: 1.3,
  },
]
const MAX_PIXEL_RATIO = 1.5
const CURSOR_REACH_SQUARED = 90_000
const CURSOR_PUSH = 46
const SPOTLIGHT_RADIUS = 420
/** Sur petit écran, moins de points et de lignes : la batterie compte plus que le détail. */
const NARROW_WIDTH = 720
/**
 * Au repos, l'ondulation est lente : 30 images par seconde suffisent, et l'outil reste ouvert des heures.
 * Légèrement sous 33,3 ms : à la valeur exacte, le léger flottement des images en ferait sauter une sur deux.
 */
const IDLE_FRAME_MS = 28
/** Durée pendant laquelle le fond reste à pleine fréquence après un geste. */
const ACTIVE_MS = 1000

const canvas = ref<HTMLCanvasElement | null>(null)
const { preferences } = usePreferences()
const reducedMotion = useReducedMotion()
const systemContrast = useMediaQuery('(prefers-contrast: more)')
const animated = computed(() => preferences.value.background === 'animated' && !reducedMotion.value)

onMounted(() => {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return
  let background = ''
  let ribbon = ''
  let spotlight = ''
  let calm = true

  let width = 0
  let height = 0
  let frame = 0
  let lastDraw = 0
  let lastGesture = -ACTIVE_MS
  const target = { x: 0, y: 0, px: -9999, py: -9999, moved: false }
  const eased = { x: 0, y: 0, px: -9999, py: -9999, scroll: 0 }

  function resize(): void {
    // Hauteur du canevas, calée sur 100lvh : la barre d'adresse mobile ne le fait ni vider ni sauter.
    const nextWidth = innerWidth
    const nextHeight = element!.clientHeight
    if (nextWidth === width && nextHeight === height) return
    const ratio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO)
    width = nextWidth
    height = nextHeight
    element!.width = width * ratio
    element!.height = height * ratio
    context!.setTransform(ratio, 0, 0, ratio, 0, 0)
    if (calm) draw(0)
  }

  function drawBundle(bundle: Bundle, time: number): void {
    const narrow = width < NARROW_WIDTH
    const step = narrow ? 24 : 14
    const lines = narrow ? Math.ceil(bundle.lines / 2) : bundle.lines
    const gap = narrow ? bundle.gap * 2 : bundle.gap
    const shiftX = -eased.x * bundle.depth
    const shiftY = -eased.y * bundle.depth * 0.6 - eased.scroll * bundle.depth * 0.004
    for (let line = 0; line < lines; line += 1) {
      const fade = Math.sin((line / lines) * Math.PI)
      context!.strokeStyle = `rgb(${ribbon} / ${(bundle.alpha * fade).toFixed(3)})`
      context!.lineWidth = bundle.width
      context!.beginPath()
      for (let x = -60; x <= width + 60; x += step) {
        const shifted = x + shiftX
        const wave = bundle.frequency
        let y =
          height * bundle.y +
          shiftY +
          Math.sin(shifted * wave + time * bundle.speed + line * 0.05) * bundle.amplitude +
          Math.sin(shifted * wave * 2.3 - time * bundle.speed * 0.7 + line * 0.11) *
            bundle.amplitude *
            0.28 +
          line * gap * (1 + 0.7 * Math.sin(shifted * wave * 0.8 + time * bundle.speed * 0.5))
        const dx = x - eased.px
        const dy = y - eased.py
        const distance = dx * dx + dy * dy
        if (distance < CURSOR_REACH_SQUARED) {
          const push = CURSOR_PUSH * (1 - distance / CURSOR_REACH_SQUARED) * (bundle.depth / 90)
          y += dy >= 0 ? push : -push
        }
        if (x === -60) context!.moveTo(x, y)
        else context!.lineTo(x, y)
      }
      context!.stroke()
    }
  }

  function draw(milliseconds: number): void {
    const time = milliseconds / 1000
    // Sans souris (téléphone), une dérive lente garde le fond vivant.
    const followX = target.moved ? target.x : Math.sin(time * 0.3) * 0.5
    const followY = target.moved ? target.y : Math.cos(time * 0.23) * 0.4
    eased.x += (followX - eased.x) * 0.06
    eased.y += (followY - eased.y) * 0.06
    eased.scroll += (scrollY - eased.scroll) * 0.09
    if (target.moved) {
      eased.px = eased.px < -9000 ? target.px : eased.px + (target.px - eased.px) * 0.12
      eased.py = eased.py < -9000 ? target.py : eased.py + (target.py - eased.py) * 0.12
    }
    context!.fillStyle = background
    context!.fillRect(0, 0, width, height)
    for (const bundle of BUNDLES) drawBundle(bundle, time)
    if (target.moved) {
      const light = context!.createRadialGradient(
        eased.px,
        eased.py,
        0,
        eased.px,
        eased.py,
        SPOTLIGHT_RADIUS,
      )
      light.addColorStop(0, `rgb(${spotlight} / 0.24)`)
      light.addColorStop(1, `rgb(${spotlight} / 0)`)
      context!.fillStyle = light
      context!.fillRect(0, 0, width, height)
    }
  }

  function loop(milliseconds: number): void {
    const gesturing = milliseconds - lastGesture < ACTIVE_MS
    if (!document.hidden && (gesturing || milliseconds - lastDraw >= IDLE_FRAME_MS)) {
      lastDraw = milliseconds
      draw(milliseconds)
    }
    frame = requestAnimationFrame(loop)
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch') return
    target.x = (event.clientX / width) * 2 - 1
    target.y = (event.clientY / height) * 2 - 1
    target.px = event.clientX
    target.py = event.clientY
    target.moved = true
    lastGesture = performance.now()
  }

  function onScroll(): void {
    lastGesture = performance.now()
  }

  function start(): void {
    addEventListener('pointermove', onPointerMove, { passive: true })
    addEventListener('scroll', onScroll, { passive: true })
    frame = requestAnimationFrame(loop)
  }

  function stop(): void {
    cancelAnimationFrame(frame)
    frame = 0
    removeEventListener('pointermove', onPointerMove)
    removeEventListener('scroll', onScroll)
  }

  /** Reprend les couleurs et le mode en cours : un réglage change l'un ou l'autre sans recharger la page. */
  function refresh(): void {
    const style = getComputedStyle(document.documentElement)
    background = style.getPropertyValue('--bg').trim()
    ribbon = style.getPropertyValue('--ribbon').trim()
    spotlight = style.getPropertyValue('--spotlight').trim()
    calm = !animated.value
    resize()
    if (calm) {
      stop()
      // Sans quoi le halo de la souris resterait figé sur l'image.
      target.moved = false
      draw(0)
    } else if (!frame) {
      start()
    }
  }

  addEventListener('resize', resize)
  refresh()
  // Les attributs de <html> sont posés avant cet appel : getComputedStyle voit les nouvelles teintes.
  watch(
    () => [
      animated.value,
      preferences.value.background,
      preferences.value.accent,
      preferences.value.colorVision,
      preferences.value.highContrast,
      systemContrast.value,
    ],
    refresh,
  )
  onBeforeUnmount(() => {
    stop()
    removeEventListener('resize', resize)
  })
})
</script>

<template>
  <canvas ref="canvas" class="app-background" aria-hidden="true" />
</template>

<style scoped>
.app-background {
  position: fixed;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100lvh;
}
</style>
