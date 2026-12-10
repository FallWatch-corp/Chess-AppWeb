const { listerCoups } = require('../repository/parties.js');
const { trouverCadence } = require('./cadences.js');
const { joueurDansCategorie } = require('./classements.js');
const { penduleRestante } = require('./pendule.js');

// L'état complet d'une partie, vu par joueurId (null pour un anonyme ou un spectateur).
// Utilisé par HTTP (GET /api/parties/:id) et par Socket.IO : les deux envoient le même objet.
function etatPartie(partie, joueurId) {
  // couleur reste null tant que l'adversaire n'a pas rejoint, et pour un spectateur
  // Le test joueurId !== null compte : en attente, noir vaut null, et un anonyme deviendrait « noir ».
  let couleur = null;
  if (joueurId !== null && partie.blanc === joueurId) couleur = 'blanc';
  if (joueurId !== null && partie.noir === joueurId) couleur = 'noir';

  const { id, statut, fen } = partie;
  const cadence = trouverCadence(partie.cadence);
  // L'Elo affiché est celui de la catégorie de la partie (#71) : un joueur n'a pas le même en blitz et en quotidien.
  const joueur = (joueurId) => joueurDansCategorie(joueurId, cadence.categorie);
  return {
    id,
    // Seul le créateur voit le code : un spectateur qui l'aurait pourrait prendre la place de l'adversaire.
    code: partie.createur === joueurId ? partie.code : null,
    statut,
    couleur,
    fen,
    // dans une FEN, le 2e champ dit qui doit jouer : w (blancs) ou b (noirs)
    trait: fen.split(' ')[1] === 'b' ? 'noir' : 'blanc',
    // le créateur est connu dès la salle d'attente, avant que les couleurs soient tirées
    createur: joueur(partie.createur),
    blanc: joueur(partie.blanc),
    noir: joueur(partie.noir),
    coups: listerCoups(id),
    fin: finPublique(partie),
    cadence,
    // instant où le joueur au trait perd au temps (texte ISO), null en salle d'attente
    echeance: partie.echeance,
    pendule: penduleRestante(partie),
  };
}

// null tant que la partie n'est pas terminée.
// Les Elo viennent de la partie et pas du joueur : son Elo actuel a pu changer depuis.
function finPublique(partie) {
  if (partie.statut !== 'terminee') return null;
  return {
    resultat: partie.resultat,
    cause: partie.cause,
    eloBlanc: { avant: partie.elo_blanc_avant, apres: partie.elo_blanc_apres },
    eloNoir: { avant: partie.elo_noir_avant, apres: partie.elo_noir_apres },
  };
}

module.exports = { etatPartie };
