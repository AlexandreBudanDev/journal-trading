import type { Currency } from '@tj/shared'

export interface FxObservation {
  date: string
  /** Valeur en euros d'une unité de la devise. */
  rate: number
}

/** Source de taux, injectée pour que les tests n'appellent jamais le réseau. */
export type FxProvider = (currency: Currency, from: string, to: string) => Promise<FxObservation[]>

const ECB_DATA_URL = 'https://data-api.ecb.europa.eu/service/data/EXR'
const TIMEOUT_MS = 5_000

/** La BCE publie « unités de devise pour 1 € » : le calcul a besoin de l'inverse. */
function parseCsv(csv: string): FxObservation[] {
  const [header, ...rows] = csv.trim().split('\n')
  if (!header) return []
  const columns = header.split(',')
  const dateColumn = columns.indexOf('TIME_PERIOD')
  const valueColumn = columns.indexOf('OBS_VALUE')
  if (dateColumn < 0 || valueColumn < 0) throw new Error('Réponse de la BCE inattendue.')

  return rows.flatMap((row) => {
    const cells = row.split(',')
    const date = cells[dateColumn]
    const value = Number(cells[valueColumn])
    return date && value > 0 ? [{ date, rate: 1 / value }] : []
  })
}

/** Taux de référence quotidiens de la BCE (publiés vers 16 h, jours ouvrés uniquement). */
export const fetchEcbRates: FxProvider = async (currency, from, to) => {
  const url = `${ECB_DATA_URL}/D.${currency}.EUR.SP00.A?startPeriod=${from}&endPeriod=${to}&format=csvdata`
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`BCE : réponse ${response.status}.`)
  return parseCsv(await response.text())
}
