import { test } from 'node:test'
import assert from 'node:assert/strict'
import { todayParis, previousDay, availableFor, parseOutfit, askOutfit } from '../../artifacts/styliste/logic.js'

const p = (id, categorie) => ({ id, nom: id, categorie })
const pieces = [p('h1', 'haut'), p('h2', 'haut'), p('b1', 'bas'), p('c1', 'chaussures')]

test('la date suit Paris', () => {
  assert.equal(todayParis(new Date('2026-11-27T23:30:00Z')), '2026-11-28')
  assert.equal(todayParis(new Date('2026-03-28T22:30:00Z')), '2026-03-28')
  assert.equal(previousDay('2027-01-01'), '2026-12-31')
  assert.equal(previousDay('2026-03-30'), '2026-03-29')
})

const t = (id, quantite = 1) => ({ id, nom: `T-shirt ${id}`, categorie: 'haut', quantite })
const pull = (id) => ({ id, nom: `Pull ${id}`, categorie: 'haut', quantite: 1 })

test('le lendemain, bas, pulls, chaussures et t-shirts en plusieurs exemplaires restent proposés', () => {
  const tout = [pull('p1'), t('t6', 6), p('b1', 'bas'), p('c1', 'chaussures'), p('v1', 'veste')]
  const r = availableFor(tout, { '2026-11-26': { ids: ['p1', 't6', 'b1', 'c1', 'v1'] } }, '2026-11-27')
  assert.deepEqual(r.pieces, tout)
  assert.deepEqual(r.repeats, [])
  assert.deepEqual(r.tenueVeille, ['p1', 't6', 'b1'])
})

test('un t-shirt en un seul exemplaire porté la veille est retiré', () => {
  const tout = [t('t1'), pull('p1'), p('b1', 'bas')]
  const r = availableFor(tout, { '2026-11-26': { ids: ['t1', 'b1'] } }, '2026-11-27')
  assert.deepEqual(r.pieces.map((x) => x.id), ['p1', 'b1'])
  assert.deepEqual(r.repeats, [])
})

test('s’il ne reste aucun haut, le t-shirt revient et se signale', () => {
  const r = availableFor([t('t1'), p('b1', 'bas')], { '2026-11-26': { ids: ['t1'] } }, '2026-11-27')
  assert.equal(r.pieces.length, 2)
  assert.deepEqual(r.repeats, ['t1'])
})

test('avant-hier ne compte pas', () => {
  const r = availableFor([t('t1'), pull('p1')], { '2026-11-25': { ids: ['t1'] } }, '2026-11-27')
  assert.equal(r.pieces.length, 2)
  assert.deepEqual(r.tenueVeille, [])
})

test('une tenue identique à celle d’hier est refusée, une seule pièce changée suffit', () => {
  const hier = ['h1', 'b1']
  const meme = '{"pieces":[{"id":"h1"},{"id":"b1"},{"id":"c1"}]}'
  const autre = '{"pieces":[{"id":"h2"},{"id":"b1"},{"id":"c1"}]}'
  const ajout = '{"pieces":[{"id":"h1"},{"id":"h2"},{"id":"b1"}]}'
  assert.match(parseOutfit(meme, pieces, hier).error, /exactement les hauts et le bas d’hier/)
  assert.equal(parseOutfit(autre, pieces, hier).ok, true)
  assert.equal(parseOutfit(ajout, pieces, hier).ok, true)
  assert.equal(parseOutfit(meme, pieces).ok, true)
})

test('la demande rappelle la tenue d’hier', () => {
  assert.match(buildOutfitPrompt(pieces, 'Travail', 'Froid', [], [], ['Pull', 'Chino']), /Tenue d’hier : Pull, Chino\. Ne reprends pas exactement/)
  assert.ok(!buildOutfitPrompt(pieces, 'Travail', 'Froid').includes('Tenue d’hier'))
})

test('historique vide ou entrée incomplète', () => {
  for (const history of [{}, { '2026-11-26': {} }, { '2026-11-26': null }]) {
    assert.deepEqual(availableFor(pieces, history, '2026-11-27'), { pieces, repeats: [], tenueVeille: [] })
  }
})

test('réponses refusées', () => {
  for (const bad of ['bonjour', '{"pieces":[{"id":"zz"}]}', '{"pieces":[{"id":"b1"},{"id":"b1"}]}', '{"pieces":[]}']) {
    assert.equal(parseOutfit(bad, pieces).ok, false)
  }
})

test('deux bas ou deux paires de chaussures refusés', () => {
  const doubles = [p('b1', 'bas'), p('b2', 'bas'), p('c1', 'chaussures'), p('c2', 'chaussures')]
  for (const ids of [['b1', 'b2'], ['c1', 'c2']]) {
    const reponse = JSON.stringify({ pieces: ids.map((id) => ({ id })) })
    assert.equal(parseOutfit(reponse, doubles).ok, false)
  }
})

test('plusieurs hauts et vestes permis', () => {
  const couches = [p('h1', 'haut'), p('h2', 'haut'), p('v1', 'veste'), p('v2', 'veste')]
  const reponse = JSON.stringify({ pieces: couches.map(({ id }) => ({ id })) })
  const r = parseOutfit(reponse, couches)
  assert.equal(r.ok, true)
  assert.equal(r.cards.length, 4)
})

test('aucune réponse ne fait lever une erreur', () => {
  const mauvaises = [
    undefined, null, 42, {}, [], '', '   ', 'null', 'true', '42', '"texte"', '[]', '{}', '{', '``````', '```json\n```',
    '{"pieces":null}', '{"pieces":"h1"}', '{"pieces":{"id":"h1"}}', '{"pieces":{"length":1}}',
    '{"pieces":[null]}', '{"pieces":[1]}', '{"pieces":["h1"]}', '{"pieces":[[]]}', '{"pieces":[{}]}',
    '{"pieces":[{"id":null}]}', '{"pieces":[{"id":["h1"]}]}', '{"pieces":[{"id":{"toString":1}}]}',
    '{"pieces":[{"id":"__proto__"}]}', '{"pieces":[{"id":"constructor"}]}',
    '['.repeat(100000) + ']'.repeat(100000), '```' + ' '.repeat(100000)
  ]
  for (const texte of mauvaises) {
    const r = parseOutfit(texte, pieces)
    assert.equal(r.ok, false)
    assert.equal(typeof r.error, 'string')
    assert.ok(r.error.length > 0)
  }
})

test('les cartes viennent du dressing, pas de la réponse', () => {
  const reponse = '{"pieces":[{"id":"h1","nom":"inventé","categorie":"bas","raison":{"toString":1}}],"resume":{"toString":1}}'
  const r = parseOutfit(reponse, pieces)
  assert.equal(r.ok, true)
  assert.equal(r.cards[0].piece, pieces[0])
  assert.deepEqual(r.cards[0], { piece: pieces[0], raison: '' })
  assert.equal(r.resume, '')
})

test('bloc de code accepté', () => {
  const json = '{"pieces":[{"id":"h1","raison":"x"}],"resume":"z"}'
  for (const texte of ['```json\n' + json + '\n```', '```\n' + json + '\n```', '  ```JSON\r\n' + json + '\r\n```\n']) {
    assert.deepEqual(parseOutfit(texte, pieces), {
      ok: true,
      cards: [{ piece: pieces[0], raison: 'x' }],
      resume: 'z',
      parfumBrut: null,
      missing: ['bas', 'chaussures']
    })
  }
})

test('catégorie manquante signalée', () => {
  const r = parseOutfit('{"pieces":[{"id":"h1","raison":"x"},{"id":"b1","raison":"y"}],"resume":"z"}', pieces)
  assert.deepEqual(r.missing, ['chaussures'])
})

test('une seule relance', async () => {
  let calls = 0
  const r = await askOutfit(async () => { calls += 1; return 'non' }, 'p', pieces)
  assert.equal(calls, 2)
  assert.equal(r.ok, false)
})

test('une bonne réponse ne relance pas', async () => {
  const demandes = []
  const r = await askOutfit(async (texte) => { demandes.push(texte); return '{"pieces":[{"id":"h1"}]}' }, 'p', pieces)
  assert.deepEqual(demandes, ['p'])
  assert.equal(r.ok, true)
})

test('la relance reprend la demande et peut réussir', async () => {
  const demandes = []
  const reponses = ['secret inventé', '{"pieces":[{"id":"h1"}]}']
  const r = await askOutfit(async (texte) => { demandes.push(texte); return reponses.shift() }, 'ma demande', pieces)
  assert.equal(r.ok, true)
  assert.equal(demandes.length, 2)
  assert.ok(demandes[1].startsWith('ma demande\n'))
  assert.ok(!demandes[1].includes('secret inventé'))
})

test('une erreur de Claude remonte sans relance', async () => {
  const limite = new Error('limite atteinte')
  for (const rang of [1, 2]) {
    let calls = 0
    const ask = async () => {
      calls += 1
      if (calls === rang) throw limite
      return 'non'
    }
    await assert.rejects(askOutfit(ask, 'p', pieces), (e) => e === limite)
    assert.equal(calls, rang)
  }
})

// Tâche 6 : historique absent, dressing, pannes, demandes, manques.

import {
  normalizePieces, connectorFailure, buildOutfitPrompt, buildManquesPrompt,
  parseManques, askManques, manquesForStorage, storedManques,
  historyFromDocs, historyRows, makeEntry, repeatNotes, recentWear
} from '../../artifacts/styliste/logic.js'

test('historique absent ou ids invalides ne lèvent rien', () => {
  const cas = [
    undefined, null, 42, 'texte', [],
    { '2026-11-26': { ids: 'h1' } }, { '2026-11-26': { ids: { length: 1 } } },
    { '2026-11-26': { ids: null } }, { '2026-11-26': 'h1' }
  ]
  for (const history of cas) {
    assert.deepEqual(availableFor(pieces, history, '2026-11-27'), { pieces, repeats: [], tenueVeille: [] })
  }
})

test('ids non textuels ignorés dans la veille', () => {
  const r = availableFor([t('t1'), pull('p1')], { '2026-11-26': { ids: [null, 3, 't1'] } }, '2026-11-27')
  assert.deepEqual(r.pieces.map((x) => x.id), ['p1'])
})

test('le dressing du connecteur est nettoyé', () => {
  const r = normalizePieces({
    pieces: [
      { id: 'a', nom: 'Chemise', categorie: 'haut', couleur: 'noir', marque: 'X', quantite: 2, style: 'sobre', lien: 'https://x.fr', autre: 'secret' },
      { id: 'b', nom: 'Jean', categorie: 'bas', couleur: { toString: 1 }, lien: 3 },
      { id: 'a', nom: 'Doublon', categorie: 'haut' },
      { id: '', nom: 'Vide', categorie: 'haut' },
      { nom: 'Sans id', categorie: 'haut' },
      { id: 'c', nom: 4, categorie: 'haut' },
      null, 'x', 7
    ]
  })
  assert.deepEqual(r, [
    { id: 'a', nom: 'Chemise', categorie: 'haut', sousCategorie: '', couleur: 'noir', marque: 'X', quantite: 2, style: 'sobre', lien: 'https://x.fr' },
    { id: 'b', nom: 'Jean', categorie: 'bas', sousCategorie: '', couleur: '', marque: '', quantite: 1, style: '', lien: '' }
  ])
})

test('un dressing mal formé est refusé, un vide est accepté', () => {
  for (const bad of [undefined, null, 'x', [], {}, { pieces: 'x' }, { pieces: { length: 0 } }]) {
    assert.equal(normalizePieces(bad), null)
  }
  assert.deepEqual(normalizePieces({ pieces: [] }), [])
})

test('accès refusé : la copie n’est pas utilisée', () => {
  for (const code of ['blocked_by_policy', 'approval_required', 'not_in_manifest', 'not_granted', 'consent_required']) {
    const r = connectorFailure(code)
    assert.equal(r.useCache, false, code)
    assert.equal(r.stop, false, code)
    assert.ok(r.message.length > 0)
  }
})

test('connecteur absent ou connexion expirée : la copie datée est utilisée', () => {
  const messages = new Set()
  for (const code of ['needs_reauth', 'server_not_connected', 'selection_required', 'server_not_found', 'absent', 'capability_disabled', 'capability_removed']) {
    const r = connectorFailure(code)
    assert.equal(r.useCache, true, code)
    assert.equal(r.stop, false, code)
    messages.add(r.message)
  }
  assert.ok(connectorFailure('needs_reauth').message.includes('Reconnectez'))
  assert.ok(connectorFailure('server_not_connected').message.includes('Ajoutez'))
  assert.ok(messages.size >= 4)
})

test('panne passagère ou code inconnu : la copie est utilisée', () => {
  for (const code of ['server_unavailable', 'upstream_error', 'tool_error', 'rate_limited', 'code_inconnu', undefined]) {
    const r = connectorFailure(code)
    assert.equal(r.useCache, true, String(code))
    assert.equal(r.stop, false)
    assert.ok(r.message.length > 0)
  }
})

test('compte changé : rien de la copie et plus aucun appel', () => {
  const r = connectorFailure('user_changed')
  assert.equal(r.useCache, false)
  assert.equal(r.stop, true)
  assert.ok(r.message.length > 0)
})

test('la demande de tenue ne contient ni liens ni pièces absentes', () => {
  const avecLien = [{ ...pieces[0], lien: 'https://boutique.fr/h1', couleur: 'noir' }, pieces[2]]
  const prompt = buildOutfitPrompt(avecLien, 'Travail', 'Froid')
  assert.ok(!prompt.includes('https://'))
  assert.ok(!prompt.includes('lien'))
  assert.ok(prompt.includes('"h1"') && prompt.includes('"b1"'))
  assert.ok(!prompt.includes('"h2"'))
  assert.ok(prompt.includes('Travail') && prompt.includes('Froid'))
  assert.match(prompt, /uniquement avec un objet JSON/)
})

test('le vert est une contrainte, jamais une préférence', () => {
  for (const prompt of [buildOutfitPrompt(pieces, 'Détente', 'Chaud'), buildManquesPrompt(pieces)]) {
    assert.match(prompt, /vert n’est pas une couleur préférée/)
    assert.match(prompt, /sombre et éteint/)
    assert.match(prompt, /jamais vif/)
    const couleurs = prompt.split('\n').find((ligne) => ligne.includes('tons terre et noir'))
    assert.ok(couleurs && !couleurs.includes('vert'))
  }
})

test('la demande des manques donne le profil sans liens', () => {
  const prompt = buildManquesPrompt([{ ...pieces[0], lien: 'https://boutique.fr/h1' }])
  assert.ok(!prompt.includes('https://'))
  assert.match(prompt, /1,90 m/)
  assert.match(prompt, /80 à 85 kg/)
  assert.match(prompt, /côtel/)
  assert.match(prompt, /de 5 à 7/)
  assert.match(prompt, /uniquement avec un objet JSON/)
})

const manque = (associer = ['h1', 'b1']) => ({ piece: 'Pull', coupe: 'droite', matiere: 'laine', couleur: 'brun', repli: 'gilet', associer })
const reponseManques = (n, associer) => JSON.stringify({ manques: Array.from({ length: n }, () => manque(associer)) })

test('manques : 5 à 7 éléments acceptés, associer tiré du dressing', () => {
  for (const n of [5, 7]) {
    const r = parseManques(reponseManques(n), pieces)
    assert.equal(r.ok, true)
    assert.equal(r.items.length, n)
    assert.deepEqual(r.items[0].associer, [pieces[0], pieces[2]])
    assert.equal(r.items[0].matiere, 'laine')
  }
})

test('manques : 4 éléments refusés', () => {
  assert.equal(parseManques(reponseManques(4), pieces).ok, false)
})

test('manques : 8 éléments refusés', () => {
  assert.equal(parseManques(reponseManques(8), pieces).ok, false)
})

test('manques : identifiant inconnu refusé', () => {
  assert.equal(parseManques(reponseManques(5, ['h1', 'inconnu']), pieces).ok, false)
  assert.equal(parseManques(reponseManques(5, ['h1', '__proto__']), pieces).ok, false)
})

test('manques : champs et associer mal formés refusés', () => {
  const casse = (champ, valeur) => JSON.stringify({ manques: Array.from({ length: 5 }, () => ({ ...manque(), [champ]: valeur })) })
  for (const [champ, valeur] of [
    ['piece', ''], ['coupe', 3], ['matiere', null], ['couleur', { toString: 1 }], ['repli', '  '],
    ['associer', 'h1'], ['associer', []], ['associer', ['h1']], ['associer', ['h1', 'h2', 'b1', 'c1']], ['associer', ['h1', 'h1']]
  ]) {
    assert.equal(parseManques(casse(champ, valeur), pieces).ok, false, `${champ} ${JSON.stringify(valeur)}`)
  }
})

test('manques : un dressing d’une pièce permet un seul associé', () => {
  const seul = [pieces[0]]
  assert.equal(parseManques(reponseManques(5, ['h1']), seul).ok, true)
})

test('manques : aucune réponse ne fait lever une erreur', () => {
  for (const texte of [undefined, null, 4, '', 'non', '[]', '{}', '{"manques":null}', '{"manques":[null,1,"x",[],{}]}', '['.repeat(100000)]) {
    const r = parseManques(texte, pieces)
    assert.equal(r.ok, false)
    assert.ok(r.error.length > 0)
  }
})

test('manques : une seule relance, erreur remontée', async () => {
  let calls = 0
  assert.equal((await askManques(async () => { calls += 1; return 'non' }, 'p', pieces)).ok, false)
  assert.equal(calls, 2)
  const demandes = []
  const reponses = ['x', reponseManques(6)]
  const r = await askManques(async (t) => { demandes.push(t); return reponses.shift() }, 'p', pieces)
  assert.equal(r.ok, true)
  assert.ok(demandes[1].startsWith('p\n'))
  const limite = new Error('limite')
  await assert.rejects(askManques(async () => { throw limite }, 'p', pieces), (e) => e === limite)
})

test('manques gardés : stockage par identifiants et relecture tolérante', () => {
  const items = parseManques(reponseManques(5), pieces).items
  const stock = manquesForStorage(items)
  assert.deepEqual(stock[0], manque())
  const relu = storedManques({ date: '2026-11-27', items: stock }, [pieces[0]])
  assert.equal(relu.date, '2026-11-27')
  assert.deepEqual(relu.items[0].associer, [pieces[0]])
  for (const bad of [undefined, null, {}, { items: 'x' }, { date: 3, items: [] }]) assert.equal(storedManques(bad, pieces), null)
  assert.equal(storedManques({ date: '2026-11-27', items: [null, { piece: 1 }] }, pieces).items.length, 0)
})

test('historique lu depuis la base', () => {
  const h = historyFromDocs([
    { id: '2026-11-26', data: { ids: ['h1', 3], noms: ['H1', null], occasion: 'Travail', meteo: 'Froid', resume: 'ok' } },
    { id: '2026-11-27', data: { ids: ['b1'] } },
    { id: 'pas-une-date', data: { ids: ['h1'] } },
    { id: '2026-11-25', data: { ids: 'h1' } },
    { id: '2026-11-24', data: null }
  ])
  assert.deepEqual(h, {
    '2026-11-26': { ids: ['h1'], noms: ['H1'], occasion: 'Travail', meteo: 'Froid', resume: 'ok', parfum: '' },
    '2026-11-27': { ids: ['b1'], noms: [], occasion: '', meteo: '', resume: '', parfum: '' }
  })
  assert.deepEqual(historyRows(h).map((x) => x.date), ['2026-11-27', '2026-11-26'])
  assert.deepEqual(historyFromDocs(null), {})
})

test('entrée d’historique depuis une tenue', () => {
  const r = parseOutfit('{"pieces":[{"id":"h1"},{"id":"b1"}],"resume":"bien"}', pieces)
  assert.deepEqual(makeEntry(r, 'Soirée', 'Pluie'), { ids: ['h1', 'b1'], noms: ['h1', 'b1'], occasion: 'Soirée', meteo: 'Pluie', resume: 'bien' })
})

test('répétitions expliquées pour les pièces retenues seulement', () => {
  const r = parseOutfit('{"pieces":[{"id":"h1"},{"id":"b1"}]}', pieces)
  const notes = repeatNotes(r.cards, ['b1', 'h2'])
  assert.equal(notes.length, 1)
  assert.equal(notes[0].piece, pieces[2])
  assert.match(notes[0].message, /hier/)
  assert.match(notes[0].message, /aucun autre bas/)
})

import { parseForecast, weatherWindow, weatherTexts, weatherFailure, autoRefresh, forOccasion } from '../../artifacts/styliste/logic.js'

test('relecture automatique après un succès ou une panne passagère', () => {
  for (const code of [null, undefined, 'server_unavailable', 'upstream_error', 'tool_error', 'rate_limited', 'reponse_illisible', 'code_inconnu']) {
    assert.equal(autoRefresh(code), true, String(code))
  }
})

test('pas de relecture automatique quand une personne doit agir', () => {
  for (const code of [
    'needs_reauth', 'server_not_connected', 'selection_required', 'server_not_found',
    'approval_required', 'consent_required', 'not_in_manifest', 'not_granted', 'blocked_by_policy',
    'user_changed', 'absent', 'capability_disabled', 'capability_removed'
  ]) {
    assert.equal(autoRefresh(code), false, code)
  }
})

const souliers = [
  { id: 'r', categorie: 'chaussures', style: 'habillé' },
  { id: 'b', categorie: 'chaussures', style: 'casual' },
  { id: 'p', categorie: 'haut', style: 'habillé' },
  { id: 'm', categorie: 'accessoire', style: 'habillé' }
]

test('forOccasion réserve les chaussures habillées à l’occasion Habillé', () => {
  for (const occasion of ['Travail', 'Sport', 'Soirée', 'Détente']) {
    assert.deepEqual(forOccasion(souliers, occasion).map((x) => x.id), ['b', 'p', 'm'], occasion)
  }
  assert.deepEqual(forOccasion(souliers, 'Habillé').map((x) => x.id), ['r', 'b', 'p', 'm'])
})

test('forOccasion ne rend pas les chaussures habillées même sans autre paire', () => {
  const seules = [{ id: 'r', categorie: 'chaussures', style: ' Habillé ' }]
  assert.deepEqual(forOccasion(seules, 'Travail'), [])
})

test('forOccasion reconnaît « habillé » saisi avec un accent combinant', () => {
  const nfd = [{ id: 'r', categorie: 'chaussures', style: 'Habillé'.normalize('NFD') }]
  assert.deepEqual(forOccasion(nfd, 'Travail'), [])
})

import { reservedShoesNote } from '../../artifacts/styliste/logic.js'

const RAISON_CHAUSSURES = 'Les chaussures habillées sont réservées à l’occasion Habillé.'

test('la raison est dite quand les chaussures écartées manquent à la tenue', () => {
  assert.equal(reservedShoesNote(souliers, 'Travail', ['chaussures']), RAISON_CHAUSSURES)
})

test('pas de raison si la tenue a des chaussures', () => {
  assert.equal(reservedShoesNote(souliers, 'Travail', []), null)
  assert.equal(reservedShoesNote(souliers, 'Travail', ['bas']), null)
})

test('pas de raison si aucune chaussure n’a été écartée', () => {
  assert.equal(reservedShoesNote(souliers, 'Habillé', ['chaussures']), null)
  assert.equal(reservedShoesNote(souliers.filter((x) => x.id !== 'r'), 'Travail', ['chaussures']), null)
})

// Prévision par heure d'AccuWeather, réduite aux champs utiles.
const heure = (date, temp, ressenti, pluie, vent) => ({
  date, temperatureValue: temp, realFeelValue: ressenti,
  extended: { rainProbability: `${pluie} %`, windValue: vent }
})
const journee = parseForecast({
  hourlyForecast: [
    heure('2026-11-29T09:00:00+01:00', 6.2, 3.8, 10, 9),
    heure('2026-11-29T14:00:00+01:00', 11.4, 9.2, 65, 18),
    heure('2026-11-29T18:00:00+01:00', 9.1, 7.0, 40, 12),
    heure('2026-11-29T23:00:00+01:00', 7.6, 5.1, 20, 8),
    heure('2026-11-30T00:00:00+01:00', -4, -9, 90, 60)
  ]
})
const aHeure = (texte) => new Date(`2026-11-29T${texte}:00+01:00`)

test('parseForecast garde les heures complètes et écarte le reste', () => {
  assert.equal(journee.length, 5)
  assert.deepEqual(journee[1], { at: Date.parse('2026-11-29T14:00:00+01:00'), temp: 11.4, feels: 9.2, rain: 65, wind: 18 })
  const hostile = parseForecast({ hourlyForecast: [null, 'x', { date: 'hier' }, heure('2026-11-29T09:00:00+01:00', 'chaud', 1, 1, 1), heure('2026-11-29T10:00:00+01:00', 5, 4, 3, 2)] })
  assert.equal(hostile.length, 1)
})

test('parseForecast renvoie null sans heure exploitable', () => {
  for (const charge of [null, undefined, 'texte', {}, { hourlyForecast: [] }, { hourlyForecast: [{}] }]) {
    assert.equal(parseForecast(charge), null)
  }
})

test('weatherWindow prend les heures restantes du jour, sans celles du lendemain', () => {
  const fenetre = weatherWindow(journee, 'Travail', aHeure('08:20'))
  assert.equal(fenetre.hours.length, 4)
  assert.equal(fenetre.note, null)
  assert.equal(weatherWindow(journee, 'Travail', aHeure('15:30')).hours.length, 2)
})

test('weatherWindow garde l’heure en cours', () => {
  assert.equal(weatherWindow(journee, 'Détente', aHeure('14:40')).hours.length, 3)
})

test('weatherWindow : la soirée commence à 18 h', () => {
  const fenetre = weatherWindow(journee, 'Soirée', aHeure('08:20'))
  assert.deepEqual(fenetre.hours.map((h) => h.temp), [9.1, 7.6])
  assert.equal(fenetre.note, null)
})

test('weatherWindow : sans heure de soirée couverte, les heures disponibles servent et c’est dit', () => {
  const matin = journee.slice(0, 2)
  const fenetre = weatherWindow(matin, 'Soirée', aHeure('08:20'))
  assert.equal(fenetre.hours.length, 2)
  assert.match(fenetre.note, /soirée/)
})

test('weatherWindow : sans heure restante aujourd’hui, les prochaines servent et c’est dit', () => {
  const fenetre = weatherWindow(journee.slice(4), 'Travail', aHeure('23:30'))
  assert.equal(fenetre.hours.length, 1)
  assert.match(fenetre.note, /prochaines heures/)
})

test('weatherWindow renvoie null quand la prévision est périmée', () => {
  assert.equal(weatherWindow(journee, 'Travail', new Date('2026-12-02T10:00:00+01:00')), null)
  assert.equal(weatherWindow(null, 'Travail', aHeure('08:00')), null)
})

test('weatherTexts résume la période, les températures, la pluie et le vent', () => {
  const textes = weatherTexts(weatherWindow(journee, 'Travail', aHeure('08:20')))
  assert.equal(textes.line, 'De 9 h à 23 h : 6 à 11 °C, ressenti 4 à 9 °C, risque de pluie jusqu’à 65 %, vent jusqu’à 18 km/h.')
  assert.equal(textes.short, '6 à 11 °C, pluie 65 %')
  assert.equal(textes.prompt, 'à Angers, de 9 h à 23 h : 6 à 11 °C, ressenti 4 à 9 °C, risque de pluie jusqu’à 65 %, vent jusqu’à 18 km/h')
})

test('weatherTexts pour une seule heure, avec des valeurs égales et des températures négatives', () => {
  const textes = weatherTexts(weatherWindow(journee.slice(4), 'Travail', aHeure('23:30')))
  assert.equal(textes.line, 'À 0 h : -4 °C, ressenti -9 °C, risque de pluie jusqu’à 90 %, vent jusqu’à 60 km/h.')
})

test('weatherFailure dit quoi faire et ne parle pas d’OmniDash', () => {
  for (const code of ['needs_reauth', 'server_not_connected', 'not_granted', 'blocked_by_policy', 'tool_error', 'absent', 'inconnu', '__proto__']) {
    const message = weatherFailure(code)
    assert.match(message, /météo|AccuWeather/i, code)
    assert.doesNotMatch(message, /OmniDash/, code)
  }
  assert.match(weatherFailure('needs_reauth'), /AccuWeather/)
})

test('les sept derniers jours comptent les hauts et bas portés', () => {
  const history = {
    '2026-12-10': { ids: ['h1', 'b1', 'c1'] },
    '2026-12-09': { ids: ['h2', 'b1'] },
    '2026-12-03': { ids: ['h1'] },
    '2026-12-02': { ids: ['h2'] },
    '2026-12-11': { ids: ['h2'] }
  }
  assert.deepEqual(recentWear(pieces, history, '2026-12-11'), [
    { nom: 'b1', fois: 2 }, { nom: 'h1', fois: 1 }, { nom: 'h2', fois: 1 }
  ])
  assert.deepEqual(recentWear(pieces, null, '2026-12-11'), [])
})

test('le prompt Travail lève le dress code et demande de varier', () => {
  const prompt = buildOutfitPrompt(pieces, 'Travail', 'Froid', [{ nom: 'b1', fois: 3 }])
  assert.match(prompt, /pas de dress code/)
  assert.match(prompt, /b1 : 3 fois/)
  const detente = buildOutfitPrompt(pieces, 'Détente', 'Froid')
  assert.doesNotMatch(detente, /dress code/)
  assert.doesNotMatch(detente, /Portées ces sept derniers jours/)
})

import { OCCASIONS, libelleOccasion } from '../../artifacts/styliste/logic.js'

test('chaque occasion a un libellé et une explication, Travail couvre les cours', () => {
  assert.deepEqual(OCCASIONS.map((o) => o.valeur), ['Travail', 'Sport', 'Soirée', 'Détente', 'Habillé'])
  for (const o of OCCASIONS) assert.ok(o.libelle && o.aide)
  assert.equal(libelleOccasion('Travail'), 'Travail ou cours')
  assert.equal(libelleOccasion('Inconnue'), 'Inconnue')
})

test('la demande de tenue explique l’occasion choisie', () => {
  const travail = buildOutfitPrompt(pieces, 'Travail', 'Froid')
  assert.match(travail, /Occasion : Travail ou cours\./)
  assert.match(travail, /pas de dress code/i)
  const detente = buildOutfitPrompt(pieces, 'Détente', 'Froid')
  assert.match(detente, /coiffeur, shopping/)
  assert.ok(!detente.includes('dress code'))
})

import { saisonParis, normalizePerfumes, perfumeCandidates, choosePerfume, makeEntry as entreeTenue, historyFromDocs as lireHistorique } from '../../artifacts/styliste/logic.js'

const f = (id, occasions, saisons) => ({ id, nom: id, marque: '', occasions, saisons, vaporisations: '', zones: '', conseil: '', sources: [] })

test('la saison suit le mois à Paris', () => {
  assert.equal(saisonParis(new Date('2026-02-28T22:30:00Z')), 'hiver')
  assert.equal(saisonParis(new Date('2026-02-28T23:30:00Z')), 'printemps')
  assert.equal(saisonParis(new Date('2026-06-01T12:00:00Z')), 'ete')
  assert.equal(saisonParis(new Date('2026-09-01T12:00:00Z')), 'automne')
  assert.equal(saisonParis(new Date('2026-12-12T12:00:00Z')), 'hiver')
})

test('les parfums reçus ne gardent que les champs prévus', () => {
  assert.equal(normalizePerfumes({}), null)
  const [p] = normalizePerfumes({ parfums: [
    { id: 'a', nom: 'Y', marque: 'YSL', saisons: ['hiver', 2], occasions: ['Soirée'], prix: 90, sources: [{ url: 'http://x' }, { label: 'P', url: 'https://p.fr' }] },
    { id: 'a', nom: 'doublon' }, { nom: 'sans id' }
  ] })
  assert.deepEqual(p.saisons, ['hiver'])
  assert.deepEqual(p.sources, [{ label: 'P', url: 'https://p.fr' }])
  assert.ok(!('prix' in p))
})

test('les candidats suivent les quatre groupes et le cas du sport', () => {
  const tous = [f('a', ['Soirée'], ['ete']), f('b', ['Travail'], ['hiver']), f('c', ['Travail'], ['ete']), f('d', [], [])]
  assert.deepEqual(perfumeCandidates(tous, 'Travail', 'hiver'), { etat: 'choix', candidats: [tous[1]], ecart: null })
  const r2 = perfumeCandidates(tous, 'Soirée', 'hiver')
  assert.deepEqual(r2.candidats, [tous[0]]); assert.match(r2.ecart, /^Attention : il convient à l’occasion, mais pas vraiment à l’hiver/)
  const r3 = perfumeCandidates(tous, 'Habillé', 'ete')
  assert.deepEqual(r3.candidats, [tous[0], tous[2]]); assert.match(r3.ecart, /pas vraiment à l’occasion/)
  const r4 = perfumeCandidates(tous, 'Habillé', 'printemps')
  assert.equal(r4.candidats.length, 4); assert.match(r4.ecart, /ni pour cette occasion ni pour la saison/)
  assert.equal(perfumeCandidates(tous, 'Sport', 'hiver').etat, 'sport')
  assert.equal(perfumeCandidates([f('s', ['Sport'], [])], 'Sport', 'hiver').etat, 'choix')
  assert.equal(perfumeCandidates([], 'Travail', 'hiver').etat, 'aucun')
})

test('le parfum choisi par Claude n’est gardé que s’il est candidat', () => {
  const c = [f('a', [], []), f('b', [], [])]
  assert.deepEqual(choosePerfume(c, { id: 'b', raison: 'Frais.' }), { parfum: c[1], raison: 'Frais.' })
  assert.deepEqual(choosePerfume(c, { id: 'z', raison: 'x' }), { parfum: c[0], raison: null })
  assert.deepEqual(choosePerfume(c, null), { parfum: c[0], raison: null })
  assert.deepEqual(choosePerfume([c[1]], { id: 'a', raison: 'x' }), { parfum: c[1], raison: null })
  assert.equal(choosePerfume([], null), null)
})

test('la demande ne parle de parfum qu’avec plusieurs candidats, sans dosage', () => {
  const sans = buildOutfitPrompt(pieces, 'Travail', 'Froid', [], [f('a', [], [])])
  assert.ok(!sans.includes('"parfum"'))
  const avec = buildOutfitPrompt(pieces, 'Travail', 'Froid', [], [f('a', ['Travail'], ['hiver']), f('b', [], [])])
  assert.match(avec, /"parfum":\{"id"/)
  assert.match(avec, /aucun conseil de dosage ni de zone/)
  assert.ok(avec.includes('"id":"b"'))
  assert.ok(!avec.includes('vaporisations'))
})

test('le parfum porté entre dans l’historique, les anciennes entrées restent lisibles', () => {
  const result = { cards: [{ piece: { id: 'h1', nom: 'H1' } }], resume: 'ok' }
  assert.equal(entreeTenue(result, 'Travail', 'Froid', 'Y').parfum, 'Y')
  assert.ok(!('parfum' in entreeTenue(result, 'Travail', 'Froid')))
  const h = lireHistorique([{ id: '2026-12-01', data: { ids: ['h1'], noms: ['H1'] } }])
  assert.equal(h['2026-12-01'].parfum, '')
})

test('la demande de tenue prévoit les accessoires', () => {
  const prompt = buildOutfitPrompt(pieces, 'Travail', 'Froid')
  assert.match(prompt, /montre se porte avec toutes les tenues, sauf au sport/)
  assert.match(prompt, /Écharpe, bonnet et gants seulement sous 6 °C/)
})

test('la demande interdit un t-shirt foncé sous un pull clair', () => {
  assert.match(buildOutfitPrompt(pieces, 'Travail', 'Froid'), /Jamais de t-shirt foncé \(noir, marine\) sous un pull clair/)
})

test('la demande donne les repères de couches, de couleurs et de pluie', () => {
  const prompt = buildOutfitPrompt(pieces, 'Travail', 'Froid')
  assert.match(prompt, /sous 12 °C, un manteau long ou une veste par-dessus un pull/)
  assert.match(prompt, /Manteau long : jamais sur un t-shirt seul/)
  assert.match(prompt, /baskets blanches sont permises avec lui, sans être un choix à privilégier/)
  assert.match(prompt, /deux pièces grises au plus/)
  assert.match(prompt, /Ton sur ton : .* permis, mais rarement/)
  assert.match(prompt, /Pluie : sous une forte pluie/)
})
