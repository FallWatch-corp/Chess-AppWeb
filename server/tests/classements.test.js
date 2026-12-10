// Un classement Elo par catégorie de cadence : bullet, blitz, rapide, quotidien (#71).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { utiliserBaseTemporaire } = require('./helpers/base-temporaire.js');

utiliserBaseTemporaire();

const request = require('supertest');
const app = require('../app.js');
const db = require('../repository/db.js');
const { trouverOuCreerJoueur, lireClassements } = require('../repository/joueurs.js');
const { creerPartie, rejoindrePartie } = require('../services/parties.js');
const { abandonner } = require('../services/fin-partie.js');
const { verifierEcheances } = require('../services/echeances.js');
const { CATEGORIES } = require('../services/cadences.js');
const { appConnectee } = require('./helpers/session.js');
const { eloDans, fixerElo } = require('./helpers/classements.js');

let compteur = 7100;
function nouveauJoueur() {
  compteur += 1;
  return trouverOuCreerJoueur({ githubId: compteur, nom: `joueur${compteur}` });
}

// Le créateur a les blancs : le tirage des couleurs est remplacé par () => true.
function nouvellePartie(cadence, blanc = nouveauJoueur(), noir = nouveauJoueur()) {
  const partie = creerPartie(blanc.id, cadence);
  rejoindrePartie(noir.id, partie.code, () => true);
  return { id: partie.id, blanc, noir };
}

function partiesJouees(joueurId) {
  const classements = lireClassements(joueurId);
  return Object.fromEntries(CATEGORIES.map((c) => [c, classements[c].partiesJouees]));
}

function elos(joueurId) {
  return Object.fromEntries(CATEGORIES.map((c) => [c, eloDans(joueurId, c)]));
}

const UNE_CADENCE = { bullet: '1+0', blitz: '3+2', rapide: '10+0', quotidien: 'quotidien' };

test('une partie blitz ne modifie que l\'Elo blitz', () => {
  const { id, blanc, noir } = nouvellePartie('3+2');

  abandonner(id, noir.id);

  assert.deepEqual(elos(blanc.id), { bullet: 1000, blitz: 1010, rapide: 1000, quotidien: 1000 });
  assert.deepEqual(elos(noir.id), { bullet: 1000, blitz: 990, rapide: 1000, quotidien: 1000 });
  assert.deepEqual(partiesJouees(blanc.id), { bullet: 0, blitz: 1, rapide: 0, quotidien: 0 });
});

for (const categorie of CATEGORIES) {
  test(`une partie ${categorie} ne modifie que le classement ${categorie}`, () => {
    const { id, blanc, noir } = nouvellePartie(UNE_CADENCE[categorie]);

    abandonner(id, blanc.id);

    for (const autre of CATEGORIES) {
      assert.equal(eloDans(blanc.id, autre), autre === categorie ? 990 : 1000, `blanc, ${autre}`);
      assert.equal(eloDans(noir.id, autre), autre === categorie ? 1010 : 1000, `noir, ${autre}`);
    }
  });
}

test('le calcul part de l\'Elo de la catégorie, pas de celui d\'une autre', () => {
  const blanc = nouveauJoueur();
  const noir = nouveauJoueur();
  fixerElo(blanc.id, 'rapide', 1500); // ne doit pas compter dans une partie blitz
  fixerElo(blanc.id, 'blitz', 1200);
  const { id } = nouvellePartie('3+0', blanc, noir);

  abandonner(id, blanc.id);

  // 1200 contre 1000 qui perd : 1200 + 20 × (0 − 0,76) ≈ 1185 ; le rapide ne bouge pas
  assert.equal(eloDans(blanc.id, 'blitz'), 1185);
  assert.equal(eloDans(blanc.id, 'rapide'), 1500);
  const partie = db.prepare('SELECT elo_blanc_avant, elo_blanc_apres FROM parties WHERE id = ?').get(id);
  assert.deepEqual({ ...partie }, { elo_blanc_avant: 1200, elo_blanc_apres: 1185 });
});

test('une partie quotidienne perdue au temps ne modifie que le classement quotidien', () => {
  const { id, blanc, noir } = nouvellePartie('quotidien');
  db.prepare('UPDATE parties SET echeance = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', id);

  verifierEcheances(new Date());

  // les blancs étaient au trait : ils perdent au temps
  assert.deepEqual(elos(blanc.id), { bullet: 1000, blitz: 1000, rapide: 1000, quotidien: 990 });
  assert.deepEqual(elos(noir.id), { bullet: 1000, blitz: 1000, rapide: 1000, quotidien: 1010 });
});

test('la page de partie et la salle d\'attente montrent l\'Elo dans la catégorie de la partie', async () => {
  const blanc = nouveauJoueur();
  const noir = nouveauJoueur();
  fixerElo(blanc.id, 'blitz', 1300);
  fixerElo(noir.id, 'blitz', 1250);

  const enAttente = creerPartie(blanc.id, '5+0');
  const attente = await request(appConnectee(app, blanc.id)).get(`/api/parties/${enAttente.id}`);
  assert.deepEqual(attente.body.createur, { nom: blanc.nom, elo: 1300, provisoire: true });

  const apercu = await request(appConnectee(app, noir.id)).get(`/api/parties/code/${enAttente.code}`);
  assert.deepEqual(apercu.body.createur, { nom: blanc.nom, elo: 1300, provisoire: true });

  rejoindrePartie(noir.id, enAttente.code, () => true);
  const blitz = await request(appConnectee(app, blanc.id)).get(`/api/parties/${enAttente.id}`);
  assert.equal(blitz.body.blanc.elo, 1300);
  assert.equal(blitz.body.noir.elo, 1250);

  // la même paire en rapide : 1000 chacun
  const { id: rapide } = nouvellePartie('10+0', blanc, noir);
  const enRapide = await request(appConnectee(app, blanc.id)).get(`/api/parties/${rapide}`);
  assert.equal(enRapide.body.blanc.elo, 1000);
  assert.equal(enRapide.body.noir.elo, 1000);
});

test('un classement est provisoire tant que le joueur a joué moins de 10 parties dans la catégorie', async () => {
  const joueur = nouveauJoueur();
  db.prepare("UPDATE classements SET parties_jouees = 9 WHERE joueur = ? AND categorie = 'bullet'").run(joueur.id);
  db.prepare("UPDATE classements SET parties_jouees = 10 WHERE joueur = ? AND categorie = 'blitz'").run(joueur.id);

  const { body } = await request(appConnectee(app, joueur.id)).get('/api/moi');

  assert.deepEqual(body.classements.bullet, { elo: 1000, partiesJouees: 9, provisoire: true });
  assert.deepEqual(body.classements.blitz, { elo: 1000, partiesJouees: 10, provisoire: false });
});

test('/api/moi donne les quatre classements après des parties de catégories différentes', async () => {
  const joueur = nouveauJoueur();
  abandonner(nouvellePartie('1+0', joueur).id, joueur.id); // bullet perdue
  const blitz = nouvellePartie('3+0', joueur);
  abandonner(blitz.id, blitz.noir.id); // blitz gagnée

  const { body } = await request(appConnectee(app, joueur.id)).get('/api/moi');

  assert.deepEqual(Object.keys(body.classements), CATEGORIES);
  assert.equal(body.classements.bullet.elo, 990);
  assert.equal(body.classements.blitz.elo, 1010);
  assert.equal(body.classements.rapide.elo, 1000);
  assert.equal(body.classements.quotidien.elo, 1000);
});

test('l\'historique peut être filtré par catégorie', async () => {
  const joueur = nouveauJoueur();
  const blitz = nouvellePartie('3+2', joueur);
  abandonner(blitz.id, blitz.noir.id);
  const rapide = nouvellePartie('15+10', joueur);
  abandonner(rapide.id, joueur.id);
  const client = request(appConnectee(app, joueur.id));

  const toutes = await client.get('/api/parties');
  assert.deepEqual(toutes.body.map((p) => p.id).sort(), [blitz.id, rapide.id].sort());

  const seulementBlitz = await request(appConnectee(app, joueur.id)).get('/api/parties?categorie=blitz');
  assert.equal(seulementBlitz.status, 200);
  assert.deepEqual(seulementBlitz.body.map((p) => p.id), [blitz.id]);
  assert.equal(seulementBlitz.body[0].cadence.categorie, 'blitz');
  assert.deepEqual([seulementBlitz.body[0].eloAvant, seulementBlitz.body[0].eloApres], [1000, 1010]);

  const aucune = await request(appConnectee(app, joueur.id)).get('/api/parties?categorie=bullet');
  assert.deepEqual(aucune.body, []);
});

test('un filtre de catégorie inconnu répond 400', async () => {
  const joueur = nouveauJoueur();

  const reponse = await request(appConnectee(app, joueur.id)).get('/api/parties?categorie=classique');

  assert.equal(reponse.status, 400);
});

test('la migration classe les anciennes parties en Quotidien et y reporte l\'Elo existant', () => {
  // Base créée avant #65 et #71 : pas de colonne cadence, l'Elo est dans joueurs.elo.
  const chemin = path.join(mkdtempSync(path.join(tmpdir(), 'chess-appweb-avant-71-')), 'ancienne.db');
  const ancienne = new DatabaseSync(chemin);
  ancienne.exec(`
    CREATE TABLE joueurs (id INTEGER PRIMARY KEY, github_id INTEGER UNIQUE, nom TEXT, elo INTEGER DEFAULT 1000);
    CREATE TABLE parties (id INTEGER PRIMARY KEY, code TEXT UNIQUE, createur INTEGER, blanc INTEGER, noir INTEGER,
                          fen TEXT, statut TEXT DEFAULT 'en_attente', resultat TEXT);
    INSERT INTO joueurs (id, github_id, nom, elo) VALUES (1, 11, 'alice', 1234), (2, 22, 'bob', 980);
    INSERT INTO parties (code, createur, blanc, noir, fen, statut, resultat)
      VALUES ('A', 1, 1, 2, 'fen', 'terminee', 'blanc'), ('B', 1, 1, 2, 'fen', 'en_cours', NULL);
  `);
  ancienne.close();

  // db.js migre au chargement : on l'ouvre dans un autre processus, sur cette base.
  const lire = () => JSON.parse(execFileSync(
    process.execPath,
    ['-e', `const db = require('./repository/db.js');
      console.log(JSON.stringify({
        cadences: db.prepare('SELECT DISTINCT cadence FROM parties').all().map((l) => l.cadence),
        classements: db.prepare('SELECT joueur, categorie, elo, parties_jouees FROM classements ORDER BY joueur, categorie').all(),
      }));`],
    { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_PATH: chemin }, encoding: 'utf8' },
  ));
  const migree = lire();

  assert.deepEqual(migree.cadences, ['quotidien']);
  assert.deepEqual(migree.classements, [
    { joueur: 1, categorie: 'blitz', elo: 1000, parties_jouees: 0 },
    { joueur: 1, categorie: 'bullet', elo: 1000, parties_jouees: 0 },
    { joueur: 1, categorie: 'quotidien', elo: 1234, parties_jouees: 1 },
    { joueur: 1, categorie: 'rapide', elo: 1000, parties_jouees: 0 },
    { joueur: 2, categorie: 'blitz', elo: 1000, parties_jouees: 0 },
    { joueur: 2, categorie: 'bullet', elo: 1000, parties_jouees: 0 },
    { joueur: 2, categorie: 'quotidien', elo: 980, parties_jouees: 1 },
    { joueur: 2, categorie: 'rapide', elo: 1000, parties_jouees: 0 },
  ]);

  // Au démarrage suivant, la migration ne refait rien : un Elo gagné depuis n'est pas écrasé par joueurs.elo.
  const autre = new DatabaseSync(chemin);
  autre.exec("UPDATE classements SET elo = 1250 WHERE joueur = 1 AND categorie = 'quotidien'");
  autre.close();
  assert.equal(lire().classements.find((c) => c.joueur === 1 && c.categorie === 'quotidien').elo, 1250);
});
