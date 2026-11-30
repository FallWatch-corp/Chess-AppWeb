const { trouverJoueurParId, lireClassement, lireClassements } = require('../repository/joueurs.js');

// Sous ce nombre de parties dans une catégorie, le classement est « provisoire » (affiché « 1000? »).
const PARTIES_AVANT_STABLE = 10;

function classementPublic({ elo, partiesJouees }) {
  return { elo, partiesJouees, provisoire: partiesJouees < PARTIES_AVANT_STABLE };
}

// Les quatre classements d'un joueur : { bullet: { elo, partiesJouees, provisoire }, blitz: …, … }
function classementsPublics(joueurId) {
  const classements = lireClassements(joueurId);
  for (const categorie of Object.keys(classements)) {
    classements[categorie] = classementPublic(classements[categorie]);
  }
  return classements;
}

// Un joueur tel qu'on l'affiche dans une partie : son nom et son Elo dans la catégorie de cette partie.
// null tant que personne n'a cette place (adversaire pas encore arrivé).
function joueurDansCategorie(joueurId, categorie) {
  if (joueurId === null) return null;
  const { nom } = trouverJoueurParId(joueurId);
  const { elo, provisoire } = classementPublic(lireClassement(joueurId, categorie));
  return { nom, elo, provisoire };
}

module.exports = { PARTIES_AVANT_STABLE, classementsPublics, joueurDansCategorie };
