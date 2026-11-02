<script setup lang="ts">
import {
  ACCOUNT_CURRENCY,
  EXIT_REASONS,
  EXIT_REASON_LABELS,
  computeTradeMetrics,
  tradeConsistencyIssues,
  type FxRate,
  type Trade,
  type TradeDirection,
  type ExitReason,
} from '@tj/shared'

/**
 * Saisie et modification d'un trade, dans une fenêtre modale.
 * Les règles de cohérence sont celles de l'API (@tj/shared) : les erreurs s'affichent avant l'envoi.
 */
const props = defineProps<{ sessionDate: string; trade: Trade | null }>()
const emit = defineEmits<{ saved: [trade: Trade]; deleted: [id: string]; close: [] }>()

const { instruments, setups, emotions } = useReferentials()
const dialog = ref<HTMLDialogElement | null>(null)

// 1. État du formulaire ---------------------------------------------------------------------------
interface FormState {
  direction: TradeDirection
  instrumentId: string
  setupId: string
  emotionId: string
  openTime: string
  entryPrice: number | ''
  stopPrice: number | ''
  targetPrice: number | ''
  quantity: number | ''
  entryReason: string
  closeTime: string
  exitPrice: number | ''
  exitReason: ExitReason | ''
  fees: number | ''
  fxRate: number | ''
  followedPlan: boolean | null
  lesson: string
  screenshotUrl: string
}

function onlyActiveInstrumentId(): string {
  const active = instruments.value.filter((i) => i.isActive)
  return active.length === 1 ? active[0]!.id : ''
}

function initialState(trade: Trade | null): FormState {
  const nowTime = toLocalTime(new Date().toISOString())
  return {
    direction: trade?.direction ?? 'long',
    // Présélection uniquement s'il n'y a qu'un actif : sinon le choix est obligatoire, car la valeur
    // du point d'un autre actif fausserait silencieusement tout le calcul du risque.
    instrumentId: trade?.instrumentId ?? onlyActiveInstrumentId(),
    setupId: trade?.setupId ?? '',
    emotionId: trade?.emotionId ?? '',
    openTime: trade ? toLocalTime(trade.openedAt) : nowTime,
    entryPrice: trade?.entryPrice ?? '',
    stopPrice: trade?.stopPrice ?? '',
    targetPrice: trade?.targetPrice ?? '',
    quantity: trade?.quantity ?? 1,
    entryReason: trade?.entryReason ?? '',
    closeTime: toLocalTime(trade?.closedAt ?? null),
    exitPrice: trade?.exitPrice ?? '',
    exitReason: trade?.exitReason ?? '',
    fees: trade?.fees ?? 0,
    // Sans date de publication, un taux en devise a été saisi à la main : on le remontre tel quel.
    fxRate:
      trade && trade.fxRateDate === null && trade.instrumentCurrency !== ACCOUNT_CURRENCY
        ? trade.fxRate
        : '',
    followedPlan: trade?.followedPlan ?? null,
    lesson: trade?.lesson ?? '',
    screenshotUrl: trade?.screenshotUrl ?? '',
  }
}

const form = reactive<FormState>(initialState(props.trade))
const errors = ref<Record<string, string>>({})
const serverError = ref<string | null>(null)
const pending = ref(false)

// Listes : éléments actifs, plus l'élément déjà utilisé par ce trade s'il a été désactivé depuis.
const visible = <T extends { id: string; isActive: boolean }>(
  items: T[],
  current: string | null | undefined,
) => items.filter((item) => item.isActive || item.id === current)
const instrumentOptions = computed(() => visible(instruments.value, props.trade?.instrumentId))
const setupOptions = computed(() => visible(setups.value, props.trade?.setupId))
const emotionOptions = computed(() => visible(emotions.value, props.trade?.emotionId))
const selectedInstrument = computed(() => instruments.value.find((i) => i.id === form.instrumentId))
const pointValue = computed(() => selectedInstrument.value?.pointValue ?? 1)

// Taux de change : seulement pour l'aperçu, l'API fixe elle-même celui du trade à l'enregistrement.
const currency = computed(() => selectedInstrument.value?.currency ?? ACCOUNT_CURRENCY)
const isForeign = computed(() => currency.value !== ACCOUNT_CURRENCY)
const automaticRate = ref<FxRate | null>(null)
// Tant que la réponse n'est pas là, rien ne permet de dire que le taux est indisponible.
const rateLoading = ref(false)
watch(
  currency,
  async (code) => {
    automaticRate.value = null
    rateLoading.value = code !== ACCOUNT_CURRENCY
    if (code === ACCOUNT_CURRENCY) return
    let found: FxRate | null = null
    try {
      found = await api<FxRate | null>('/fx-rates', {
        query: { currency: code, date: props.sessionDate },
      })
    } catch {
      // Le message « indisponible » invite alors à saisir le taux à la main.
    }
    // Réponse tardive d'une devise qui n'est plus sélectionnée : ignorée.
    if (code !== currency.value) return
    automaticRate.value = found
    rateLoading.value = false
  },
  { immediate: true },
)
const manualRate = computed(() => numberOrNull(form.fxRate))
const effectiveRate = computed(() =>
  isForeign.value ? (manualRate.value ?? automaticRate.value?.rate ?? null) : 1,
)
/** Un taux vieux de plus d'un long week-end signale que la BCE n'a pas répondu. */
const STALE_RATE_DAYS = 5
const staleRate = computed(() => {
  const rateDate = automaticRate.value?.rateDate
  if (!rateDate || manualRate.value !== null) return false
  return Date.parse(props.sessionDate) - Date.parse(rateDate) > STALE_RATE_DAYS * 86_400_000
})

// 2. Construction de la requête -------------------------------------------------------------------
function payload() {
  const hasExit = form.closeTime !== '' || form.exitPrice !== ''
  return {
    direction: form.direction,
    instrumentId: form.instrumentId,
    setupId: form.setupId || null,
    emotionId: form.emotionId || null,
    openedAt: form.openTime ? toIsoInstant(props.sessionDate, form.openTime) : '',
    entryPrice: numberOrNull(form.entryPrice) ?? NaN,
    stopPrice: numberOrNull(form.stopPrice) ?? NaN,
    targetPrice: numberOrNull(form.targetPrice),
    quantity: numberOrNull(form.quantity) ?? NaN,
    entryReason: textOrNull(form.entryReason),
    closedAt: hasExit && form.closeTime ? toIsoInstant(props.sessionDate, form.closeTime) : null,
    exitPrice: numberOrNull(form.exitPrice),
    exitReason: form.exitReason || null,
    fees: numberOrNull(form.fees) ?? 0,
    fxRate: isForeign.value ? manualRate.value : null,
    followedPlan: form.followedPlan,
    lesson: textOrNull(form.lesson),
    screenshotUrl: textOrNull(form.screenshotUrl),
  }
}

/** Contrôles avant envoi : champs obligatoires, puis règles métier partagées avec l'API. */
function validate(): boolean {
  const data = payload()
  const found: Record<string, string> = {}
  if (!data.instrumentId) found.instrumentId = 'Choisir un actif (à créer dans Réglages).'
  if (!form.openTime) found.openedAt = 'Heure d’entrée obligatoire.'
  for (const key of ['entryPrice', 'stopPrice', 'quantity'] as const) {
    if (!(data[key] > 0)) found[key] = 'Nombre positif obligatoire.'
  }
  if (Object.keys(found).length === 0) {
    for (const issue of tradeConsistencyIssues(data)) found[issue.path] ??= issue.message
  }
  errors.value = found
  return Object.keys(found).length === 0
}

// Aperçu en direct : risque, R:R prévu, résultat.
const preview = computed(() => {
  const data = payload()
  if (
    !selectedInstrument.value ||
    effectiveRate.value === null ||
    !(data.entryPrice > 0 && data.stopPrice > 0 && data.quantity > 0) ||
    data.entryPrice === data.stopPrice
  ) {
    return null
  }
  return computeTradeMetrics({
    ...data,
    pointValue: pointValue.value,
    fxRate: effectiveRate.value,
  })
})

// Après une première tentative d'envoi, les erreurs suivent la saisie en direct
// (une erreur corrigée disparaît immédiatement, sans attendre le prochain clic).
const submitted = ref(false)
watch(form, () => submitted.value && validate(), { deep: true })

// 3. Envoi ----------------------------------------------------------------------------------------
async function onSubmit(): Promise<void> {
  serverError.value = null
  submitted.value = true
  if (!validate()) return
  pending.value = true
  try {
    const saved = props.trade
      ? await api<Trade>(`/trades/${props.trade.id}`, { method: 'PATCH', body: payload() })
      : await api<Trade>('/trades', {
          method: 'POST',
          body: { sessionDate: props.sessionDate, ...payload() },
        })
    emit('saved', saved)
  } catch (error) {
    serverError.value = apiErrorMessage(error, 'Enregistrement impossible.')
    errors.value = fieldErrorsFrom(apiErrorDetails(error))
  } finally {
    pending.value = false
  }
}

async function onDelete(): Promise<void> {
  if (!props.trade) return
  pending.value = true
  try {
    await api(`/trades/${props.trade.id}`, { method: 'DELETE' })
    emit('deleted', props.trade.id)
  } catch (error) {
    serverError.value = apiErrorMessage(error, 'Suppression impossible.')
  } finally {
    pending.value = false
  }
}

onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="modal" aria-labelledby="trade-form-title" @close="emit('close')">
    <!-- Hors de la zone qui défile : la croix ne recouvre jamais un champ. -->
    <header class="modal-head">
      <h2 id="trade-form-title">{{ trade ? 'Modifier le trade' : 'Nouveau trade' }}</h2>
      <button
        class="btn btn-ghost modal-close"
        type="button"
        aria-label="Fermer"
        :disabled="pending"
        @click="dialog?.close()"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <path
            d="M2 2l10 10M12 2L2 12"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>
    <form class="modal-body" novalidate @submit.prevent="onSubmit">
      <p v-if="serverError" class="alert-error" role="alert">{{ serverError }}</p>

      <fieldset class="group">
        <legend>Entrée</legend>
        <div class="form-grid">
          <div class="field">
            <span class="label-like">Sens</span>
            <div class="segmented" role="group" aria-label="Sens">
              <button
                type="button"
                :aria-pressed="form.direction === 'long'"
                @click="form.direction = 'long'"
              >
                Achat
              </button>
              <button
                type="button"
                :aria-pressed="form.direction === 'short'"
                @click="form.direction = 'short'"
              >
                Vente
              </button>
            </div>
          </div>
          <FormField v-slot="{ id, invalid }" label="Actif" :error="errors.instrumentId">
            <!-- Sans autofocus, le navigateur donne le focus au formulaire, qui défile. -->
            <select
              :id="id"
              v-model="form.instrumentId"
              class="input"
              autofocus
              :aria-invalid="invalid"
            >
              <option value="" disabled>Choisir…</option>
              <option v-for="i in instrumentOptions" :key="i.id" :value="i.id">
                {{ i.symbol }}{{ i.isActive ? '' : ' (désactivé)' }}
              </option>
            </select>
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Heure d’entrée" :error="errors.openedAt">
            <TimeInput :id="id" v-model="form.openTime" :invalid="invalid" />
          </FormField>
          <FormField v-slot="{ id }" label="Setup">
            <select :id="id" v-model="form.setupId" class="input">
              <option value="">—</option>
              <option v-for="s in setupOptions" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Prix d’entrée" :error="errors.entryPrice">
            <input
              :id="id"
              v-model.number="form.entryPrice"
              class="input num"
              type="number"
              step="any"
              inputmode="decimal"
              :aria-invalid="invalid"
            />
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Stop" :error="errors.stopPrice">
            <input
              :id="id"
              v-model.number="form.stopPrice"
              class="input num"
              type="number"
              step="any"
              inputmode="decimal"
              :aria-invalid="invalid"
            />
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Objectif" :error="errors.targetPrice">
            <input
              :id="id"
              v-model.number="form.targetPrice"
              class="input num"
              type="number"
              step="any"
              inputmode="decimal"
              :aria-invalid="invalid"
            />
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Quantité" :error="errors.quantity">
            <input
              :id="id"
              v-model.number="form.quantity"
              class="input num"
              type="number"
              step="any"
              min="0"
              inputmode="decimal"
              :aria-invalid="invalid"
            />
          </FormField>
          <FormField v-slot="{ id }" label="Raison d’entrée" span>
            <input
              :id="id"
              v-model="form.entryReason"
              class="input"
              maxlength="1000"
              placeholder="Cassure de 7515 avec volume, conforme au plan"
            />
          </FormField>
        </div>
      </fieldset>

      <fieldset class="group">
        <legend>
          Sortie <span class="hint">(laisser vide tant que le trade est ouvert)</span>
        </legend>
        <div class="form-grid">
          <FormField v-slot="{ id, invalid }" label="Heure de sortie" :error="errors.closedAt">
            <TimeInput :id="id" v-model="form.closeTime" :invalid="invalid" />
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Prix de sortie" :error="errors.exitPrice">
            <input
              :id="id"
              v-model.number="form.exitPrice"
              class="input num"
              type="number"
              step="any"
              inputmode="decimal"
              :aria-invalid="invalid"
            />
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Raison de sortie" :error="errors.exitReason">
            <select :id="id" v-model="form.exitReason" class="input" :aria-invalid="invalid">
              <option value="">—</option>
              <option v-for="reason in EXIT_REASONS" :key="reason" :value="reason">
                {{ EXIT_REASON_LABELS[reason] }}
              </option>
            </select>
          </FormField>
          <FormField v-slot="{ id, invalid }" label="Frais (€)" :error="errors.fees">
            <input
              :id="id"
              v-model.number="form.fees"
              class="input num"
              type="number"
              step="any"
              min="0"
              inputmode="decimal"
              :aria-invalid="invalid"
            />
          </FormField>
          <FormField
            v-if="isForeign"
            v-slot="{ id, invalid }"
            :label="`Taux manuel (1 ${currency} en €)`"
            hint="Vide : taux de la BCE."
            :error="errors.fxRate"
          >
            <input
              :id="id"
              v-model.number="form.fxRate"
              class="input num"
              type="number"
              step="any"
              min="0"
              inputmode="decimal"
              :placeholder="automaticRate ? formatNumber(automaticRate.rate, 4) : undefined"
              :aria-invalid="invalid"
            />
          </FormField>
        </div>
        <p
          v-if="isForeign && effectiveRate === null && !rateLoading"
          class="rate-note stale"
          role="status"
        >
          Taux BCE indisponible : saisis le taux à la main.
        </p>
        <p v-else-if="isForeign && manualRate === null && automaticRate" class="rate-note hint">
          <span :class="{ stale: staleRate }">
            1 {{ currency }} = {{ formatNumber(automaticRate.rate, 4) }} € · taux BCE du
            {{ formatShortDate(automaticRate.rateDate) }}
          </span>
        </p>
      </fieldset>

      <fieldset class="group">
        <legend>Retour d’expérience</legend>
        <div class="form-grid">
          <div class="field">
            <span class="label-like">Plan respecté ?</span>
            <div class="segmented" role="group" aria-label="Plan respecté">
              <button
                type="button"
                :aria-pressed="form.followedPlan === true"
                @click="form.followedPlan = true"
              >
                Oui
              </button>
              <button
                type="button"
                :aria-pressed="form.followedPlan === false"
                @click="form.followedPlan = false"
              >
                Non
              </button>
              <button
                type="button"
                :aria-pressed="form.followedPlan === null"
                @click="form.followedPlan = null"
              >
                —
              </button>
            </div>
          </div>
          <FormField v-slot="{ id }" label="Émotion dominante">
            <select :id="id" v-model="form.emotionId" class="input">
              <option value="">—</option>
              <option v-for="e in emotionOptions" :key="e.id" :value="e.id">{{ e.name }}</option>
            </select>
          </FormField>
          <FormField v-slot="{ id }" label="Leçon / note" span>
            <textarea :id="id" v-model="form.lesson" class="input" maxlength="2000" />
          </FormField>
          <FormField
            v-slot="{ id, invalid }"
            label="Capture (lien https)"
            :error="errors.screenshotUrl"
            span
          >
            <input
              :id="id"
              v-model="form.screenshotUrl"
              class="input"
              type="url"
              placeholder="https://www.tradingview.com/x/…"
              :aria-invalid="invalid"
            />
          </FormField>
        </div>
      </fieldset>

      <div v-if="preview" class="preview" aria-live="polite">
        <span
          >Risque (1R)
          <strong class="num">{{
            formatMoney(preview.riskAmount, { signed: false })
          }}</strong></span
        >
        <span
          >1 point =
          <strong class="num">{{
            formatMoney(pointValue * (effectiveRate ?? 1), { signed: false })
          }}</strong></span
        >
        <span
          >R:R prévu
          <strong class="num">{{
            preview.plannedRewardRisk === null
              ? '—'
              : `${formatNumber(preview.plannedRewardRisk, 2)}`
          }}</strong></span
        >
        <span v-if="preview.rMultiple !== null">
          Résultat
          <strong class="num" :class="resultClass(preview.rMultiple)"
            >{{ formatR(preview.rMultiple) }} · {{ formatMoney(preview.netPnl) }}</strong
          >
        </span>
      </div>

      <div class="form-actions">
        <button class="btn btn-primary" type="submit" :disabled="pending">
          {{ pending ? 'Enregistrement…' : 'Enregistrer' }}
        </button>
        <button class="btn btn-ghost" type="button" :disabled="pending" @click="dialog?.close()">
          Annuler
        </button>
        <ConfirmButton
          v-if="trade"
          class="push-right"
          label="Supprimer"
          confirm-label="Supprimer définitivement ?"
          :disabled="pending"
          @confirm="onDelete"
        />
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.label-like {
  font-size: 0.9375rem;
  color: var(--text-muted);
}
.preview {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
  padding: var(--space-3) var(--space-4);
  background: var(--surface-2);
  border-radius: var(--radius-sm);
  font-size: 0.9375rem;
  color: var(--text-muted);
}
.preview strong {
  margin-left: var(--space-1);
}
/* Couleur neutre seulement sans signe : ne pas écraser .gain / .loss. */
.preview strong:not(.gain):not(.loss) {
  color: var(--text);
}
.push-right {
  margin-left: auto;
}
.rate-note {
  margin: var(--space-3) 0 0;
}
.stale {
  color: var(--warn);
}
</style>
