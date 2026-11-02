<script setup lang="ts">
import {
  ACCESSIBILITY_KEYS,
  COLOR_VISIONS,
  DEFAULT_PREFERENCES,
  TEXT_SCALES,
  type UserPreferences,
} from '@tj/shared'

/** Réglages d'accessibilité : effet immédiat, visible dans l'aperçu, et suivis sur tous les appareils. */
const { preferences, update, resetAccessibility } = usePreferences()

// Un réglage du système ne se contredit pas ici : l'interrupteur l'affiche actif et verrouillé.
const systemMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const systemContrast = useMediaQuery('(prefers-contrast: more)')
const systemTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)')
const SYSTEM_HINT = 'Déjà demandé par ton système : toujours actif.'

const TEXT_OPTIONS = TEXT_SCALES.map((value) => ({ value, label: `${value} %` }))

const FONT_OPTIONS = [
  { value: 'default', label: 'Inter Tight', hint: 'Police du journal' },
  { value: 'legible', label: 'Atkinson', hint: 'Lettres très distinctes (malvoyance)' },
  { value: 'dyslexic', label: 'OpenDyslexic', hint: 'Pensée pour la dyslexie' },
] as const satisfies readonly {
  value: UserPreferences['readingFont']
  label: string
  hint: string
}[]

const VISION_DETAILS: Record<UserPreferences['colorVision'], { label: string; hint: string }> = {
  standard: { label: 'Standard', hint: 'Vert et terre cuite' },
  protanopia: { label: 'Protanopie', hint: 'Rouge peu perçu' },
  deuteranopia: { label: 'Deutéranopie', hint: 'Vert peu perçu' },
  tritanopia: { label: 'Tritanopie', hint: 'Bleu et jaune confondus' },
  achromatopsia: { label: 'Achromatopsie', hint: 'Aucune couleur perçue' },
}
const VISION_OPTIONS = COLOR_VISIONS.map((value) => ({ value, ...VISION_DETAILS[value] }))

const BACKGROUND_OPTIONS = [
  { value: 'animated', label: 'Animé' },
  { value: 'still', label: 'Figé' },
  { value: 'none', label: 'Aucun' },
] as const satisfies readonly { value: UserPreferences['background']; label: string }[]

const SHORTCUTS = [
  { keys: 'Tab, Maj + Tab', action: 'Passer d’un élément à l’autre' },
  { keys: 'Entrée, Espace', action: 'Activer le bouton ou l’option' },
  { keys: 'Flèches', action: 'Parcourir le calendrier et les options d’un choix' },
  { keys: 'Échap', action: 'Fermer une fenêtre ou une liste' },
] as const

const signalsForced = computed(() => preferences.value.colorVision !== 'standard')
const isDefault = computed(() =>
  ACCESSIBILITY_KEYS.every((key) => preferences.value[key] === DEFAULT_PREFERENCES[key]),
)
</script>

<template>
  <section id="accessibilite" class="accessibility" aria-labelledby="a11y-title">
    <div class="a11y-head">
      <div>
        <h2 id="a11y-title">Accessibilité</h2>
        <p class="hint">
          Chaque réglage s’applique tout de suite, partout dans le journal, et te suit sur tes
          appareils.
        </p>
      </div>
      <ConfirmButton
        label="Tout réinitialiser"
        confirm-label="Confirmer ?"
        :disabled="isDefault"
        @confirm="resetAccessibility"
      />
    </div>

    <div class="a11y-layout">
      <div class="a11y-groups">
        <section class="card profile-section" aria-labelledby="a11y-text">
          <h3 id="a11y-text">Texte et lecture</h3>
          <PreferenceChoice
            legend="Taille du texte"
            hint="Les boutons et les champs suivent le texte. Sous 100 %, tout se resserre, comme un dézoom."
            :options="TEXT_OPTIONS"
            :model-value="preferences.textScale"
            @update:model-value="update({ textScale: $event })"
          />
          <PreferenceChoice
            legend="Police"
            :options="FONT_OPTIONS"
            :model-value="preferences.readingFont"
            @update:model-value="update({ readingFont: $event })"
          >
            <template #option="{ option }">
              <span class="font-sample" :data-font-sample="option.value" aria-hidden="true"
                >Aa 1 l I</span
              >
            </template>
          </PreferenceChoice>
          <div class="switches">
            <PreferenceSwitch
              label="Texte aéré"
              hint="Plus d’espace entre les lignes, les lettres et les mots."
              :model-value="preferences.wideSpacing"
              @update:model-value="update({ wideSpacing: $event })"
            />
            <PreferenceSwitch
              label="Texte en gras"
              :model-value="preferences.boldText"
              @update:model-value="update({ boldText: $event })"
            />
            <PreferenceSwitch
              label="Souligner les liens"
              :model-value="preferences.underlineLinks"
              @update:model-value="update({ underlineLinks: $event })"
            />
          </div>
        </section>

        <section class="card profile-section" aria-labelledby="a11y-colors">
          <h3 id="a11y-colors">Couleurs et contraste</h3>
          <PreferenceChoice
            legend="Vision des couleurs"
            hint="Change les couleurs des gains et des pertes pour qu’elles restent bien séparées."
            :options="VISION_OPTIONS"
            :model-value="preferences.colorVision"
            @update:model-value="update({ colorVision: $event })"
          >
            <template #option="{ option }">
              <span class="pair" :data-vision-sample="option.value" aria-hidden="true">
                <span class="dot dot-gain" /><span class="dot dot-loss" />
              </span>
            </template>
          </PreferenceChoice>
          <div class="switches">
            <PreferenceSwitch
              label="Symboles ▲ ▼ sur les résultats"
              :hint="
                signalsForced
                  ? 'Toujours actifs avec une palette adaptée.'
                  : 'Gains et pertes se lisent sans dépendre de la couleur.'
              "
              :model-value="preferences.signalSymbols || signalsForced"
              :disabled="signalsForced"
              @update:model-value="update({ signalSymbols: $event })"
            />
            <PreferenceSwitch
              label="Contraste élevé"
              :hint="
                systemContrast ? SYSTEM_HINT : 'Texte plus clair, contours marqués, fond noir.'
              "
              :model-value="preferences.highContrast || systemContrast"
              :disabled="systemContrast"
              @update:model-value="update({ highContrast: $event })"
            />
            <PreferenceSwitch
              label="Surfaces opaques"
              :hint="
                systemTransparency ? SYSTEM_HINT : 'Le fond ne transparaît plus sous le texte.'
              "
              :model-value="preferences.solidSurfaces || systemTransparency"
              :disabled="systemTransparency"
              @update:model-value="update({ solidSurfaces: $event })"
            />
          </div>
        </section>

        <section class="card profile-section" aria-labelledby="a11y-motion">
          <h3 id="a11y-motion">Mouvement</h3>
          <div class="switches">
            <PreferenceSwitch
              label="Réduire les animations"
              :hint="systemMotion ? SYSTEM_HINT : 'Retire transitions, fond animé et reflets.'"
              :model-value="preferences.reduceMotion || systemMotion"
              :disabled="systemMotion"
              @update:model-value="update({ reduceMotion: $event })"
            />
            <PreferenceSwitch
              label="Reflets et inclinaison au survol"
              :model-value="preferences.surfaceEffects"
              @update:model-value="update({ surfaceEffects: $event })"
            />
          </div>
          <PreferenceChoice
            legend="Fond de l’application"
            :options="BACKGROUND_OPTIONS"
            :model-value="preferences.background"
            @update:model-value="update({ background: $event })"
          />
        </section>

        <section class="card profile-section" aria-labelledby="a11y-keyboard">
          <h3 id="a11y-keyboard">Clavier et pointage</h3>
          <div class="switches">
            <PreferenceSwitch
              label="Focus très visible"
              hint="Un contour épais autour de l’élément atteint au clavier."
              :model-value="preferences.strongFocus"
              @update:model-value="update({ strongFocus: $event })"
            />
            <PreferenceSwitch
              label="Cibles agrandies"
              hint="Boutons, champs et lignes plus hauts, pour viser moins finement."
              :model-value="preferences.largeTargets"
              @update:model-value="update({ largeTargets: $event })"
            />
          </div>
          <dl class="shortcuts">
            <div v-for="shortcut in SHORTCUTS" :key="shortcut.keys">
              <dt>{{ shortcut.keys }}</dt>
              <dd>{{ shortcut.action }}</dd>
            </div>
          </dl>
          <p class="hint">
            En tête de chaque page, la touche Tab fait d’abord apparaître « Aller au contenu ».
          </p>
        </section>
      </div>

      <AccessibilityPreview class="a11y-preview" />
    </div>
  </section>
</template>

<style scoped>
.accessibility {
  /* Seuil en rem ci-dessous : avec un grand texte, l'aperçu repasse au-dessus des réglages. */
  container-type: inline-size;
  scroll-margin-top: 96px;
}
.a11y-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-5);
}
.a11y-head h2 {
  margin: 0 0 var(--space-1);
  font-size: 1.25rem;
}
.a11y-head p {
  margin: 0;
}
.a11y-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
}
.a11y-groups {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
  min-width: 0;
}
.a11y-preview {
  order: -1;
}
@container (min-width: 58rem) {
  .a11y-layout {
    grid-template-columns: minmax(0, 1fr) minmax(0, 24rem);
    align-items: start;
  }
  .a11y-preview {
    order: 0;
    position: sticky;
    top: 96px;
  }
}
.switches {
  display: grid;
  gap: var(--space-1);
}
.font-sample {
  font-size: 1.2rem;
  font-weight: 400;
}
[data-font-sample='default'] {
  font-family: 'Inter Tight Variable', ui-sans-serif, system-ui, sans-serif;
}
[data-font-sample='legible'] {
  font-family: var(--font-legible);
}
[data-font-sample='dyslexic'] {
  font-family: var(--font-dyslexic);
}
.pair {
  display: flex;
  gap: var(--space-1);
  margin-bottom: var(--space-1);
}
.dot {
  width: 1rem;
  height: 1rem;
  border-radius: 50%;
}
/* Pastilles : les couleurs réelles de chaque palette, quelle que soit celle active. */
[data-vision-sample='standard'] .dot-gain {
  background: var(--swatch-gain);
}
[data-vision-sample='standard'] .dot-loss {
  background: var(--swatch-loss);
}
[data-vision-sample='protanopia'] .dot-gain,
[data-vision-sample='deuteranopia'] .dot-gain {
  background: var(--cvd-red-green-gain);
}
[data-vision-sample='protanopia'] .dot-loss,
[data-vision-sample='deuteranopia'] .dot-loss {
  background: var(--cvd-red-green-loss);
}
[data-vision-sample='tritanopia'] .dot-gain {
  background: var(--cvd-blue-yellow-gain);
}
[data-vision-sample='tritanopia'] .dot-loss {
  background: var(--cvd-blue-yellow-loss);
}
[data-vision-sample='achromatopsia'] .dot-gain {
  background: var(--cvd-mono-gain);
}
[data-vision-sample='achromatopsia'] .dot-loss {
  background: var(--cvd-mono-loss);
}
.shortcuts {
  display: grid;
  gap: var(--space-2);
  margin: 0;
}
.shortcuts div {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}
.shortcuts dt {
  min-width: 9rem;
  font-weight: 700;
}
.shortcuts dd {
  margin: 0;
  color: var(--text-muted);
}
</style>
