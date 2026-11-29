import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ownedOf, spottedGroups, statusPatch, toDraft, toRow, safeSources, scoreLine, nextPosition } from '../../src/utils/dressing/perfumes.js'

const base = [
  { name: 'B', status: 'repere', category: 'beaux-jours', position: 20, parfumo_count: 9000 },
  { name: 'A', status: 'repere', category: 'beaux-jours', position: 10, parfumo_count: 5 },
  { name: 'C', status: 'repere', category: null, position: 1 },
  { name: 'D', status: 'repere', category: 'travail', position: 99 },
  { name: 'E', status: 'possede', category: null, position: 2 },
]

test('flacons et groupes : ordre des catégories puis position, jamais le nombre d’avis', () => {
  assert.deepEqual(ownedOf(base).map((x) => x.name), ['E'])
  const groups = spottedGroups(base)
  assert.deepEqual(groups.map((g) => g.id), ['travail', 'beaux-jours', 'autres'])
  assert.deepEqual(groups[1].items.map((x) => x.name), ['A', 'B'])
})

test('changer de statut ne touche à rien d’autre', () => {
  assert.deepEqual(statusPatch(true), { status: 'possede' })
  assert.deepEqual(statusPatch(false), { status: 'repere' })
})

test('saisie : vides en null, valeurs inconnues écartées', () => {
  assert.equal(toRow({ ...toDraft(null), name: '  ' }), null)
  const row = toRow({ ...toDraft(null), name: ' X ', seasons: ['hiver', 'mousson'], occasions: ['Soirée', 'Gala'], sprays: ' ', parfumo_count: '' })
  assert.equal(row.name, 'X')
  assert.deepEqual(row.seasons, ['hiver'])
  assert.deepEqual(row.occasions, ['Soirée'])
  assert.equal(row.sprays, null)
  assert.equal(row.parfumo_count, null)
})

test('un aller-retour par le formulaire ne perd aucun champ', () => {
  const item = { name: 'X', brand: 'Y', status: 'repere', category: 'travail', seasons: ['ete'], occasions: ['Travail'],
    sprays: '2', zones: 'cou', tip: 't', sources: [{ label: 's', url: 'https://a.fr' }], parfumo: '8,4 / 7,4 / 7,0', fragrantica: '4,46',
    parfumo_count: 8294, fragrantica_count: 17449, pros: 'p', cons: 'c', price_note: 'r', surveyed_on: '2026-11-29' }
  assert.deepEqual(toRow(toDraft(item)), item)
})

test('le repère Daily est gardé par le formulaire', () => {
  const row = toRow({ ...toDraft(null), name: 'X', occasions: ['Travail', 'Daily'] })
  assert.deepEqual(row.occasions, ['Daily', 'Travail'])
})

test('seules les sources en https sont gardées', () => {
  assert.deepEqual(safeSources([{ label: 'ok', url: 'https://a.fr' }, { label: 'x', url: 'javascript:alert(1)' }, { label: 'y', url: 'http://a.fr' }, null]), [{ label: 'ok', url: 'https://a.fr' }])
  assert.deepEqual(safeSources(null), [])
})

test('ligne de notes : rien d’inventé quand une valeur manque', () => {
  assert.equal(scoreLine({}), '')
  assert.equal(scoreLine({ parfumo: '8,9 / 7,7 / 7,6', parfumo_count: 10282, fragrantica: '4,51' }), 'Parfumo 8,9 / 7,7 / 7,6 (10 282 avis) · FA 4,51')
})

test('nouvelle position après la dernière', () => {
  assert.equal(nextPosition([]), 10)
  assert.equal(nextPosition(base), 109)
})
