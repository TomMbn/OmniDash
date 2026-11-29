<template>
  <div class="perfumes" :aria-busy="loading">
    <div v-if="loading" class="skeleton" />

    <p v-else-if="loadError" class="card unavailable" role="status">{{ loadError }}</p>

    <template v-else-if="loaded">
      <p v-if="writeError && !editing" class="error" role="alert">{{ writeError }}</p>

      <section class="card" aria-labelledby="owned-title">
        <div class="section-head">
          <h2 id="owned-title" class="card-title">Mes flacons</h2>
          <button class="shop-btn shop-btn--dark" :disabled="busy" aria-label="Ajouter un flacon" @click="openForm({ status: 'possede' })">
            <Plus :size="16" stroke-width="2" aria-hidden="true" />
            Ajouter
          </button>
        </div>

        <ul v-if="owned.length" class="list list--owned">
          <li v-for="item in owned" :key="item.id" class="perfume">
            <h3 class="perfume-name">
              {{ item.name }}
              <span v-if="item.brand" class="perfume-brand">{{ item.brand }}</span>
            </h3>
            <p v-if="wearTags(item)" class="meta">{{ wearTags(item) }}</p>

            <dl v-if="detailsOf(item, WEAR_DETAILS).length" class="details">
              <div v-for="detail in detailsOf(item, WEAR_DETAILS)" :key="detail.key">
                <dt>{{ detail.label }}</dt>
                <dd>{{ item[detail.key] }}</dd>
              </div>
            </dl>

            <ul v-if="safeSources(item.sources).length" class="sources" :aria-label="`Sources : ${item.name}`">
              <li v-for="(source, index) in safeSources(item.sources)" :key="index">
                <a :href="source.url" target="_blank" rel="noopener noreferrer">
                  {{ source.label }}
                  <ExternalLink :size="14" stroke-width="1.75" aria-hidden="true" />
                </a>
              </li>
            </ul>

            <div class="actions">
              <button class="shop-btn" :disabled="busy" :aria-label="`Je ne l'ai plus : ${item.name}`" @click="release(item)">
                Je ne l'ai plus
              </button>
              <button class="shop-btn" :disabled="busy" :aria-label="`Modifier ${item.name}`" @click="openForm(item)">
                <Pencil :size="16" stroke-width="1.75" aria-hidden="true" /> Modifier
              </button>
              <button class="shop-btn" :disabled="busy" :aria-label="`Supprimer ${item.name}`" @click="confirmRemove(item)">
                <Trash2 :size="16" stroke-width="1.75" aria-hidden="true" /> Supprimer
              </button>
            </div>
          </li>
        </ul>
        <p v-else class="meta">Aucun flacon pour le moment.</p>
      </section>

      <section class="card" aria-labelledby="spotted-title">
        <h2 id="spotted-title" class="card-title">Repérés</h2>

        <details v-for="group in groups" :key="group.id" class="group">
          <summary>
            <ChevronRight class="chevron" :size="18" stroke-width="2" aria-hidden="true" />
            <span>{{ group.label }} ({{ group.items.length }})</span>
          </summary>

          <ul class="list">
            <li v-for="item in group.items" :key="item.id" class="perfume">
              <h3 class="perfume-name">
                {{ item.name }}
                <span v-if="item.brand" class="perfume-brand">{{ item.brand }}</span>
              </h3>
              <p v-if="wearTags(item)" class="meta">{{ wearTags(item) }}</p>
              <p v-if="scoreLine(item)" class="score">{{ scoreLine(item) }}</p>
              <p v-if="scoreLine(item) && item.surveyed_on" class="meta">Relevé le {{ frenchDate(item.surveyed_on) }}</p>

              <dl v-if="detailsOf(item, SURVEY_DETAILS).length" class="details">
                <div v-for="detail in detailsOf(item, SURVEY_DETAILS)" :key="detail.key">
                  <dt>{{ detail.label }}</dt>
                  <dd>{{ item[detail.key] }}</dd>
                </div>
              </dl>

              <ul v-if="safeSources(item.sources).length" class="sources" :aria-label="`Sources : ${item.name}`">
                <li v-for="(source, index) in safeSources(item.sources)" :key="index">
                  <a :href="source.url" target="_blank" rel="noopener noreferrer">
                    {{ source.label }}
                    <ExternalLink :size="14" stroke-width="1.75" aria-hidden="true" />
                  </a>
                </li>
              </ul>

              <div class="actions">
                <button class="shop-btn shop-btn--dark" :disabled="busy" :aria-label="`Je l'ai : ${item.name}`" @click="acquire(item)">
                  Je l'ai
                </button>
                <button class="shop-btn" :disabled="busy" :aria-label="`Modifier ${item.name}`" @click="openForm(item)">
                  <Pencil :size="16" stroke-width="1.75" aria-hidden="true" /> Modifier
                </button>
                <button class="shop-btn" :disabled="busy" :aria-label="`Supprimer ${item.name}`" @click="confirmRemove(item)">
                  <Trash2 :size="16" stroke-width="1.75" aria-hidden="true" /> Supprimer
                </button>
              </div>
            </li>
          </ul>
        </details>

        <p v-if="!groups.length" class="meta">Aucun parfum repéré.</p>
      </section>

      <PerfumeDialog :item="editing" :saving="busy" :error="writeError" @save="submit" @close="closeForm" />
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ChevronRight, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import PerfumeDialog from '@/components/dressing/PerfumeDialog.vue'
import { useConfirm } from '@/composables/useConfirm'
import { usePerfumes } from '@/composables/usePerfumes'
import { OCCASIONS, SEASONS, ownedOf, safeSources, scoreLine, spottedGroups } from '@/utils/dressing/perfumes'
import '@/components/shopping/shopping.css'

const WEAR_DETAILS = [
  { key: 'sprays', label: 'Vaporisations' },
  { key: 'zones', label: 'Où' },
  { key: 'tip', label: 'Conseil' },
]
const SURVEY_DETAILS = [
  { key: 'pros', label: 'Pour' },
  { key: 'cons', label: 'Contre' },
  { key: 'price_note', label: 'Prix relevé' },
]

const { askConfirm } = useConfirm()
const {
  items, loading, loaded, loadError, writeError, clearWriteError, load, save, setOwned, remove,
} = usePerfumes()

const owned = computed(() => ownedOf(items.value))
const groups = computed(() => spottedGroups(items.value))

const editing = ref(null)
const busy = ref(false)

const wearTags = (item) => {
  const seasons = SEASONS.filter((s) => item.seasons?.includes(s.id)).map((s) => s.label)
  const occasions = OCCASIONS.filter((o) => item.occasions?.includes(o))
  return [seasons, occasions].filter((list) => list.length).map((list) => list.join(', ')).join(' · ')
}

const detailsOf = (item, fields) => fields.filter(({ key }) => item[key])

// La date est lue sans fuseau horaire pour ne pas changer de jour.
const frenchDate = (iso) => String(iso).split('-').reverse().join('/')

// Une seule écriture à la fois : les boutons attendent la réponse.
const whileBusy = async (task) => {
  if (busy.value) return false
  busy.value = true
  try {
    return await task()
  } finally {
    busy.value = false
  }
}

const openForm = (item) => {
  clearWriteError()
  editing.value = item
}

const closeForm = () => {
  clearWriteError()
  editing.value = null
}

// En cas d'échec, la fenêtre reste ouverte avec la saisie.
const submit = async (row) => {
  if (await whileBusy(() => save(row, editing.value.id))) editing.value = null
}

const acquire = async (item) => {
  const saved = await whileBusy(() => setOwned(item, true))
  // Une fenêtre déjà ouverte garde sa saisie.
  if (saved && !editing.value) openForm(saved)
}

const release = (item) => whileBusy(() => setOwned(item, false))

const confirmRemove = async (item) => {
  if (await askConfirm({ title: `Supprimer « ${item.name} » ?`, detail: 'Cette action est définitive.' })) {
    await whileBusy(() => remove(item))
  }
}

onMounted(load)
</script>

<style scoped>
.perfumes {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--bg-raised);
}

.card-title { font-size: var(--text-lg); font-weight: 600; letter-spacing: -0.01em; }

.unavailable { font-size: var(--text-sm); color: var(--text-secondary); }

.error {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--status-error-dim);
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--status-error);
}

.section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); }

.list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  column-gap: var(--space-5);
  margin: 0;
  padding: 0;
  list-style: none;
}

.perfume {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-3) 0;
  border-top: 1px solid var(--border-subtle);
  overflow-wrap: anywhere;
}

.perfume-name { font-size: var(--text-sm); font-weight: 600; }
.perfume-brand { margin-left: var(--space-2); font-size: var(--text-2xs); font-weight: 500; color: var(--text-secondary); }

.meta { font-size: var(--text-2xs); font-weight: 500; color: var(--text-secondary); }

.score { font-size: var(--text-xs); font-weight: 500; font-variant-numeric: tabular-nums; }

.details { display: flex; flex-direction: column; gap: var(--space-2); margin: 0; }
.details dt { font-size: var(--text-2xs); font-weight: 600; color: var(--module-dress); }
.details dd { margin: 0; font-size: var(--text-xs); line-height: 1.55; white-space: pre-line; }

.sources { display: flex; flex-wrap: wrap; column-gap: var(--space-4); margin: 0; padding: 0; list-style: none; }
.sources li { min-width: 0; }
.sources a {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: 44px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-primary);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.sources svg { flex-shrink: 0; }

.actions { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; }

.group { min-width: 0; border-top: 1px solid var(--border-subtle); }
.group summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 48px;
  list-style: none;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}
.group summary::-webkit-details-marker { display: none; }
.chevron { flex-shrink: 0; color: var(--text-secondary); transition: transform var(--dur-fast) var(--ease-out); }
.group[open] .chevron { transform: rotate(90deg); }

.skeleton {
  height: 320px;
  border-radius: var(--radius-lg);
  background: linear-gradient(90deg, var(--bg-overlay) 25%, var(--bg-muted) 50%, var(--bg-overlay) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.6s ease-in-out infinite;
}

@keyframes shimmer {
  0%   { background-position: -200% 0; }
  100% { background-position:  200% 0; }
}

@media (min-width: 768px) {
  .card { padding: 20px; }
  .list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (min-width: 1100px) {
  .perfumes { gap: var(--space-4); }
  .card-title { font-size: var(--text-xl); }
}
</style>
