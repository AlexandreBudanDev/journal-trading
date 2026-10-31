<script setup lang="ts">
/**
 * Action destructive en deux clics, sans boîte de dialogue du navigateur :
 * le premier clic arme le bouton, le second confirme (désarmé automatiquement après 4 s).
 */
const props = defineProps<{ label: string; confirmLabel?: string; disabled?: boolean }>()
const emit = defineEmits<{ confirm: [] }>()

const armed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function onClick(): void {
  if (armed.value) {
    clearTimeout(timer)
    armed.value = false
    emit('confirm')
    return
  }
  armed.value = true
  timer = setTimeout(() => (armed.value = false), 4000)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button type="button" class="btn btn-sm btn-danger" :disabled="props.disabled" @click="onClick">
    {{ armed ? (props.confirmLabel ?? 'Confirmer ?') : props.label }}
  </button>
</template>
