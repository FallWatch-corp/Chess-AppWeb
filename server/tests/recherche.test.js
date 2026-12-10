const { setTimeout, setImmediate } = require('node:timers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { utiliserBaseTemporaire } = require('./helpers/base-temporaire.js');

utiliserBaseTemporaire();
process.env.SESSION_SECRET = 'cle-de-session-de-test';
process.env.URL_CLIENT = 'http://client.test';

const app = require('../app.js');
const { trouverOuCreerJoueur } = require('../repository/joueurs.js');
const { CATEGORIES } = require('../services/cadences.js');
const { fixerElo } = require('./helpers/classements.js');
const { trouverPartieParId } = require('../repository/parties.js');
const { fenetre, chercher, annuler, etats, associer } = require('../services/recherche.js');
const { demarrerServeur, cookiePour, connecterSocket, attendre, attendreQue } = require('./helpers/temps-reel.js');

let serveur;
before(async () => { serveur = await demarrerServeur(app); });
after(() => serveur.fermer());

let compteur = 900;
function nouveauJoueur(elo = 1000) {
  compteur += 1;
  const joueur = trouverOuCreerJoueur({ githubId: compteur, nom: `joueur${compteur}` });
  for (const categorie of CATEGORIES) fixerElo(joueur.id, categorie, elo);
  return joueur;
}

// Les tests du service sont synchrones : la minuterie du serveur ne peut pas passer au milieu.
function vider() {
  for (const { joueurId } of etats()) annuler(joueurId);
}

test('la fenêtre part de ±100, +50 toutes les 10 s, jusqu\'à ±400', () => {
  assert.deepEqual([0, 9_999, 10_000, 25_000, 60_000, 600_000].map(fenetre), [100, 100, 150, 200, 400, 400]);
});

test('deux joueurs trop éloignés ne sont associés qu\'après l\'élargissement', () => {
  vider();
  const t0 = Date.now();
  const a = nouveauJoueur(1000);
  const b = nouveauJoueur(1180);
  chercher(a.id, '5+0', t0);
  chercher(b.id, '5+0', t0);

  assert.deepEqual(associer(t0 + 9_000), []); // écart 180 > ±100
  assert.deepEqual(associer(t0 + 15_000), []); // 180 > ±150
  assert.equal(associer(t0 + 20_000).length, 1); // 180 ≤ ±200
});

test('la fenêtre retenue est la plus petite des deux (le dernier arrivé)', () => {
  vider();
  const t0 = Date.now();
  const ancien = nouveauJoueur(1000);
  const nouveau = nouveauJoueur(1180);
  chercher(ancien.id, '5+0', t0);
  chercher(nouveau.id, '5+0', t0 + 20_000);

  assert.deepEqual(associer(t0 + 20_000), []); // ±200 pour l'ancien, mais ±100 pour le nouveau
  assert.equal(associer(t0 + 40_000).length, 1); // ±200 pour les deux
});

test('l\'Elo utilisé est celui de la catégorie de la cadence', () => {
  vider();
  const t0 = Date.now();
  const a = nouveauJoueur(1000);
  const b = nouveauJoueur(1000);
  fixerElo(b.id, 'blitz', 1500); // proches en rapide, loin en blitz
  chercher(a.id, '5+0', t0);
  chercher(b.id, '5+0', t0);
  assert.deepEqual(associer(t0), []);

  chercher(a.id, '10+0', t0);
  chercher(b.id, '10+0', t0);
  assert.equal(associer(t0).length, 1);
});

test('le plus proche en Elo est choisi, et seulement à la même cadence', () => {
  vider();
  const t0 = Date.now();
  const a = nouveauJoueur(1000);
  const loin = nouveauJoueur(1090);
  const proche = nouveauJoueur(1020);
  const autreCadence = nouveauJoueur(1000);
  chercher(a.id, '5+0', t0);
  chercher(loin.id, '5+0', t0);
  chercher(autreCadence.id, '10+0', t0);
  chercher(proche.id, '5+0', t0);

  const [partie, ...rien] = associer(t0);

  assert.deepEqual(rien, []);
  assert.deepEqual(partie.joueurs, [a.id, proche.id]);
  const enBase = trouverPartieParId(partie.partieId);
  assert.equal(enBase.statut, 'en_cours');
  assert.equal(enBase.cadence, '5+0');
  assert.deepEqual([enBase.blanc, enBase.noir].sort(), [a.id, proche.id].sort());
  // Les deux restants attendent toujours.
  assert.deepEqual(etats(t0).map((e) => e.joueurId).sort(), [loin.id, autreCadence.id].sort());
  vider();
});

test('deux recherches du même joueur = une seule entrée, jamais associé à lui-même', () => {
  vider();
  const a = nouveauJoueur();
  chercher(a.id, '5+0');
  chercher(a.id, '5+0');

  assert.equal(etats().length, 1);
  assert.deepEqual(associer(), []);
  vider();
});

test('une cadence inconnue est refusée', () => {
  assert.throws(() => chercher(nouveauJoueur().id, '7+7'), /Cadence inconnue/);
});

// --- Par Socket.IO ---

function connecter(t, joueur) {
  const socket = connecterSocket(serveur.url, joueur && cookiePour(joueur.id));
  t.after(() => socket.close());
  return socket;
}

test('deux joueurs proches en Elo reçoivent la même partie', { timeout: 5000 }, async (t) => {
  vider();
  const a = connecter(t, nouveauJoueur(1500));
  const b = connecter(t, nouveauJoueur(1550));
  await Promise.all([attendre(a, 'connect'), attendre(b, 'connect')]);
  const trouveeA = attendre(a, 'recherche:trouvee');
  const trouveeB = attendre(b, 'recherche:trouvee');

  assert.deepEqual(await a.emitWithAck('recherche:lancer', '3+0'), { ok: true });
  assert.deepEqual(await b.emitWithAck('recherche:lancer', '3+0'), { ok: true });

  const [pourA, pourB] = await Promise.all([trouveeA, trouveeB]);
  assert.equal(pourA.partieId, pourB.partieId);
  assert.equal(etats().length, 0);
});

test('pendant la recherche, le joueur reçoit le temps écoulé et sa fenêtre', { timeout: 5000 }, async (t) => {
  vider();
  const socket = connecter(t, nouveauJoueur(2600));
  await attendre(socket, 'connect');
  await socket.emitWithAck('recherche:lancer', '15+10');

  const etat = await attendreQue(socket, 'recherche:etat', () => true, 2000);
  assert.equal(etat.fenetre, 100);
  assert.ok(etat.attenteMs >= 0);
  socket.emit('recherche:annuler');
});

test('annuler retire de la file et prévient mes autres onglets', { timeout: 5000 }, async (t) => {
  vider();
  const joueur = nouveauJoueur();
  const onglet1 = connecter(t, joueur);
  const onglet2 = connecter(t, joueur);
  await Promise.all([attendre(onglet1, 'connect'), attendre(onglet2, 'connect')]);
  await onglet1.emitWithAck('recherche:lancer', '1+0');
  assert.equal(etats().length, 1);

  const annulee = attendre(onglet2, 'recherche:annulee');
  await onglet1.emitWithAck('recherche:annuler');
  await annulee;
  assert.equal(etats().length, 0);
});

test('fermer mon dernier onglet de recherche me retire de la file, pas avant', { timeout: 5000 }, async (t) => {
  vider();
  const joueur = nouveauJoueur();
  const onglet1 = connecter(t, joueur);
  const onglet2 = connecter(t, joueur);
  await Promise.all([attendre(onglet1, 'connect'), attendre(onglet2, 'connect')]);
  await onglet1.emitWithAck('recherche:lancer', '1+0');
  await onglet2.emitWithAck('recherche:lancer', '1+0');

  onglet1.close();
  await new Promise((ok) => setTimeout(ok, 300)); // le temps que le serveur traite la déconnexion
  assert.equal(etats().length, 1);

  onglet2.close();
  const limite = Date.now() + 2000;
  while (etats().length > 0 && Date.now() < limite) await new Promise((ok) => setImmediate(ok));
  assert.equal(etats().length, 0);
});

test('quitter la recherche me retire de la file même si une page de partie reste ouverte', { timeout: 5000 }, async (t) => {
  vider();
  const joueur = nouveauJoueur();
  const recherche = connecter(t, joueur);
  const pagePartie = connecter(t, joueur); // dans joueur:<id> aussi, mais sans recherche
  await Promise.all([attendre(recherche, 'connect'), attendre(pagePartie, 'connect')]);
  await recherche.emitWithAck('recherche:lancer', '1+0');

  recherche.close();
  const limite = Date.now() + 2000;
  while (etats().length > 0 && Date.now() < limite) await new Promise((ok) => setImmediate(ok));
  assert.equal(etats().length, 0);
});

test('un anonyme ne peut pas lancer de recherche', { timeout: 5000 }, async (t) => {
  const socket = connecter(t, null);
  await attendre(socket, 'connect');

  const reponse = await socket.emitWithAck('recherche:lancer', '5+0');

  assert.match(reponse.erreur, /connecté/);
  assert.equal(etats().length, 0);
});
