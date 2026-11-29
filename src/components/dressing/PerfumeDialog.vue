<template>
  <dialog
    ref="dialog"
    class="shop-dialog"
    aria-labelledby="perfume-dialog-title"
    @cancel.prevent="close"
    @close="onClose"
  >
    <form v-if="draft" novalidate @submit.prevent="submit">
      <h2 id="perfume-dialog-title">{{ item?.id ? 'Modifier le parfum' : 'Nouveau flacon' }}</h2>

      <div class="shop-form-grid">
        <label class="shop-field shop-field--wide">
          <span>Nom</span>
          <input v-model="draft.name" class="shop-input" required maxlength="140">
        </label>
        <label class="shop-field">
          <span>Marque</span>
          <input v-model="draft.brand" class="shop-input" maxlength="80">
        </label>
        <label class="shop-field">
          <span>Catégorie</span>
          <select v-model="draft.category" class="shop-input">
            <option value="">Sans catégorie</option>
            <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ c.label }}</option>
          </select>
        </label>
      </div>

      <fieldset class="checks">
        <legend>Saisons</legend>
        <label v-for="season in SEASONS" :key="season.id" class="check">
          <input v-model="draft.seasons" type="checkbox" :value="season.id">
          {{ season.label }}
        </label>
      </fieldset>

      <fieldset class="checks">
        <legend>Occasions</legend>
        <label v-for="occasion in OCCASIONS" :key="occasion" class="check">
          <input v-model="draft.occasions" type="checkbox" :value="occasion">
          {{ occasion }}
        </label>
      </fieldset>

      <div class="shop-form-grid">
        <label v-for="field in WEAR_FIELDS" :key="field.key" class="shop-field shop-field--wide">
          <span>{{ field.label }}</span>
          <textarea v-model="draft[field.key]" class="shop-input long" rows="1" @input="fit($event.target)" />
        </label>

        <label v-for="field in SCORE_FIELDS" :key="field.key" class="shop-field shop-field--wide">
          <span>{{ field.label }}</span>
          <textarea v-model="draft[field.key]" class="shop-input long" rows="1" @input="fit($event.target)" />
        </label>

        <!-- La saisie reste en texte : une valeur mal tapée ne doit pas être arrondie ni effacée. -->
        <label v-for="field in COUNT_INPUTS" :key="field.key" class="shop-field">
          <span>{{ field.label }}</span>
          <input
            :value="draft[field.key]"
            :data-count="field.key"
            class="shop-input"
            type="number"
            inputmode="numeric"
            min="0"
            step="1"
            @input="draft[field.key] = $event.target.value"
          >
        </label>
        <label class="shop-field">
          <span>Date du relevé</span>
          <input v-model="draft.surveyed_on" class="shop-input" type="date">
        </label>

        <label v-for="field in SURVEY_FIELDS" :key="field.key" class="shop-field shop-field--wide">
          <span>{{ field.label }}</span>
          <textarea v-model="draft[field.key]" class="shop-input long" rows="1" @input="fit($event.target)" />
        </label>
      </div>

      <p v-if="invalid || error" class="dialog-error" role="alert">{{ invalid || error }}</p>

      <div class="shop-dialog-actions">
        <button type="button" class="shop-btn" :disabled="saving" @click="close">Annuler</button>
        <button type="submit" class="shop-btn shop-btn--dark" :disabled="saving">
          {{ saving ? 'Enregistrement…' : 'Enregistrer' }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { CATEGORIES, OCCASIONS, SEASONS, toDraft, toRow } from '@/utils/dressing/perfumes'

const WEAR_FIELDS = [
  { key: 'sprays', label: 'Vaporisations' },
  { key: 'zones', label: 'Où vaporiser' },
  { key: 'tip', label: 'Conseil' },
]
const SCORE_FIELDS = [
  { key: 'parfumo', label: 'Note Parfumo' },
  { key: 'fragrantica', label: 'Note Fragrantica' },
]
const COUNT_INPUTS = [
  { key: 'parfumo_count', label: 'Avis Parfumo' },
  { key: 'fragrantica_count', label: 'Avis Fragrantica' },
]
const SURVEY_FIELDS = [
  { key: 'pros', label: 'Pour' },
  { key: 'cons', label: 'Contre ou alerte' },
  { key: 'price_note', label: 'Prix relevé' },
]

const props = defineProps({
  item: { type: Object, default: null },
  saving: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
const emit = defineEmits(['save', 'close'])

const dialog = ref(null)
const draft = ref(null)
const invalid = ref('')

// Les textes longs s'affichent en entier.
const fit = (el) => {
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}

const sync = async () => {
  invalid.value = ''
  if (!props.item) {
    draft.value = null
    if (dialog.value?.open) dialog.value.close()
    return
  }
  draft.value = toDraft(props.item)
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
  await nextTick()
  dialog.value?.querySelectorAll('.long').forEach(fit)
}

watch(() => props.item, sync)
onMounted(sync)

const close = () => {
  if (!props.saving) emit('close')
}

// Le navigateur peut fermer la fenêtre de lui-même (touche Échap répétée).
// Pendant un enregistrement, elle se rouvre pour garder la saisie en cas d'échec.
const onClose = () => {
  if (!props.item || dialog.value?.open) return
  if (props.saving) dialog.value.showModal()
  else emit('close')
}

const isCount = (value) => value === '' || /^\d+$/.test(String(value))

const submit = (event) => {
  if (props.saving) return
  const form = event.target
  const badCount = COUNT_INPUTS.find(({ key }) =>
    form.querySelector(`[data-count="${key}"]`).validity.badInput || !isCount(draft.value[key]))
  if (badCount) {
    invalid.value = `${badCount.label} : écris un nombre entier, sans point ni virgule.`
    return
  }
  if (form.querySelector('input[type="date"]').validity.badInput) {
    invalid.value = 'Date du relevé incomplète.'
    return
  }
  const row = toRow(draft.value)
  if (!row) {
    invalid.value = 'Le nom est obligatoire.'
    return
  }
  invalid.value = ''
  emit('save', row)
}
</script>

<style scoped>
.checks { display: flex; flex-wrap: wrap; gap: var(--space-2); min-width: 0; margin: 0; padding: 0; border: none; }
.checks legend { margin-bottom: var(--space-1); font-size: var(--text-2xs); font-weight: 500; color: var(--text-secondary); }

.check {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  padding: 0 var(--space-4);
  border-radius: var(--radius-pill);
  background: var(--bg-overlay);
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
}
.check input { width: 18px; height: 18px; accent-color: var(--accent); }

.long { overflow: hidden; line-height: 1.4; resize: none; }

.shop-dialog p.dialog-error {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--status-error-dim);
  font-weight: 500;
  color: var(--status-error);
}
</style>
