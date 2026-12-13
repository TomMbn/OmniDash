// Logique du styliste, sans accès à la page ni au réseau.
// La réponse de Claude est un texte non fiable : seuls les identifiants du
// dressing, les raisons et le résumé en sont repris.

const FORMAT_JOUR = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

export function todayParis(now) {
  const parts = Object.fromEntries(FORMAT_JOUR.formatToParts(now).map((x) => [x.type, x.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

// Calcul sur le calendrier en UTC : le changement d'heure ne joue pas.
export function previousDay(iso) {
  const jour = new Date(`${iso}T00:00:00Z`)
  jour.setUTCDate(jour.getUTCDate() - 1)
  return jour.toISOString().slice(0, 10)
}

// Règle de la veille, par type de pièce. Les bas, les pulls, les vestes et
// les t-shirts en plusieurs exemplaires peuvent revenir le lendemain. Seule
// une première couche en un seul exemplaire (t-shirt, polo, chemise) portée
// la veille est retirée ; si plus aucun haut ne reste, elle revient et se
// signale. La tenue de la veille (ses hauts et son bas) est renvoyée pour
// refuser une tenue identique.
// Un historique absent ou mal formé ne bloque rien : la page dit elle-même
// quand la règle n'a pas pu s'appliquer.
const PREMIERE_COUCHE = /t-?shirt|tee|débardeur|polo|chemise|henley/i
const premiereCoucheUnique = (x) =>
  x.categorie === 'haut' && PREMIERE_COUCHE.test(String(x.nom).normalize('NFC')) && !(x.quantite > 1)

export function availableFor(pieces, history, today) {
  const entree = history !== null && typeof history === 'object' ? history[previousDay(today)] : undefined
  const ids = Array.isArray(entree?.ids) ? entree.ids.filter((x) => typeof x === 'string') : []
  const veille = new Set(ids)

  const hauts = pieces.filter((x) => x.categorie === 'haut')
  const aRetirer = hauts.filter((x) => veille.has(x.id) && premiereCoucheUnique(x))
  const toutRetire = aRetirer.length > 0 && aRetirer.length === hauts.length
  const bloquees = new Set(toutRetire ? [] : aRetirer.map((x) => x.id))
  const repeats = toutRetire ? aRetirer.map((x) => x.id) : []

  const tenueVeille = pieces
    .filter((x) => (x.categorie === 'haut' || x.categorie === 'bas') && veille.has(x.id))
    .map((x) => x.id)

  return { pieces: pieces.filter((x) => !bloquees.has(x.id)), repeats, tenueVeille }
}

const memeEnsemble = (a, b) => a.length === b.length && a.every((x) => b.includes(x))

// Les chaussures de style « habillé » (richelieus par exemple) font trop pour le
// quotidien : elles ne sont proposées que pour l'occasion Habillé, même s'il
// n'y a pas d'autre paire.
const chaussureHabillee = (x) =>
  x.categorie === 'chaussures' && String(x.style).normalize('NFC').trim().toLowerCase() === 'habillé'

export function forOccasion(pieces, occasion) {
  return occasion === 'Habillé' ? pieces : pieces.filter((x) => !chaussureHabillee(x))
}

// Sans cette raison, une tenue sans chaussures laisserait croire que le
// dressing n'en a pas.
export function reservedShoesNote(pieces, occasion, missing) {
  const ecartees = forOccasion(pieces, occasion).length < pieces.length
  return ecartees && missing.includes('chaussures')
    ? 'Les chaussures habillées sont réservées à l’occasion Habillé.'
    : null
}

// Météo : prévision par heure d'AccuWeather, 12 heures au plus. Seules les
// heures dont les cinq valeurs sont des nombres sont gardées.
export function parseForecast(payload) {
  const liste = payload?.hourlyForecast
  if (!Array.isArray(liste)) return null
  const heures = []
  for (const x of liste) {
    const heure = {
      at: Date.parse(x?.date),
      temp: x?.temperatureValue,
      feels: x?.realFeelValue,
      rain: Number.parseInt(x?.extended?.rainProbability, 10),
      wind: x?.extended?.windValue
    }
    if (Object.values(heure).every((v) => typeof v === 'number' && Number.isFinite(v))) heures.push(heure)
  }
  return heures.length ? heures : null
}

const FORMAT_HEURE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' })
const heureParis = (at) => Number(FORMAT_HEURE.format(new Date(at)))
const UNE_HEURE = 3600000
const DEBUT_SOIREE = 18

// Les heures qui comptent pour la tenue : le reste de la journée, et à partir
// de 18 h pour une soirée. La note dit quand ce n'est pas possible.
export function weatherWindow(hours, occasion, now) {
  // L'heure commencée il y a moins d'une heure compte encore.
  const aVenir = (hours ?? []).filter((x) => x.at > now.getTime() - UNE_HEURE)
  if (!aVenir.length) return null

  const jour = todayParis(now)
  const duJour = aVenir.filter((x) => todayParis(new Date(x.at)) === jour)
  if (!duJour.length) {
    return { hours: aVenir.slice(0, 3), note: 'La prévision ne couvre plus aujourd’hui : les prochaines heures sont utilisées.' }
  }
  if (occasion !== 'Soirée') return { hours: duJour, note: null }

  const soir = duJour.filter((x) => heureParis(x.at) >= DEBUT_SOIREE)
  if (soir.length) return { hours: soir, note: null }
  return { hours: duJour, note: 'La prévision ne va pas encore jusqu’à la soirée : les heures disponibles sont utilisées.' }
}

const intervalle = (valeurs) => {
  const min = Math.round(Math.min(...valeurs))
  const max = Math.round(Math.max(...valeurs))
  return min === max ? `${min} °C` : `${min} à ${max} °C`
}

export function weatherTexts({ hours }) {
  const debut = heureParis(hours[0].at)
  const fin = heureParis(hours[hours.length - 1].at)
  const periode = hours.length === 1 ? `à ${debut} h` : `de ${debut} h à ${fin} h`
  const temperatures = intervalle(hours.map((x) => x.temp))
  const pluie = Math.round(Math.max(...hours.map((x) => x.rain)))
  const vent = Math.round(Math.max(...hours.map((x) => x.wind)))
  const detail = `${temperatures}, ressenti ${intervalle(hours.map((x) => x.feels))}, risque de pluie jusqu’à ${pluie} %, vent jusqu’à ${vent} km/h`
  return {
    line: `${periode.charAt(0).toUpperCase()}${periode.slice(1)} : ${detail}.`,
    short: `${temperatures}, pluie ${pluie} %`,
    prompt: `à Angers, ${periode} : ${detail}`
  }
}

const METEO_AJOUTER = 'Météo indisponible : ajoutez ou reconnectez AccuWeather dans les réglages de claude.ai, rubrique Connecteurs.'
const METEO_AUTORISER = 'Météo non autorisée pour cette page. Autorisez AccuWeather dans le menu Autorisations de l’artefact, ou acceptez la demande en touchant « Relire la météo ».'
const METEO_PANNES = {
  needs_reauth: METEO_AJOUTER,
  server_not_connected: METEO_AJOUTER,
  server_not_found: METEO_AJOUTER,
  selection_required: 'Météo indisponible : plusieurs connecteurs AccuWeather existent, choisissez celui à utiliser dans claude.ai.',
  approval_required: METEO_AUTORISER,
  consent_required: METEO_AUTORISER,
  not_in_manifest: METEO_AUTORISER,
  not_granted: METEO_AUTORISER,
  blocked_by_policy: 'La météo est bloquée par une règle de votre organisation.'
}

export function weatherFailure(code) {
  return Object.hasOwn(METEO_PANNES, code) ? METEO_PANNES[code] : 'La météo ne répond pas pour le moment.'
}

const refus = (error) => ({ ok: false, error })
const texteOuVide = (valeur) => (typeof valeur === 'string' ? valeur : '')

function lireJson(text) {
  if (typeof text !== 'string') return undefined
  const brut = text.trim()
  const bloc = brut.match(/^```(?:json)?([\s\S]*)```$/i)
  try {
    return JSON.parse(bloc ? bloc[1] : brut)
  } catch {
    return undefined
  }
}

export function parseOutfit(text, allowed, tenueVeille = []) {
  const reponse = lireJson(text)
  if (!Array.isArray(reponse?.pieces)) return refus('La réponse n’est pas au format JSON demandé.')
  if (reponse.pieces.length === 0) return refus('La tenue ne contient aucune pièce.')

  const parId = new Map(allowed.map((x) => [x.id, x]))
  const choisis = new Set()
  const cards = []

  for (const element of reponse.pieces) {
    const piece = parId.get(element?.id)
    if (!piece) return refus('La tenue cite une pièce qui n’est pas proposée.')
    if (choisis.has(piece.id)) return refus('La tenue cite deux fois la même pièce.')
    choisis.add(piece.id)
    cards.push({ piece, raison: texteOuVide(element.raison) })
  }

  const nombre = (categorie) => cards.filter((x) => x.piece.categorie === categorie).length
  if (nombre('bas') > 1) return refus('La tenue contient deux bas.')
  if (nombre('chaussures') > 1) return refus('La tenue contient deux paires de chaussures.')
  const tenue = cards.filter((x) => x.piece.categorie === 'haut' || x.piece.categorie === 'bas').map((x) => x.piece.id)
  if (tenueVeille.length && memeEnsemble(tenue, tenueVeille)) {
    return refus('La tenue reprend exactement les hauts et le bas d’hier : change au moins un haut ou le bas.')
  }

  return {
    ok: true,
    cards,
    resume: texteOuVide(reponse.resume),
    parfumBrut: reponse.parfum ?? null,
    missing: ['haut', 'bas', 'chaussures'].filter((categorie) => nombre(categorie) === 0)
  }
}

// Une relance au plus, et seulement si la réponse est refusée. Une erreur de
// ask (limite atteinte, refus) remonte telle quelle à l'appelant.
async function avecRelance(ask, prompt, lire) {
  const premier = lire(await ask(prompt))
  if (premier.ok) return premier
  const relance = `${prompt}\n\nTa réponse précédente a été refusée. ${premier.error} Réponds uniquement avec le JSON demandé.`
  return lire(await ask(relance))
}

export function askOutfit(ask, prompt, allowed, tenueVeille = []) {
  return avecRelance(ask, prompt, (texte) => parseOutfit(texte, allowed, tenueVeille))
}

// Dressing reçu du connecteur ou relu depuis la copie gardée. Seuls les
// champs connus sont repris, et seulement s'ils ont le bon type.
export function normalizePieces(payload) {
  if (payload === null || typeof payload !== 'object' || !Array.isArray(payload.pieces)) return null
  const vus = new Set()
  const pieces = []
  for (const x of payload.pieces) {
    if (x === null || typeof x !== 'object') continue
    if (typeof x.id !== 'string' || x.id === '' || vus.has(x.id)) continue
    if (typeof x.nom !== 'string' || typeof x.categorie !== 'string') continue
    vus.add(x.id)
    pieces.push({
      id: x.id,
      nom: x.nom,
      categorie: x.categorie,
      sousCategorie: texteOuVide(x.sousCategorie),
      couleur: texteOuVide(x.couleur),
      marque: texteOuVide(x.marque),
      quantite: Number.isInteger(x.quantite) && x.quantite > 0 ? x.quantite : 1,
      style: texteOuVide(x.style),
      lien: texteOuVide(x.lien)
    })
  }
  return pieces
}

// Connecteur absent ou connexion expirée : la copie gardée sert, avec sa date,
// et le message dit quoi faire. Accès refusé : la copie ne sert pas. Compte
// changé : rien n'est affiché et la page ne fait plus d'appel. Un code inconnu
// compte comme une panne passagère.
const INDISPONIBLE = 'Les connecteurs ne sont pas disponibles ici. Ouvrez l’artefact dans claude.ai pour relire le dressing.'
const ACCORD = 'La lecture du dressing attend votre accord. Touchez « Relire le dressing » et acceptez la demande.'
const DESACTIVE = 'La lecture du dressing est désactivée pour cette page. Réactivez OmniDash dans le menu Autorisations de l’artefact.'
const PANNES = {
  needs_reauth: ['copie', 'La connexion à OmniDash a expiré. Reconnectez OmniDash dans les réglages de claude.ai, rubrique Connecteurs, puis rechargez la page.'],
  server_not_connected: ['copie', 'Le connecteur OmniDash n’est pas ajouté à votre compte. Ajoutez-le dans les réglages de claude.ai, rubrique Connecteurs.'],
  server_not_found: ['copie', 'Le connecteur OmniDash n’existe plus. Ajoutez-le de nouveau dans les réglages de claude.ai, rubrique Connecteurs.'],
  selection_required: ['copie', 'Plusieurs connecteurs portent le nom OmniDash. Choisissez celui à utiliser dans claude.ai.'],
  absent: ['copie', INDISPONIBLE],
  capability_disabled: ['copie', INDISPONIBLE],
  capability_removed: ['copie', INDISPONIBLE],
  tool_error: ['copie', 'OmniDash a renvoyé une erreur en lisant le dressing. Réessayez plus tard.'],
  rate_limited: ['copie', 'Trop de lectures en peu de temps. Réessayez dans un moment.'],
  blocked_by_policy: ['refus', 'L’accès au connecteur OmniDash est bloqué par une règle de votre organisation.'],
  approval_required: ['refus', ACCORD],
  consent_required: ['refus', ACCORD],
  not_in_manifest: ['refus', DESACTIVE],
  not_granted: ['refus', DESACTIVE],
  user_changed: ['arret', 'Le compte connecté a changé. Rechargez la page.']
}
const PANNE_PASSAGERE = ['copie', 'OmniDash ne répond pas pour le moment. Réessayez dans quelques minutes.']

export function connectorFailure(code) {
  const [nature, message] = Object.hasOwn(PANNES, code) ? PANNES[code] : PANNE_PASSAGERE
  return { useCache: nature === 'copie', stop: nature === 'arret', message }
}

// Relecture automatique (retour sur l'onglet). Après une panne qui demande
// une action de la personne (reconnexion, ajout, choix, accord, réglage), seul
// le bouton « Relire le dressing » relance la lecture.
const ACTION_REQUISE = new Set([
  'needs_reauth', 'server_not_connected', 'selection_required', 'server_not_found',
  'approval_required', 'consent_required', 'not_in_manifest', 'not_granted', 'blocked_by_policy',
  'user_changed', 'absent', 'capability_disabled', 'capability_removed'
])

export function autoRefresh(lastCode) {
  return !ACTION_REQUISE.has(lastCode)
}

const PROFIL = [
  'Profil : 1,90 m, 80 à 85 kg. Coupes droites ou légèrement amples. Matières naturelles de préférence. Pas de finitions côtelées sur un blouson.',
  'Couleurs : tons terre et noir à parts égales.',
  'Superposition : un t-shirt porté sous un pull est plus clair que le pull ou dans la même teinte. Jamais de t-shirt foncé (noir, marine) sous un pull clair (écru, blanc, beige) ; un t-shirt blanc sous un pull foncé convient.',
  'Ton sur ton : un haut et un bas de la même couleur sont permis, mais rarement ; la plupart du temps, préfère un contraste entre le haut visible et le bas.',
  'Gris : deux pièces grises au plus dans une tenue.',
  'Couches selon la température ressentie, à titre de repère et non de règle stricte : au-dessus de 18 °C, un t-shirt seul suffit ; de 12 à 18 °C, un pull, ou un t-shirt sous une surchemise ou une veste légère ; sous 12 °C, un manteau long ou une veste par-dessus un pull ; sous 6 °C, ajoute aussi écharpe, bonnet et gants s’ils sont dans la liste.',
  'Manteau long : jamais sur un t-shirt seul, toujours avec un pull dessous. Les baskets blanches sont permises avec lui, sans être un choix à privilégier.',
  'Pluie : sous une forte pluie, pas de chaussures en cuir lisse habillées ni de pièce claire fragile ; le manteau en laine supporte une pluie légère.',
  'Le vert n’est pas une couleur préférée : ne le mets pas en avant et ne choisis jamais une pièce parce qu’elle est verte. Si du vert apparaît malgré tout, il doit être sombre et éteint, jamais vif.'
].join('\n')

// Les liens ne partent jamais vers Claude.
function lignesPieces(pieces) {
  return pieces
    .map(({ id, nom, categorie, sousCategorie, couleur, marque, style, quantite }) =>
      JSON.stringify({ id, nom, categorie, sousCategorie, couleur, marque, style, quantite }))
    .join('\n')
}

// Hauts et bas portés les sept jours avant aujourd'hui, du plus porté au moins
// porté. Seule la veille est bloquée par availableFor : ce relevé sert à varier.
export function recentWear(pieces, history, today) {
  if (history === null || typeof history !== 'object') return []
  const jours = []
  let jour = today
  for (let i = 0; i < 7; i++) { jour = previousDay(jour); jours.push(jour) }
  const parId = new Map(pieces.filter((x) => x.categorie === 'haut' || x.categorie === 'bas').map((x) => [x.id, x]))
  const compte = new Map()
  for (const date of jours) {
    const ids = Array.isArray(history[date]?.ids) ? new Set(history[date].ids) : new Set()
    for (const id of ids) if (parId.has(id)) compte.set(id, (compte.get(id) ?? 0) + 1)
  }
  return [...compte]
    .map(([id, fois]) => ({ nom: parId.get(id).nom, fois }))
    .sort((a, b) => b.fois - a.fois || a.nom.localeCompare(b.nom))
}

// Une ligne par occasion : affichée sous les boutons et donnée à Claude.
export const OCCASIONS = [
  { valeur: 'Travail', libelle: 'Travail ou cours', aide: 'Bureau, stage ou journée de cours, pas de dress code : jeans, pulls zippés, t-shirts et baskets conviennent autant que les chinos et les pulls col rond.' },
  { valeur: 'Sport', libelle: 'Sport', aide: 'Salle, course ou cardio.' },
  { valeur: 'Soirée', libelle: 'Soirée', aide: 'Dîner, bar ou sortie entre amis après 18 h.' },
  { valeur: 'Détente', libelle: 'Détente', aide: 'Journée libre en ville ou chez toi : courses, coiffeur, shopping, café, balade, visite à la famille.' },
  { valeur: 'Habillé', libelle: 'Habillé', aide: 'Mariage, entretien, cérémonie ou restaurant chic. Seule occasion où les chaussures habillées sont proposées.' }
]

export const libelleOccasion = (valeur) => OCCASIONS.find((o) => o.valeur === valeur)?.libelle ?? valeur
const aideOccasion = (valeur) => OCCASIONS.find((o) => o.valeur === valeur)?.aide ?? null

export function buildOutfitPrompt(pieces, occasion, meteo, recent = [], parfums = [], hier = []) {
  const avecParfum = parfums.length > 1
  const portees = recent.length
    ? `Portées ces sept derniers jours : ${recent.map((x) => `${x.nom} : ${x.fois} fois`).join(' ; ')}. Varie : préfère les hauts et bas moins portés quand ils conviennent.`
    : null
  return [
    'Compose une tenue pour aujourd’hui avec les pièces de la liste ci-dessous, et seulement celles-ci.',
    `Occasion : ${libelleOccasion(occasion)}. Météo : ${meteo}.`,
    aideOccasion(occasion) ? `Ce que recouvre l’occasion : ${aideOccasion(occasion)}` : null,
    PROFIL,
    portees,
    hier.length ? `Tenue d’hier : ${hier.join(', ')}. Ne reprends pas exactement les mêmes hauts et le même bas ; garder une ou deux de ces pièces est permis.` : null,
    'Règles : un bas au plus et une paire de chaussures au plus ; plusieurs hauts ou vestes possibles en superposition ; tenue adaptée à l’occasion et à la météo ; chaque identifiant une seule fois.',
    'Accessoires : ajoute ceux de la liste qui conviennent. Une montre se porte avec toutes les tenues, sauf au sport. Écharpe, bonnet et gants seulement sous 6 °C ressentis, ou par vent ou pluie froide.',
    avecParfum ? 'Parfum : choisis aussi un seul parfum dans la liste des parfums, selon l’occasion, la météo et la tenue. Ne donne aucun conseil de dosage ni de zone.' : null,
    'Réponds uniquement avec un objet JSON, sans texte avant ou après et sans bloc de code, de cette forme :',
    avecParfum
      ? '{"pieces":[{"id":"identifiant de la liste","raison":"rôle de la pièce dans la tenue, en une phrase"}],"resume":"l’ensemble en deux phrases au plus","parfum":{"id":"identifiant de la liste des parfums","raison":"pourquoi ce parfum aujourd’hui, en une phrase"}}'
      : '{"pieces":[{"id":"identifiant de la liste","raison":"rôle de la pièce dans la tenue, en une phrase"}],"resume":"l’ensemble en deux phrases au plus"}',
    'Pièces disponibles, une par ligne :',
    lignesPieces(pieces),
    avecParfum ? 'Parfums possibles, un par ligne :' : null,
    avecParfum ? parfums.map((x) => JSON.stringify({ id: x.id, nom: x.nom, marque: x.marque, saisons: x.saisons, occasions: x.occasions })).join('\n') : null
  ].filter((ligne) => ligne !== null).join('\n')
}

const associesMin = (wardrobe) => Math.min(2, wardrobe.length)

export function buildManquesPrompt(pieces) {
  const nombre = associesMin(pieces) === 2 ? '2 ou 3' : 'de 1 à 3'
  return [
    'Analyse le dressing ci-dessous et indique de 5 à 7 pièces qui y manquent pour mieux l’utiliser.',
    PROFIL,
    `Pour chaque pièce : piece (nom court), coupe, matiere, couleur, repli (une solution plus simple ou moins chère), associer (${nombre} identifiants de pièces du dressing à porter avec).`,
    'Réponds uniquement avec un objet JSON, sans texte avant ou après et sans bloc de code, de cette forme :',
    '{"manques":[{"piece":"...","coupe":"...","matiere":"...","couleur":"...","repli":"...","associer":["identifiant","identifiant"]}]}',
    'Dressing, une pièce par ligne :',
    lignesPieces(pieces)
  ].join('\n')
}

const CHAMPS_MANQUE = ['piece', 'coupe', 'matiere', 'couleur', 'repli']
const texteRempli = (valeur) => typeof valeur === 'string' && valeur.trim() !== ''

export function parseManques(text, wardrobe) {
  const liste = lireJson(text)?.manques
  if (!Array.isArray(liste)) return refus('La réponse n’est pas au format JSON demandé.')
  if (liste.length < 5 || liste.length > 7) return refus('L’analyse doit compter de 5 à 7 pièces.')

  const parId = new Map(wardrobe.map((x) => [x.id, x]))
  const min = associesMin(wardrobe)
  const items = []

  for (const element of liste) {
    if (element === null || typeof element !== 'object') return refus('Un élément de l’analyse est mal formé.')
    if (!CHAMPS_MANQUE.every((champ) => texteRempli(element[champ]))) return refus('Un élément de l’analyse a un champ vide ou mal formé.')
    const ids = element.associer
    if (!Array.isArray(ids) || ids.length < min || ids.length > 3) return refus(`Chaque pièce doit citer de ${min} à 3 pièces du dressing.`)
    if (new Set(ids).size !== ids.length) return refus('Une pièce cite deux fois la même pièce du dressing.')
    const associer = ids.map((id) => parId.get(id))
    if (associer.some((x) => !x)) return refus('L’analyse cite une pièce qui n’est pas dans le dressing.')
    items.push({ ...Object.fromEntries(CHAMPS_MANQUE.map((champ) => [champ, element[champ]])), associer })
  }
  return { ok: true, items }
}

export function askManques(ask, prompt, wardrobe) {
  return avecRelance(ask, prompt, (texte) => parseManques(texte, wardrobe))
}

export function manquesForStorage(items) {
  return items.map((x) => ({ ...x, associer: x.associer.map((piece) => piece.id) }))
}

// Relecture de la dernière analyse : le dressing a pu changer depuis, donc
// les pièces disparues sont retirées sans refuser l'analyse entière.
export function storedManques(data, wardrobe) {
  if (data === null || typeof data !== 'object' || typeof data.date !== 'string' || !Array.isArray(data.items)) return null
  const parId = new Map(wardrobe.map((x) => [x.id, x]))
  const items = data.items
    .filter((x) => x !== null && typeof x === 'object' && CHAMPS_MANQUE.every((champ) => typeof x[champ] === 'string'))
    .map((x) => ({
      ...Object.fromEntries(CHAMPS_MANQUE.map((champ) => [champ, x[champ]])),
      associer: (Array.isArray(x.associer) ? x.associer : []).map((id) => parId.get(id)).filter(Boolean)
    }))
  return { date: data.date, items }
}

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/
const textes = (valeur) => (Array.isArray(valeur) ? valeur.filter((x) => typeof x === 'string') : [])

// docs : [{ id, data }], un document par date.
export function historyFromDocs(docs) {
  const history = {}
  if (!Array.isArray(docs)) return history
  for (const doc of docs) {
    const data = doc?.data
    if (typeof doc?.id !== 'string' || !DATE_ISO.test(doc.id)) continue
    if (data === null || typeof data !== 'object' || !Array.isArray(data.ids)) continue
    history[doc.id] = {
      ids: textes(data.ids),
      noms: textes(data.noms),
      occasion: texteOuVide(data.occasion),
      meteo: texteOuVide(data.meteo),
      resume: texteOuVide(data.resume),
      parfum: texteOuVide(data.parfum)
    }
  }
  return history
}

export function historyRows(history) {
  return Object.keys(history).sort().reverse().map((date) => ({ date, ...history[date] }))
}

export function makeEntry(result, occasion, meteo, parfum = null) {
  const entree = {
    ids: result.cards.map((x) => x.piece.id),
    noms: result.cards.map((x) => x.piece.nom),
    occasion,
    meteo,
    resume: result.resume
  }
  if (typeof parfum === 'string' && parfum) entree.parfum = parfum
  return entree
}

export function repeatNotes(cards, repeats) {
  const repetees = new Set(repeats)
  return cards
    .filter((x) => repetees.has(x.piece.id))
    .map(({ piece }) => ({ piece, message: `Portée hier : aucun autre ${piece.categorie} n’est disponible dans le dressing.` }))
}

// Parfums

// La saison vient du mois à Paris. La météo ne la change pas.
const FORMAT_MOIS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', month: 'numeric' })
const SAISON_DU_MOIS = ['hiver', 'hiver', 'printemps', 'printemps', 'printemps', 'ete', 'ete', 'ete', 'automne', 'automne', 'automne', 'hiver']
export const saisonParis = (now) => SAISON_DU_MOIS[Number(FORMAT_MOIS.format(now)) - 1]

// Avertissements affichés en évidence quand le parfum ne colle pas à tout.
const NOM_SAISON = { printemps: 'au printemps', ete: 'à l’été', automne: 'à l’automne', hiver: 'à l’hiver' }
const saisonAbsente = (saison) =>
  `Attention : il convient à l’occasion, mais pas vraiment ${NOM_SAISON[saison] ?? 'à la saison'} : aucun de tes parfums notés pour cette occasion n’a la saison cochée.`
const OCCASION_ABSENTE = 'Attention : il convient à la saison, mais pas vraiment à l’occasion : aucun de tes parfums n’est noté pour elle.'
const RIEN_COCHE = 'Attention : aucun de tes parfums n’est noté ni pour cette occasion ni pour la saison.'

const sources = (valeur) =>
  (Array.isArray(valeur) ? valeur : [])
    .filter((x) => typeof x?.url === 'string' && /^https:\/\//i.test(x.url))
    .map((x) => ({ label: typeof x.label === 'string' && x.label ? x.label : x.url, url: x.url }))

// Parfums reçus du connecteur : seuls les champs connus, avec le bon type.
export function normalizePerfumes(payload) {
  if (payload === null || typeof payload !== 'object' || !Array.isArray(payload.parfums)) return null
  const vus = new Set()
  const parfums = []
  for (const x of payload.parfums) {
    if (x === null || typeof x !== 'object') continue
    if (typeof x.id !== 'string' || x.id === '' || vus.has(x.id) || typeof x.nom !== 'string') continue
    vus.add(x.id)
    parfums.push({
      id: x.id,
      nom: x.nom,
      marque: texteOuVide(x.marque),
      saisons: textes(x.saisons),
      occasions: textes(x.occasions),
      vaporisations: texteOuVide(x.vaporisations),
      zones: texteOuVide(x.zones),
      conseil: texteOuVide(x.conseil),
      sources: sources(x.sources)
    })
  }
  return parfums
}

// Premier groupe non vide : occasion et saison, occasion seule, saison seule, tous.
// Au sport, sans flacon noté Sport, mieux vaut ne rien mettre.
export function perfumeCandidates(parfums, occasion, saison) {
  if (!Array.isArray(parfums) || parfums.length === 0) return { etat: 'aucun', candidats: [], ecart: null }
  const pourOccasion = parfums.filter((x) => x.occasions.includes(occasion))
  const pourSaison = (liste) => liste.filter((x) => x.saisons.includes(saison))
  const choix = (candidats, ecart) => ({ etat: 'choix', candidats, ecart })
  if (pourSaison(pourOccasion).length) return choix(pourSaison(pourOccasion), null)
  if (pourOccasion.length) return choix(pourOccasion, saisonAbsente(saison))
  if (occasion === 'Sport') return { etat: 'sport', candidats: [], ecart: null }
  if (pourSaison(parfums).length) return choix(pourSaison(parfums), OCCASION_ABSENTE)
  return choix(parfums, RIEN_COCHE)
}

// Un seul candidat : il est pris. Sinon celui que Claude cite, avec sa raison ;
// à défaut, le premier dans l'ordre des fiches, sans raison.
export function choosePerfume(candidats, brut) {
  if (!candidats.length) return null
  if (candidats.length === 1) return { parfum: candidats[0], raison: null }
  const cite = candidats.find((x) => x.id === brut?.id)
  if (cite) return { parfum: cite, raison: texteOuVide(brut.raison) || null }
  return { parfum: candidats[0], raison: null }
}
