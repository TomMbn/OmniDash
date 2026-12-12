import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toPiece } from '../../supabase/functions/omnidash-mcp/piece.js'

test('seuls les champs prévus sortent de la base', () => {
  const piece = toPiece({ id: 7, user_id: 'secret', created_at: 'x', name: 'Chino', category: 'Bas', color: 'marine', brand: null, quantity: null, link: 'http://exemple.com' })
  assert.deepEqual(piece, { id: '7', nom: 'Chino', categorie: 'bas', sousCategorie: null, couleur: 'marine', marque: null, quantite: 1, style: null, lien: null })
  assert.equal(toPiece({ id: 1, name: 'a', category: 'haut', link: 'https://exemple.com/a' }).lien, 'https://exemple.com/a')
})

import { toPerfume } from '../../supabase/functions/omnidash-mcp/perfume.js'

test('un parfum ne sort qu’avec les champs prévus et des sources en https', () => {
  const parfum = toPerfume({
    id: 3, user_id: 'secret', status: 'possede', name: 'Y', brand: 'YSL', seasons: ['hiver', 1], occasions: ['Soirée'],
    sprays: '4', zones: ' cou ', tip: '', pros: 'x', cons: 'y', price_note: 'z', parfumo: '7,5',
    sources: [{ label: 'A', url: 'https://a.fr' }, { url: 'http://b.fr' }, { url: 'javascript:x' }, null]
  })
  assert.deepEqual(Object.keys(parfum).sort(), ['conseil', 'id', 'marque', 'nom', 'occasions', 'saisons', 'sources', 'vaporisations', 'zones'])
  assert.equal(parfum.id, '3')
  assert.deepEqual(parfum.saisons, ['hiver'])
  assert.equal(parfum.zones, 'cou')
  assert.equal(parfum.conseil, null)
  assert.deepEqual(parfum.sources, [{ label: 'A', url: 'https://a.fr' }])
})
