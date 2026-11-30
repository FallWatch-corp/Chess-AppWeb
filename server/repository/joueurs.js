const db = require('./db.js');
const { CATEGORIES } = require('../services/cadences.js');

// Si le joueur n'existe pas on le crée.
// S'il existe deja on garde ses classements et on met juste son nom a jour.
const upsertParGithubId = db.prepare(`
  INSERT INTO joueurs (github_id, nom) VALUES (?, ?)
  ON CONFLICT (github_id) DO UPDATE SET nom = excluded.nom
  RETURNING id, nom, elo
`);

// OR IGNORE : à la connexion suivante, les classements existent déjà et ne bougent pas.
// Un nouveau classement part de 1000, sans partie jouée (valeurs par défaut du schéma).
const insertClassement = db.prepare('INSERT OR IGNORE INTO classements (joueur, categorie) VALUES (?, ?)');

const selectParId = db.prepare('SELECT id, nom, elo FROM joueurs WHERE id = ?');

const selectClassements = db.prepare('SELECT categorie, elo, parties_jouees FROM classements WHERE joueur = ?');
const selectClassement = db.prepare('SELECT elo, parties_jouees FROM classements WHERE joueur = ? AND categorie = ?');

// Une partie de plus dans la catégorie, avec le nouvel Elo.
const updateClassement = db.prepare(`
  UPDATE classements SET elo = ?, parties_jouees = parties_jouees + 1
  WHERE joueur = ? AND categorie = ?
`);
// Transitoire : l'en-tête (/api/moi) et la page de partie lisent encore joueurs.elo.
// Retiré quand l'API enverra l'Elo de la catégorie (#71, PR suivante).
const updateEloAffiche = db.prepare('UPDATE joueurs SET elo = ? WHERE id = ?');

// Le joueur et ses quatre classements sont créés ensemble.
function trouverOuCreerJoueur({ githubId, nom }) {
  db.exec('BEGIN');
  try {
    const joueur = upsertParGithubId.get(githubId, nom);
    for (const categorie of CATEGORIES) insertClassement.run(joueur.id, categorie);
    db.exec('COMMIT');
    return joueur;
  } catch (erreur) {
    db.exec('ROLLBACK');
    throw erreur;
  }
}

function trouverJoueurParId(id) {
  return selectParId.get(id);
}

// { elo, partiesJouees } du joueur dans une catégorie.
function lireClassement(joueurId, categorie) {
  const { elo, parties_jouees: partiesJouees } = selectClassement.get(joueurId, categorie);
  return { elo, partiesJouees };
}

// Les quatre classements, dans l'ordre de CATEGORIES : { bullet: { elo, partiesJouees }, blitz: …, … }
function lireClassements(joueurId) {
  const lignes = selectClassements.all(joueurId);
  const classements = {};
  for (const categorie of CATEGORIES) {
    const ligne = lignes.find((l) => l.categorie === categorie);
    classements[categorie] = { elo: ligne.elo, partiesJouees: ligne.parties_jouees };
  }
  return classements;
}

// À appeler dans la transaction de la fin de partie (repository/parties.js).
function classerPartie(joueurId, categorie, elo) {
  updateClassement.run(elo, joueurId, categorie);
  updateEloAffiche.run(elo, joueurId);
}

module.exports = {
  trouverOuCreerJoueur,
  trouverJoueurParId,
  lireClassement,
  lireClassements,
  classerPartie,
};
