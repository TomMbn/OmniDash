// Ne laisse sortir de la base que les champs prévus pour un parfum possédé.
// Notes, prix, pour et contre, user_id et statut restent dans la fonction.

const texte = (valeur) => (typeof valeur === 'string' && valeur.trim() ? valeur.trim() : null)
const textes = (valeur) => (Array.isArray(valeur) ? valeur.filter((x) => typeof x === 'string' && x) : [])

const sourcesSures = (valeur) =>
  (Array.isArray(valeur) ? valeur : [])
    .filter((s) => typeof s?.url === 'string' && /^https:\/\//i.test(s.url.trim()))
    .map((s) => ({ label: texte(s.label) ?? s.url.trim(), url: s.url.trim() }))

export function toPerfume(row) {
  return {
    id: String(row.id),
    nom: row.name,
    marque: texte(row.brand),
    saisons: textes(row.seasons),
    occasions: textes(row.occasions),
    vaporisations: texte(row.sprays),
    zones: texte(row.zones),
    conseil: texte(row.tip),
    sources: sourcesSures(row.sources)
  }
}
