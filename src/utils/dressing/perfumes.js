// Logique des parfums du dressing, sans dépendance à Vue ni à Supabase.

export const SEASONS = [
  { id: 'printemps', label: 'Printemps' },
  { id: 'ete', label: 'Été' },
  { id: 'automne', label: 'Automne' },
  { id: 'hiver', label: 'Hiver' },
]

// Daily est un repère « tous les jours » ; les autres sont des occasions.
export const OCCASIONS = ['Daily', 'Travail', 'Sport', 'Soirée', 'Détente', 'Habillé']

export const CATEGORIES = [
  { id: 'travail', label: 'Cours et travail' },
  { id: 'soiree', label: 'Soirées, quand il fait froid' },
  { id: 'beaux-jours', label: 'Beaux jours' },
  { id: 'originaux', label: 'Originaux et habillés' },
]

const SEASON_IDS = SEASONS.map((s) => s.id)
const CATEGORY_IDS = CATEGORIES.map((c) => c.id)

const TEXT_FIELDS = [
  'brand', 'sprays', 'zones', 'tip', 'parfumo', 'fragrantica', 'pros', 'cons', 'price_note', 'surveyed_on',
]
const COUNT_FIELDS = ['parfumo_count', 'fragrantica_count']

// L'ordre vient de la position, jamais des nombres d'avis.
const byPosition = (a, b) =>
  (a.position ?? 0) - (b.position ?? 0) || String(a.name).localeCompare(String(b.name), 'fr')

export const ownedOf = (items) => items.filter((i) => i.status === 'possede').sort(byPosition)

export const spottedGroups = (items) => {
  const spotted = items.filter((i) => i.status === 'repere').sort(byPosition)
  const groups = CATEGORIES.map((c) => ({ ...c, items: spotted.filter((i) => i.category === c.id) }))
  groups.push({ id: 'autres', label: 'Sans catégorie', items: spotted.filter((i) => !CATEGORY_IDS.includes(i.category)) })
  return groups.filter((g) => g.items.length)
}

export const statusPatch = (owned) => ({ status: owned ? 'possede' : 'repere' })

const textOrNull = (value) => String(value ?? '').trim() || null

const countOrNull = (value) => {
  const digits = String(value ?? '').replace(/\s/g, '')
  return /^\d+$/.test(digits) ? Number(digits) : null
}

const knownOnly = (values, known) => known.filter((v) => values?.includes(v))

const listOf = (value) => (Array.isArray(value) ? [...value] : [])

export const toDraft = (item) => ({
  name: item?.name ?? '',
  status: item?.status ?? 'repere',
  category: item?.category ?? '',
  seasons: listOf(item?.seasons),
  occasions: listOf(item?.occasions),
  sources: listOf(item?.sources),
  ...Object.fromEntries([...TEXT_FIELDS, ...COUNT_FIELDS].map((key) => [key, item?.[key] ?? ''])),
})

export const toRow = (draft) => {
  const name = textOrNull(draft.name)
  if (!name) return null
  return {
    name,
    ...statusPatch(draft.status === 'possede'),
    category: CATEGORY_IDS.includes(draft.category) ? draft.category : null,
    seasons: knownOnly(draft.seasons, SEASON_IDS),
    occasions: knownOnly(draft.occasions, OCCASIONS),
    // Les sources ne se modifient pas dans le formulaire : elles sont conservées telles quelles.
    sources: listOf(draft.sources),
    ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, textOrNull(draft[key])])),
    ...Object.fromEntries(COUNT_FIELDS.map((key) => [key, countOrNull(draft[key])])),
  }
}

export const safeSources = (sources) =>
  listOf(sources)
    .filter((s) => typeof s?.url === 'string' && /^https:\/\//i.test(s.url.trim()))
    .map((s) => ({ label: textOrNull(s.label) ?? s.url.trim(), url: s.url.trim() }))

// Un nombre d'avis n'est affiché qu'à côté de sa note.
export const scoreLine = (item) => {
  const parts = []
  if (item.parfumo) {
    const count = item.parfumo_count ? ` (${item.parfumo_count.toLocaleString('fr-FR')} avis)` : ''
    parts.push(`Parfumo ${item.parfumo}${count}`)
  }
  if (item.fragrantica) {
    const count = item.fragrantica_count ? ` (${item.fragrantica_count.toLocaleString('fr-FR')})` : ''
    parts.push(`FA ${item.fragrantica}${count}`)
  }
  return parts.join(' · ')
}

export const nextPosition = (items) => items.reduce((max, i) => Math.max(max, i.position ?? 0), 0) + 10
