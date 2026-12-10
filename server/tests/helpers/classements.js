// Lire ou fixer l'Elo d'un joueur dans une catégorie, pour préparer et vérifier les tests (#71).
// À charger après utiliserBaseTemporaire() : db.js ouvre la base au chargement.
const db = require('../../repository/db.js');
const { lireClassement } = require('../../repository/joueurs.js');

function eloDans(joueurId, categorie) {
  return lireClassement(joueurId, categorie).elo;
}

function fixerElo(joueurId, categorie, elo) {
  db.prepare('UPDATE classements SET elo = ? WHERE joueur = ? AND categorie = ?').run(elo, joueurId, categorie);
}

// Ce que /api/moi renvoie pour un joueur qui n'a encore joué aucune partie.
const DEPART = { elo: 1000, partiesJouees: 0, provisoire: true };
const CLASSEMENTS_DE_DEPART = { bullet: DEPART, blitz: DEPART, rapide: DEPART, quotidien: DEPART };

module.exports = { eloDans, fixerElo, CLASSEMENTS_DE_DEPART };
