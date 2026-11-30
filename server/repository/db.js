const { DatabaseSync } = require('node:sqlite');
const { mkdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
// une simple liste, sans dépendance : la migration des classements en a besoin
const { CADENCES, CATEGORIES } = require('../services/cadences.js');

const cheminBase = path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/chess-app.db');
mkdirSync(path.dirname(cheminBase), { recursive: true });

const db = new DatabaseSync(cheminBase);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 2000;');
db.exec(readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// CREATE TABLE IF NOT EXISTS ne touche pas une table qui existe déjà :
// les colonnes ajoutées après coup doivent être ajoutées à la main aux anciennes bases.
const colonnesParties = db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
for (const colonne of ['cause', 'terminee_le', 'echeance']) {
  if (!colonnesParties.includes(colonne)) {
    db.exec(`ALTER TABLE parties ADD COLUMN ${colonne} TEXT`);
  }
}
if (!colonnesParties.includes('cadence')) {
  db.exec(`ALTER TABLE parties ADD COLUMN cadence TEXT NOT NULL DEFAULT '10+0'`);
  // Les parties créées avant les cadences n'avaient pas de pendule, donc pas de limite de temps :
  // elles sont classées Quotidien (#71).
  db.exec(`UPDATE parties SET cadence = 'quotidien'`);
}
for (const colonne of ['temps_blanc', 'temps_noir']) {
  if (!colonnesParties.includes(colonne)) {
    db.exec(`ALTER TABLE parties ADD COLUMN ${colonne} INTEGER`);
  }
}

// Les quatre classements de chaque joueur (#71). Seuls les classements absents sont créés, donc
// en pratique ceux des joueurs inscrits avant #71 (les nouveaux les reçoivent dans repository/joueurs.js).
// Leur ancien Elo (joueurs.elo) devient leur Elo Quotidien, les autres catégories partent de 1000,
// et parties_jouees compte les parties déjà terminées de la catégorie.
const insertClassementsManquants = db.prepare(`
  INSERT INTO classements (joueur, categorie, elo, parties_jouees)
  SELECT j.id, ?1,
         CASE WHEN ?1 = 'quotidien' THEN j.elo ELSE 1000 END,
         (SELECT COUNT(*) FROM parties p
          WHERE p.statut = 'terminee' AND (p.blanc = j.id OR p.noir = j.id)
            AND p.cadence IN (SELECT value FROM json_each(?2)))
  FROM joueurs j
  WHERE NOT EXISTS (SELECT 1 FROM classements c WHERE c.joueur = j.id AND c.categorie = ?1)
`);
db.exec('BEGIN');
try {
  for (const categorie of CATEGORIES) {
    const cadences = CADENCES.filter((c) => c.categorie === categorie).map((c) => c.id);
    insertClassementsManquants.run(categorie, JSON.stringify(cadences));
  }
  db.exec('COMMIT');
} catch (erreur) {
  db.exec('ROLLBACK');
  throw erreur;
}

module.exports = db;
