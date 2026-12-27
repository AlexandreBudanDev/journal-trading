<script setup lang="ts">
import { ACCOUNT_CURRENCY, CURRENCIES, type Currency, type Instrument } from '@tj/shared'

/** Actifs tradés : symbole du courtier, valeur du point et devise (indispensables au calcul du risque). */
const { instruments, refresh } = useReferentials()

const draft = reactive({
  symbol: '',
  name: '',
  pointValue: 1 as number | '',
  currency: ACCOUNT_CURRENCY as Currency,
  marketSymbol: '',
})
const errors = ref<Record<string, string>>({})
const message = ref<string | null>(null)
const pending = ref(false)

async function run(action: () => Promise<unknown>, fallback: string): Promise<boolean> {
  pending.value = true
  message.value = null
  errors.value = {}
  try {
    await action()
    await refresh()
    return true
  } catch (error) {
    message.value = apiErrorMessage(error, fallback)
    errors.value = fieldErrorsFrom(apiErrorDetails(error))
    return false
  } finally {
    pending.value = false
  }
}

async function add(): Promise<void> {
  const ok = await run(
    () =>
      api('/instruments', {
        method: 'POST',
        body: {
          symbol: draft.symbol,
          name: textOrNull(draft.name),
          pointValue: numberOrNull(draft.pointValue) ?? 1,
          currency: draft.currency,
          marketSymbol: textOrNull(draft.marketSymbol),
        },
      }),
    'Ajout impossible.',
  )
  if (ok) {
    Object.assign(draft, {
      symbol: '',
      name: '',
      pointValue: 1,
      currency: ACCOUNT_CURRENCY,
      marketSymbol: '',
    })
  }
}

function update(
  instrument: Instrument,
  changes: Partial<
    Pick<Instrument, 'pointValue' | 'name' | 'isActive' | 'currency' | 'marketSymbol'>
  >,
): Promise<boolean> {
  return run(
    () => api(`/instruments/${instrument.id}`, { method: 'PATCH', body: changes }),
    'Modification impossible.',
  )
}

async function onCurrencyChange(instrument: Instrument, event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement
  // En cas de refus, la liste ne doit pas afficher une devise qui n'a pas été enregistrée.
  const ok = await update(instrument, { currency: select.value as Currency })
  if (!ok) select.value = instrument.currency
}

async function onMarketSymbolChange(instrument: Instrument, event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const marketSymbol = textOrNull(input.value)
  if (marketSymbol === instrument.marketSymbol) return
  const ok = await update(instrument, { marketSymbol })
  if (!ok) input.value = instrument.marketSymbol ?? ''
}

function onPointValueChange(instrument: Instrument, event: Event): void {
  const value = numberOrNull((event.target as HTMLInputElement).valueAsNumber)
  if (value !== null && value > 0 && value !== instrument.pointValue)
    void update(instrument, { pointValue: value })
}
</script>

<template>
  <article class="card">
    <div class="section-title">
      <h2>Actifs</h2>
      <span class="hint"
        >Valeur du point : gain pour 1 point de mouvement et 1 unité, dans la devise de l’actif.
        Changer de devise reconvertit ses trades : ajuste aussi la valeur du point. Symbole marché :
        identifiant Capital.com de l’actif (ex. OIL_BRENT, GOLD, US100), pour les graphiques.</span
      >
    </div>
    <p v-if="message" class="alert-error" role="alert">{{ message }}</p>

    <div v-if="instruments.length" class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th>Symbole</th>
            <th>Nom</th>
            <th class="num">Valeur du point</th>
            <th>Devise</th>
            <th>Symbole marché</th>
            <th>Statut</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="instrument in instruments"
            :key="instrument.id"
            :class="{ muted: !instrument.isActive }"
          >
            <td>
              <strong>{{ instrument.symbol }}</strong>
            </td>
            <td>{{ instrument.name ?? '—' }}</td>
            <td class="num">
              <input
                class="input input-inline num"
                type="number"
                min="0"
                step="any"
                :value="instrument.pointValue"
                :aria-label="`Valeur du point de ${instrument.symbol}`"
                :disabled="pending"
                @change="onPointValueChange(instrument, $event)"
              />
            </td>
            <td>
              <select
                class="input select-inline"
                :value="instrument.currency"
                :aria-label="`Devise de ${instrument.symbol}`"
                :disabled="pending"
                @change="onCurrencyChange(instrument, $event)"
              >
                <option v-for="currency in CURRENCIES" :key="currency" :value="currency">
                  {{ currency }}
                </option>
              </select>
            </td>
            <td>
              <input
                class="input input-symbol"
                :value="instrument.marketSymbol ?? ''"
                maxlength="32"
                spellcheck="false"
                :aria-label="`Symbole marché de ${instrument.symbol}`"
                :disabled="pending"
                @change="onMarketSymbolChange(instrument, $event)"
              />
            </td>
            <td>
              <button
                class="btn btn-ghost btn-sm"
                type="button"
                :disabled="pending"
                @click="update(instrument, { isActive: !instrument.isActive })"
              >
                {{ instrument.isActive ? 'Désactiver' : 'Réactiver' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="muted">
      Aucun actif : ajoute ceux que tu trades chez ton courtier (ex. FRA40, EURUSD).
    </p>

    <form class="add-form" novalidate @submit.prevent="add">
      <FormField v-slot="{ id, invalid }" label="Symbole" :error="errors.symbol">
        <input
          :id="id"
          v-model="draft.symbol"
          class="input"
          placeholder="FRA40"
          maxlength="32"
          required
          :aria-invalid="invalid"
        />
      </FormField>
      <FormField v-slot="{ id }" label="Nom (optionnel)">
        <input
          :id="id"
          v-model="draft.name"
          class="input"
          placeholder="CAC 40 (CFD)"
          maxlength="100"
        />
      </FormField>
      <FormField v-slot="{ id, invalid }" label="Valeur du point" :error="errors.pointValue">
        <input
          :id="id"
          v-model.number="draft.pointValue"
          class="input num"
          type="number"
          min="0"
          step="any"
          :aria-invalid="invalid"
        />
      </FormField>
      <FormField v-slot="{ id }" label="Devise de cotation">
        <select :id="id" v-model="draft.currency" class="input">
          <option v-for="currency in CURRENCIES" :key="currency" :value="currency">
            {{ currency }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id, invalid }" label="Symbole marché" :error="errors.marketSymbol">
        <input
          :id="id"
          v-model="draft.marketSymbol"
          class="input"
          placeholder="OIL_BRENT"
          maxlength="32"
          spellcheck="false"
          :aria-invalid="invalid"
        />
      </FormField>
      <button class="btn btn-primary" type="submit" :disabled="pending || !draft.symbol.trim()">
        Ajouter
      </button>
    </form>
  </article>
</template>

<style scoped>
.add-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(10.7rem, 100%), 1fr));
  align-items: end;
  gap: var(--space-4);
  margin-top: var(--space-6);
}
.input-inline {
  width: 8rem;
  height: var(--control-sm);
  /* À droite : la place des flèches de nombre. */
  padding: 0 var(--space-8) 0 var(--space-2);
  text-align: right;
}
.input-symbol {
  width: 9rem;
  height: var(--control-sm);
  padding: 0 var(--space-2);
}
.select-inline {
  width: 5.9rem;
  height: var(--control-sm);
  padding: 0 var(--space-2);
}
</style>
