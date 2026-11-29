import { ref } from 'vue'
import { supabase } from '@/supabase'
import { useAuth } from '@/composables/useAuth'
import { nextPosition, statusPatch } from '@/utils/dressing/perfumes'

// ── État partagé : l'en-tête du Dressing lit le nombre de flacons ──

const items = ref([])
const loading = ref(false)
const loaded = ref(false)
const loadError = ref('')
const writeError = ref('')

let latestLoad = 0

export function usePerfumes() {
  const { user } = useAuth()

  const userId = async () => {
    if (user.value?.id) return user.value.id
    const { data: { session } } = await supabase.auth.getSession()
    return session?.user?.id || null
  }

  const load = async () => {
    const run = ++latestLoad
    loading.value = true
    loaded.value = false
    loadError.value = ''
    writeError.value = ''
    items.value = []
    try {
      const uid = await userId()
      if (!uid) throw new Error('Aucune session')
      const { data, error } = await supabase.from('perfumes').select('*').eq('user_id', uid).order('position')
      if (error) throw error
      if (run !== latestLoad) return
      items.value = data || []
      loaded.value = true
    } catch (err) {
      if (run !== latestLoad) return
      console.error('Chargement des parfums impossible', err)
      loadError.value = 'Parfums indisponibles pour le moment.'
    } finally {
      if (run === latestLoad) loading.value = false
    }
  }

  // Une écriture rend la ligne enregistrée, ou false avec un message.
  const write = async (message, request) => {
    writeError.value = ''
    try {
      const { data, error } = await request()
      if (error) throw error
      return data ?? true
    } catch (err) {
      console.error(message, err)
      writeError.value = message
      return false
    }
  }

  const replace = (row) => {
    items.value = items.value.map((i) => (i.id === row.id ? row : i))
  }

  const update = async (message, id, patch) => {
    const saved = await write(message, () =>
      supabase.from('perfumes').update(patch).eq('id', id).select().single())
    if (saved) replace(saved)
    return saved
  }

  const save = async (row, id) => {
    if (id) return update('Modification non enregistrée, réessaie.', id, row)
    const saved = await write('Ajout impossible, réessaie.', async () =>
      supabase
        .from('perfumes')
        .insert({ ...row, user_id: await userId(), position: nextPosition(items.value) })
        .select()
        .single())
    if (saved) items.value = [...items.value, saved]
    return saved
  }

  const setOwned = (item, owned) =>
    update('Changement non enregistré, réessaie.', item.id, statusPatch(owned))

  const remove = async (item) => {
    const done = await write('Suppression impossible, réessaie.', () =>
      supabase.from('perfumes').delete().eq('id', item.id))
    if (done) items.value = items.value.filter((i) => i.id !== item.id)
    return Boolean(done)
  }

  const clearWriteError = () => { writeError.value = '' }

  return { items, loading, loaded, loadError, writeError, clearWriteError, load, save, setOwned, remove }
}
