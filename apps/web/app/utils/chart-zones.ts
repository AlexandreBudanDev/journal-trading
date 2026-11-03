import type {
  IChartApi,
  IPrimitivePaneRenderer,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'

export interface ChartZone {
  from: Time
  to: Time
  low: number
  high: number
  label: string
}

type DrawTarget = Parameters<IPrimitivePaneRenderer['draw']>[0]

/**
 * Zones rectangulaires sous les bougies : Lightweight Charts n'en propose pas, d'où cette primitive.
 * Les couleurs sont relues à chaque dessin, pour suivre le thème et les réglages d'affichage.
 */
export function createZonesPrimitive(
  zones: readonly ChartZone[],
  colors: () => { fill: string; text: string; fontSize: number; font: string },
): ISeriesPrimitive<Time> {
  let chart: IChartApi | undefined
  let series: ISeriesApi<'Candlestick'> | undefined

  const renderer: IPrimitivePaneRenderer = {
    draw(target: DrawTarget) {
      if (!chart || !series) return
      const timeScale = chart.timeScale()
      const { fill, text, fontSize, font } = colors()
      target.useBitmapCoordinateSpace(({ context, horizontalPixelRatio, verticalPixelRatio }) => {
        for (const zone of zones) {
          const x1 = timeScale.timeToCoordinate(zone.from)
          const x2 = timeScale.timeToCoordinate(zone.to)
          const y1 = series?.priceToCoordinate(zone.high)
          const y2 = series?.priceToCoordinate(zone.low)
          if (x1 === null || x2 === null || y1 == null || y2 == null) continue
          const left = Math.min(x1, x2) * horizontalPixelRatio
          const top = Math.min(y1, y2) * verticalPixelRatio
          const width = Math.abs(x2 - x1) * horizontalPixelRatio
          const height = Math.max(Math.abs(y2 - y1), 1) * verticalPixelRatio
          context.globalAlpha = 0.16
          context.fillStyle = fill
          context.fillRect(left, top, width, height)
          context.globalAlpha = 1
          context.strokeStyle = fill
          context.lineWidth = horizontalPixelRatio
          context.strokeRect(left, top, width, height)
          context.fillStyle = text
          context.font = `${Math.round(fontSize * verticalPixelRatio)}px ${font}`
          context.fillText(
            zone.label,
            left + 4 * horizontalPixelRatio,
            top + (fontSize + 2) * verticalPixelRatio,
          )
        }
      })
    },
  }

  return {
    attached(parameters: SeriesAttachedParameter<Time>) {
      chart = parameters.chart as IChartApi
      series = parameters.series as ISeriesApi<'Candlestick'>
    },
    detached() {
      chart = undefined
      series = undefined
    },
    paneViews: () => [{ zOrder: () => 'bottom', renderer: () => renderer }],
  }
}
