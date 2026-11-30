const db = require('./db.js');
const { classerPartie } = require('./joueurs.js');

const insertPartie = db.prepare(`
  INSERT INTO parties (code, createur, fen, cadence) VALUES (?, ?, ?, ?)
  RETURNING id, code, statut, cadence
`);

const selectParId = db.prepare(`
  SELECT id, code, createur, blanc, noir, fen, statut, cadence, resultat, cause,
         elo_blanc_avant, elo_blanc_apres, elo_noir_avant, elo_noir_apres, echeance, temps_blanc, temps_noir
  FROM parties WHERE id = ?
`);

const selectParCode = db.prepare(`
  SELECT id, code, createur, blanc, noir, fen, statut, cadence, echeance, temps_blanc, temps_noir
  FROM parties WHERE code = ?
`);

// Le WHERE statut = 'en_attente' est important : si deux joueurs rejoignent
// en meme temps, seulement le premier va modifier la ligne.
const updateDemarrer = db.prepare(`
  UPDATE parties SET blanc = ?, noir = ?, statut = 'en_cours', echeance = ?, temps_blanc = ?, temps_noir = ?
  WHERE id = ? AND statut = 'en_attente'
`);

// Le WHERE fen = ? fait comme pour demarrer : si deux coups arrivent en meme temps
// sur la meme position, seulement le premier modifie la ligne.
const updateFen = db.prepare(`
  UPDATE parties SET fen = ?, echeance = ?, temps_blanc = ?, temps_noir = ?
  WHERE id = ? AND fen = ? AND statut = 'en_cours'
`);

// Pour un abandon, les deux FEN valent null : la position ne change pas
// et on ne vérifie pas qu'elle est restée la même (l'abandon vaut quelle que soit la position).
// De même, sans coup (abandon, temps), la pendule garde ses valeurs ; un coup qui termine la partie l'enregistre.
const updateTerminer = db.prepare(`
  UPDATE parties
  SET fen = COALESCE(?, fen), statut = 'terminee', resultat = ?, cause = ?,
      echeance = COALESCE(?, echeance), temps_blanc = COALESCE(?, temps_blanc), temps_noir = COALESCE(?, temps_noir),
      elo_blanc_avant = ?, elo_blanc_apres = ?,
      elo_noir_avant = ?, elo_noir_apres = ?,
      terminee_le = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
  WHERE id = ? AND fen = COALESCE(?, fen) AND statut = 'en_cours'
`);

// Les parties terminées d'un joueur, de la plus récente à la plus ancienne.
// "id DESC" départage deux parties finies dans la même seconde.
// ponytail: renvoie tout l'historique d'un coup, ajouter LIMIT/OFFSET si un joueur a des centaines de parties
const selectTerminees = db.prepare(`
  SELECT p.id, p.blanc, p.noir, p.resultat, p.cause, p.terminee_le,
         p.elo_blanc_avant, p.elo_blanc_apres, p.elo_noir_avant, p.elo_noir_apres,
         jb.nom AS nom_blanc, jn.nom AS nom_noir, p.cadence
  FROM parties p
  JOIN joueurs jb ON jb.id = p.blanc
  JOIN joueurs jn ON jn.id = p.noir
  WHERE p.statut = 'terminee' AND (p.blanc = ? OR p.noir = ?)
  ORDER BY p.terminee_le DESC, p.id DESC
`);

// Les parties d'un joueur qui ne sont pas terminées (en attente d'un adversaire ou en cours),
// avec les noms des joueurs (null en attente) et le dernier coup (null avant le premier).
const selectEnCours = db.prepare(`
  SELECT p.id, p.statut, p.blanc, p.noir, p.fen, p.cadence, p.echeance,
         jb.nom AS nom_blanc, jn.nom AS nom_noir,
         (SELECT coup FROM coups WHERE partie = p.id ORDER BY ordre DESC LIMIT 1) AS dernier_coup
  FROM parties p
  LEFT JOIN joueurs jb ON jb.id = p.blanc
  LEFT JOIN joueurs jn ON jn.id = p.noir
  WHERE p.statut IN ('en_attente', 'en_cours') AND (p.createur = ? OR p.blanc = ? OR p.noir = ?)
  ORDER BY p.id DESC
`);

// Les parties quotidiennes dont la date limite du prochain coup est passée.
// Les dates ISO se comparent comme du texte : '2026-11-25T…' < '2026-11-26T…'.
const selectEnRetard = db.prepare(`
  SELECT id FROM parties
  WHERE statut = 'en_cours' AND echeance IS NOT NULL AND echeance < ?
`);

// ordre = nombre de coups déjà joués + 1
const insertCoup = db.prepare(`
  INSERT INTO coups (partie, ordre, coup)
  VALUES (?, (SELECT COUNT(*) + 1 FROM coups WHERE partie = ?), ?)
`);

const selectCoups = db.prepare('SELECT coup FROM coups WHERE partie = ? ORDER BY ordre');

// Attention : ça plante (erreur 2067) si le code est deja utilisé.
function insererPartie({ code, createurId, fen, cadence }) {
  return insertPartie.get(code, createurId, fen, cadence);
}

function trouverPartieParId(id) {
  return selectParId.get(id);
}

function trouverPartieParCode(code) {
  return selectParCode.get(code);
}

// Retourne false si la partie n'était plus en attente.
function demarrerPartie({ id, blancId, noirId, echeance = null, tempsBlanc = null, tempsNoir = null }) {
  return updateDemarrer.run(blancId, noirId, echeance, tempsBlanc, tempsNoir, id).changes === 1;
}

// La nouvelle FEN et le coup sont enregistrés ensemble ou pas du tout.
// Retourne false si la position a changé entre-temps (rien n'est enregistré).
function enregistrerCoup({ id, ancienneFen, nouvelleFen, coup, echeance = null, tempsBlanc = null, tempsNoir = null }) {
  db.exec('BEGIN');
  try {
    if (updateFen.run(nouvelleFen, echeance, tempsBlanc, tempsNoir, id, ancienneFen).changes !== 1) {
      db.exec('ROLLBACK');
      return false;
    }
    insertCoup.run(id, id, coup);
    db.exec('COMMIT');
    return true;
  } catch (erreur) {
    db.exec('ROLLBACK');
    throw erreur;
  }
}

// Fin de partie : le dernier coup (s'il y en a un), la position, le statut, le résultat,
// la cause et les deux nouveaux Elo sont enregistrés ensemble ou pas du tout.
// Les Elo sont ceux de la catégorie de la partie (#71) : les autres classements ne bougent pas.
// resultat : 'blanc', 'noir' ou 'nulle'.
// cause : 'mat', 'abandon', 'temps' (quotidien), ou pour une nulle 'pat', 'materiel_insuffisant',
// 'repetition', 'cinquante_coups'. Une nulle au temps (gagnant sans matériel pour mater) garde 'temps'.
// Sans coup (abandon, temps), ancienneFen, nouvelleFen, coup et la pendule sont absents.
// Retourne false si la partie n'était plus en cours (rien n'est enregistré).
function enregistrerFinDePartie({
  id, ancienneFen = null, nouvelleFen = null, coup, resultat, cause,
  echeance = null, tempsBlanc = null, tempsNoir = null,
  categorie, blancId, noirId, eloBlancAvant, eloBlancApres, eloNoirAvant, eloNoirApres,
}) {
  db.exec('BEGIN');
  try {
    const modifie = updateTerminer.run(
      nouvelleFen, resultat, cause,
      echeance, tempsBlanc, tempsNoir,
      eloBlancAvant, eloBlancApres, eloNoirAvant, eloNoirApres,
      id, ancienneFen,
    ).changes;
    if (modifie !== 1) {
      db.exec('ROLLBACK');
      return false;
    }
    if (coup) insertCoup.run(id, id, coup);
    classerPartie(blancId, categorie, eloBlancApres);
    classerPartie(noirId, categorie, eloNoirApres);
    db.exec('COMMIT');
    return true;
  } catch (erreur) {
    db.exec('ROLLBACK');
    throw erreur;
  }
}

function listerPartiesTerminees(joueurId) {
  return selectTerminees.all(joueurId, joueurId);
}

function listerPartiesEnCours(joueurId) {
  return selectEnCours.all(joueurId, joueurId, joueurId);
}

function listerCoups(partieId) {
  return selectCoups.all(partieId).map((ligne) => ligne.coup);
}

function listerPartiesEnRetard(maintenantIso) {
  return selectEnRetard.all(maintenantIso);
}

module.exports = {
  insererPartie,
  trouverPartieParId,
  trouverPartieParCode,
  demarrerPartie,
  enregistrerCoup,
  enregistrerFinDePartie,
  listerCoups,
  listerPartiesTerminees,
  listerPartiesEnCours,
  listerPartiesEnRetard,
};
