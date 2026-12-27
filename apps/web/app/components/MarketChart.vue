<script setup lang="ts">
/*
 * Graphique en chandeliers d'un trade.
 * TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/
 * (licence Apache 2.0 ; la mention et le lien sont aussi sur la page de connexion, publique).
 */
import type { Candle, ReviewAnnotation, Trade } from '@tj/shared'
import type { IChartApi, ISeriesApi, SeriesMarker, Time, UTCTimestamp } from 'lightweight-charts'

const props = defineProps<{
  candles: Candle[]
  trade: Trade
  /** Annotations du retour de Claude, dessinées avec les repères du trade. */
  annotations?: ReviewAnnotation[]
}>()

const container = ref<HTMLElement | null>(null)
const reducedMotion = useReducedMotion()
const active = ref<number | null>(null)
let chart: IChartApi | undefined
let series: ISeriesApi<'Candlestick'> | undefined
let themeObserver: MutationObserver | undefined

/** Décimales des prix du trade (2 à 5) : l'or se lit au centime, l'EURUSD au cent-millième. */
const precision = computed(() => {
  const { entryPrice, stopPrice, targetPrice, exitPrice } = props.trade
  const decimals = [entryPrice, stopPrice, targetPrice, exitPrice].map((price) =>
    price === null ? 0 : (String(price).split('.')[1]?.length ?? 0),
  )
  return Math.min(Math.max(2, ...decimals), 5)
})

const FIVE_MINUTES = 300
const MARGIN_SECONDS = 3 * 60 * 60

/**
 * La bibliothèque affiche les heures en UTC : on décale chaque instant de son fuseau local pour montrer
 * l'heure de Paris, changement d'heure compris.
 */
const toChartTime = (instant: string | number): UTCTimestamp => {
  const date = new Date(instant)
  return (Math.floor(date.getTime() / 1000) - date.getTimezoneOffset() * 60) as UTCTimestamp
}
const candleTime = (instant: string): UTCTimestamp =>
  (Math.floor(toChartTime(instant) / FIVE_MINUTES) * FIVE_MINUTES) as UTCTimestamp

/** Couleurs lues dans les jetons : elles suivent le thème, le contraste et les réglages de daltonisme. */
function palette() {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string): string => style.getPropertyValue(name).trim()
  return {
    text: token('--text-muted'),
    strong: token('--text'),
    grid: token('--border'),
    gain: token('--chart-gain'),
    loss: token('--chart-loss'),
    accent: token('--accent'),
    fontSize: parseFloat(getComputedStyle(container.value as HTMLElement).fontSize),
    font: token('--font'),
  }
}

function applyTheme(): void {
  if (!chart || !series) return
  const colors = palette()
  chart.applyOptions({
    layout: {
      background: { color: 'transparent' },
      textColor: colors.text,
      fontSize: colors.fontSize,
      fontFamily: colors.font,
      attributionLogo: false,
    },
    grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
    rightPriceScale: { borderColor: colors.grid },
    timeScale: { borderColor: colors.grid },
    kineticScroll: { touch: !reducedMotion.value, mouse: false },
  })
  series.applyOptions({
    upColor: colors.gain,
    downColor: colors.loss,
    borderUpColor: colors.gain,
    borderDownColor: colors.loss,
    wickUpColor: colors.gain,
    wickDownColor: colors.loss,
  })
}

async function draw(): Promise<void> {
  // Chargée ici seulement : les autres pages ne portent pas son poids.
  const { createChart, createSeriesMarkers, CandlestickSeries, LineStyle } =
    await import('lightweight-charts')
  if (!container.value) return
  const colors = palette()
  const { trade } = props

  chart = createChart(container.value, {
    autoSize: true,
    timeScale: { timeVisible: true, secondsVisible: false },
    localization: { locale: 'fr-FR' },
    handleScroll: { vertTouchDrag: false },
  })
  series = chart.addSeries(CandlestickSeries, {
    priceFormat: { type: 'price', precision: precision.value, minMove: 10 ** -precision.value },
  })
  applyTheme()

  series.setData(
    props.candles.map((candle) => ({
      time: candleTime(candle.time),
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
    })),
  )

  const lines = [
    { price: trade.entryPrice, title: 'Entrée', color: colors.accent, lineStyle: LineStyle.Solid },
    { price: trade.stopPrice, title: 'Stop', color: colors.loss, lineStyle: LineStyle.Dashed },
    {
      price: trade.targetPrice,
      title: 'Objectif',
      color: colors.gain,
      lineStyle: LineStyle.Dashed,
    },
    { price: trade.exitPrice, title: 'Sortie', color: colors.strong, lineStyle: LineStyle.Dotted },
  ]
  for (const { price, ...line } of lines) {
    if (price !== null) series.createPriceLine({ price, lineWidth: 1, ...line })
  }

  // Retour de Claude : couleur d'accentuation en tirets longs, pour ne pas le confondre avec le trade.
  const annotations = props.annotations ?? []
  for (const annotation of annotations) {
    if (annotation.kind !== 'level') continue
    series.createPriceLine({
      price: annotation.price ?? priceFromR(trade, annotation.r ?? 0),
      title: annotation.label,
      color: colors.accent,
      lineStyle: LineStyle.LargeDashed,
      lineWidth: 1,
    })
  }
  const zones = annotations.flatMap((annotation) =>
    annotation.kind === 'zone'
      ? [
          {
            from: candleTime(annotation.from),
            to: candleTime(annotation.to),
            ...zoneBounds(trade, annotation),
            label: annotation.label,
          },
        ]
      : [],
  )
  if (zones.length > 0) {
    series.attachPrimitive(
      createZonesPrimitive(zones, () => {
        const current = palette()
        return {
          fill: current.accent,
          text: current.strong,
          fontSize: current.fontSize,
          font: current.font,
        }
      }),
    )
  }

  const long = trade.direction === 'long'
  const markers: SeriesMarker<Time>[] = [
    {
      time: candleTime(trade.openedAt),
      position: long ? 'belowBar' : 'aboveBar',
      shape: long ? 'arrowUp' : 'arrowDown',
      color: colors.accent,
      text: 'Entrée',
    },
  ]
  if (trade.closedAt) {
    markers.push({
      time: candleTime(trade.closedAt),
      position: long ? 'aboveBar' : 'belowBar',
      shape: 'circle',
      color: colors.strong,
      text: 'Sortie',
    })
  }
  for (const annotation of annotations) {
    if (annotation.kind !== 'marker') continue
    markers.push({
      time: candleTime(annotation.time),
      position: long ? 'belowBar' : 'aboveBar',
      shape: 'square',
      color: colors.accent,
      text: annotation.label,
    })
  }
  // Ordre chronologique attendu par la bibliothèque.
  markers.sort((a, b) => Number(a.time) - Number(b.time))
  createSeriesMarkers(series, markers)

  // Cadré sur le trade : la veille reste accessible en faisant défiler vers la gauche.
  const from = toChartTime(trade.openedAt) - MARGIN_SECONDS
  const to = toChartTime(trade.closedAt ?? trade.openedAt) + MARGIN_SECONDS
  chart.timeScale().setVisibleRange({ from: from as UTCTimestamp, to: to as UTCTimestamp })

  themeObserver = new MutationObserver(applyTheme)
  themeObserver.observe(document.documentElement, { attributes: true })
}

onMounted(() => void draw())
watch(reducedMotion, applyTheme)
onBeforeUnmount(() => {
  themeObserver?.disconnect()
  chart?.remove()
})

// Clavier : les flèches parcourent les bougies, et une ligne lit ce que la souris lit au survol.
function onKeydown(event: KeyboardEvent): void {
  const last = props.candles.length - 1
  if (last < 0 || !chart || !series) return
  const start =
    active.value ??
    Math.max(
      0,
      props.candles.findIndex(({ time }) => time >= props.trade.openedAt),
    )
  const moves: Record<string, number> = {
    ArrowLeft: start - 1,
    ArrowRight: start + 1,
    Home: 0,
    End: last,
  }
  const target = moves[event.key]
  if (target === undefined) return
  event.preventDefault()
  active.value = Math.min(Math.max(target, 0), last)
  const candle = props.candles[active.value]
  if (candle) chart.setCrosshairPosition(candle.close, candleTime(candle.time), series)
}

const readout = computed(() => {
  const candle = active.value === null ? undefined : props.candles[active.value]
  if (!candle) return ''
  const price = (value: number): string => formatNumber(value, precision.value)
  return `${toLocalTime(candle.time)} : ouverture ${price(candle.open)}, plus haut ${price(candle.high)}, plus bas ${price(candle.low)}, clôture ${price(candle.close)}`
})
</script>

<template>
  <div class="market-chart">
    <div
      ref="container"
      class="canvas"
      tabindex="0"
      role="img"
      :aria-label="`Graphique en chandeliers de 5 minutes autour du trade ${trade.instrumentSymbol}. Flèches gauche et droite pour lire les bougies.`"
      @keydown="onKeydown"
      @blur="active = null"
    />
    <p class="readout" aria-live="polite">{{ readout }}</p>
  </div>
</template>

<style scoped>
.canvas {
  height: var(--market-chart-height);
  border-radius: var(--radius-sm);
}
.canvas:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 4px;
}
.readout {
  min-height: 1.5em;
  margin: var(--space-2) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
