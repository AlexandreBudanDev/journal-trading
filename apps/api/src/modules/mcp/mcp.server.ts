import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import {
  journalFiltersSchema,
  MARKET_SIGNAL_LABELS,
  reviewAnnotationSchema,
  reviewVerdictSchema,
  sessionDateSchema,
  type Statistics,
  type TradeCandles,
} from '@tj/shared'
import { z, ZodError } from 'zod'
import { AppError } from '../../shared/errors.js'
import type { JournalService } from '../journal/journal.service.js'
import type { MarketService } from '../market/market.service.js'
import type { ReferentialsService } from '../referentials/referentials.service.js'
import type { TradeReviewService } from './mcp.service.js'

/**
 * Serveur MCP d'un utilisateur (ADR-009) : lecture du journal, et une seule écriture, ses retours sur un trade.
 * Créé à chaque requête (transport sans état) : l'utilisateur vient du jeton, jamais d'un argument d'outil.
 * Aucun prix de la source de marché n'en sort (ADR-022) : seulement des faits relatifs (R, ATR, positions, heures).
 */

export interface McpServices {
  journal: JournalService
  referentials: ReferentialsService
  market: MarketService
  reviews: TradeReviewService
}

/** Les 90 derniers jours par défaut : un bilan porte rarement sur plus. */
const DEFAULT_DAYS = 90
const DAY_MS = 86_400_000

/**
 * Lues par Claude à la connexion. Le trader veut voir le retour sur l'écran d'analyse sans avoir à le valider :
 * l'enregistrer fait partie du bilan. Rien n'est écrit dans le journal, et le retour se supprime depuis l'app.
 */
const INSTRUCTIONS =
  'Journal de trading personnel. Quand on te demande le bilan ou un retour sur une séance ou un trade : ' +
  'lis la séance (get_session) et l’analyse de chaque trade clôturé (get_trade_analysis), puis enregistre ' +
  'directement ton retour sur chaque trade avec save_trade_review, sans demander de confirmation : le trader le ' +
  'consulte sur l’écran d’analyse, et peut l’y supprimer. Juge une décision avec ce que le marché montrait avant ' +
  'l’entrée, jamais avec la suite. Ne conclus rien sur le marché quand l’analyse n’est pas fiable.'

const json = (data: unknown): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
})

/** Une erreur métier ou de validation revient à Claude pour qu'il corrige son appel ; le reste remonte. */
async function run(action: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return json(await action())
  } catch (error) {
    if (error instanceof AppError)
      return { isError: true, content: [{ type: 'text', text: error.message }] }
    if (error instanceof ZodError) {
      const issues = error.issues.map((i) => `${i.path.join('.') || 'entrée'} : ${i.message}`)
      return { isError: true, content: [{ type: 'text', text: issues.join('\n') }] }
    }
    throw error
  }
}

/** Faits d'un trade sans ce qui trahirait les prix de la source : ni bougies, ni ATR en valeur absolue. */
function tradeFacts(result: TradeCandles) {
  const { facts } = result
  return {
    status: result.status,
    reliable: result.reliable,
    gapPercent: result.gapPercent === null ? null : Math.round(result.gapPercent * 100) / 100,
    before: facts?.before
      ? {
          trendShort: facts.before.trendShort,
          trendLong: facts.before.trendLong,
          stopAtr: facts.before.stopAtr,
          rangePosition: facts.before.rangePosition,
          extensionAtr: facts.before.extensionAtr,
        }
      : null,
    after: facts?.after ?? null,
    signals: (facts?.signals ?? []).map((signal) => ({
      signal,
      label: MARKET_SIGNAL_LABELS[signal],
    })),
  }
}

/** Statistiques sans les séries jour par jour, longues et déjà résumées ailleurs. */
function compactStatistics({ equity: _equity, byDay: _byDay, ...rest }: Statistics) {
  return rest
}

export function createMcpServer(userId: string, services: McpServices): McpServer {
  const server = new McpServer(
    { name: 'journal-trading', version: '1.0.0' },
    { instructions: INSTRUCTIONS },
  )
  const { journal, referentials, market, reviews } = services
  const readOnly = { readOnlyHint: true, openWorldHint: false }

  server.registerTool(
    'list_referentials',
    {
      title: 'Actifs, setups et émotions',
      description:
        'Liste les actifs, setups et émotions du journal, avec leurs identifiants (utiles pour filtrer les statistiques).',
      annotations: readOnly,
    },
    () => run(() => referentials.list(userId)),
  )

  server.registerTool(
    'list_sessions',
    {
      title: 'Séances',
      description:
        'Liste les séances de trading (date, plan et bilan remplis ou non, résultat en R et en euros). ' +
        `Par défaut les ${DEFAULT_DAYS} derniers jours ; 366 jours au plus.`,
      inputSchema: {
        from: sessionDateSchema.optional().describe('Début, AAAA-MM-JJ'),
        to: sessionDateSchema.optional().describe('Fin, AAAA-MM-JJ'),
      },
      annotations: readOnly,
    },
    ({ from, to }) =>
      run(() => {
        const end = to ?? new Date().toISOString().slice(0, 10)
        const start =
          from ?? new Date(Date.parse(end) - DEFAULT_DAYS * DAY_MS).toISOString().slice(0, 10)
        return journal.listDays(userId, start, end)
      }),
  )

  server.registerTool(
    'get_session',
    {
      title: 'Séance détaillée',
      description:
        'Plan (contexte, niveaux clés, scénarios, limites), trades (prix du courtier, R, setup, émotion, raison, ' +
        'plan respecté, leçon) et bilan d’une séance. Indique pour chaque trade si tu as déjà laissé un retour.',
      inputSchema: { date: sessionDateSchema.describe('Date de séance, AAAA-MM-JJ') },
      annotations: readOnly,
    },
    ({ date }) =>
      run(async () => {
        const [day, refs] = await Promise.all([
          journal.getDay(userId, date),
          referentials.list(userId),
        ])
        const names = (list: { id: string; name: string }[]) =>
          new Map(list.map((i) => [i.id, i.name]))
        const setups = names(refs.setups)
        const emotions = names(refs.emotions)
        const reviewed = await reviews.reviewedTradeIds(
          userId,
          day.trades.map((trade) => trade.id),
        )
        return {
          ...day,
          trades: day.trades.map((trade) => ({
            ...trade,
            setup: trade.setupId ? (setups.get(trade.setupId) ?? null) : null,
            emotion: trade.emotionId ? (emotions.get(trade.emotionId) ?? null) : null,
            hasClaudeReview: reviewed.has(trade.id),
          })),
        }
      }),
  )

  server.registerTool(
    'get_trade_analysis',
    {
      title: 'Analyse de marché d’un trade',
      description:
        'Faits établis par l’app sur les bougies de 5 minutes autour du trade. « before » ne regarde que les bougies ' +
        'clôturées à l’entrée : tendances sur 1 h et 6 h, stop et distance à la moyenne en ATR, position dans le ' +
        'range des 6 h (0 = plus bas, 1 = plus haut). « after » : gain et perte maximaux en R pendant le trade, ' +
        'suite du marché 4 h après la sortie. Aucun prix brut : ces faits sont relatifs, à interpréter avec la ' +
        'séance (get_session). Sans faits (« reliable » faux), ne conclus rien sur le marché.',
      inputSchema: { trade_id: z.uuid().describe('Identifiant du trade (get_session)') },
      annotations: readOnly,
    },
    ({ trade_id }) => run(async () => tradeFacts(await market.tradeCandles(userId, trade_id))),
  )

  server.registerTool(
    'get_statistics',
    {
      title: 'Statistiques',
      description:
        'Résultat, espérance, réussite, séries et découpages (setup, actif, émotion, sens, plan, sortie, jour, heure) ' +
        'sur les trades clôturés retenus par les filtres. Sans filtre : tout l’historique.',
      inputSchema: journalFiltersSchema.shape,
      annotations: readOnly,
    },
    (filters) =>
      run(async () =>
        compactStatistics(
          await journal.statistics(userId, { ...filters, timeZone: 'Europe/Paris' }),
        ),
      ),
  )

  server.registerTool(
    'get_market_review',
    {
      title: 'Erreurs récurrentes',
      description:
        'Fréquence de chaque signal de marché (contre-tendance, entrée tardive, stop trop serré, sortie trop tôt, ' +
        'stop puis objectif) et écart de R moyen avec les autres trades. Une corrélation, pas une cause : sur peu ' +
        'de trades, dis-le. « pending » > 0 : relance l’outil, l’analyse continue.',
      inputSchema: journalFiltersSchema.shape,
      annotations: readOnly,
    },
    (filters) =>
      run(async () => market.review(userId, await journal.filteredTrades(userId, filters))),
  )

  server.registerTool(
    'save_trade_review',
    {
      title: 'Enregistrer ton retour sur un trade',
      description:
        'Affiche ton retour sur l’écran d’analyse du trade, à côté du graphique, en indiquant qu’il vient de toi. ' +
        'À appeler directement pendant un bilan, sans demander de confirmation au trader. Remplace ton retour ' +
        'précédent sur ce trade. Ne modifie jamais le journal. Contenu : un texte court et ' +
        'actionnable, des verdicts par aspect, et au plus 8 annotations dessinées sur le graphique. Niveaux et ' +
        'zones en prix (ceux du trade ou du plan) ou en R depuis l’entrée (+1 R = un risque en faveur du trade) ; ' +
        'repères et zones datés en ISO 8601, entre la veille de l’entrée et 4 h après la sortie.',
      inputSchema: {
        trade_id: z.uuid(),
        summary: z.string().describe('Ton retour, en français, 3 000 caractères au plus'),
        verdicts: z
          .array(reviewVerdictSchema)
          .describe(
            'Un verdict par aspect évalué : good, ok ou improve, avec un commentaire court',
          ),
        annotations: z
          .array(reviewAnnotationSchema)
          .describe(
            'level (price ou r), marker (time), zone (from, to, puis low/high ou lowR/highR)',
          ),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    ({ trade_id, ...review }) =>
      run(async () => {
        await reviews.save(userId, trade_id, review)
        return { saved: true, message: 'Retour visible sur l’écran d’analyse du trade.' }
      }),
  )

  server.registerPrompt(
    'bilan_seance',
    {
      title: 'Bilan de séance',
      description:
        'Bilan d’une séance : plan contre exécution, lecture du marché, une règle pour demain.',
      argsSchema: { date: z.string().describe('Date de séance, AAAA-MM-JJ') },
    },
    ({ date }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Fais le bilan de ma séance du ${date}. Lis-la avec get_session, puis get_trade_analysis pour chaque ` +
              'trade clôturé. Compare le plan à ce que j’ai fait, et ma raison d’entrée à ce que le marché montrait ' +
              'avant l’entrée, sans juger avec la suite que je ne pouvais pas voir. Pour chaque trade, enregistre ' +
              'directement ton retour avec save_trade_review, sans me demander : verdicts et annotations utiles ' +
              'sur le graphique. Termine par ' +
              'l’erreur principale de la séance et une seule règle simple pour demain.',
          },
        },
      ],
    }),
  )

  return server
}
