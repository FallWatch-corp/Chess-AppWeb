const { test } = require('node:test');
const assert = require('node:assert/strict');
const { utiliserBaseTemporaire } = require('./helpers/base-temporaire.js');

utiliserBaseTemporaire();
process.env.SESSION_SECRET = 'cle-de-session-de-test';
process.env.URL_CLIENT = 'http://client.test';

const request = require('supertest');
const app = require('../app.js');
const { trouverOuCreerJoueur } = require('../repository/joueurs.js');
const { creerPartie, rejoindrePartie } = require('../services/parties.js');
const { appConnectee } = require('./helpers/session.js');
const db = require('../repository/db.js');
const { jouerCoup } = require('../services/coups.js');
const { demarrerServeur, cookiePour, connecterSocket, attendre, attendreQue } = require('./helpers/temps-reel.js');

let compteur = 700;
function nouveauJoueur() {
  compteur += 1;
  return trouverOuCreerJoueur({ githubId: compteur, nom: `joueur${compteur}` });
}

function enCours(joueur) {
  return request(appConnectee(app, joueur.id)).get('/api/parties/en-cours');
}

test('je vois ma partie en attente et ma partie en cours, pas celles des autres', async () => {
  const alice = nouveauJoueur();
  const bob = nouveauJoueur();
  const carol = nouveauJoueur();
  const enAttente = creerPartie(alice.id);
  const commencee = creerPartie(alice.id);
  rejoindrePartie(bob.id, commencee.code, () => true);
  creerPartie(carol.id);

  const reponse = await enCours(alice);

  assert.equal(reponse.status, 200);
  assert.deepEqual(reponse.body.map((partie) => partie.id), [commencee.id, enAttente.id]);
});

test('GET /api/parties/en-cours sans session répond 401', async () => {
  const reponse = await request(app).get('/api/parties/en-cours');

  assert.equal(reponse.status, 401);
});

// Le créateur joue les blancs.
function commencer(blanc, noir, cadence) {
  const partie = creerPartie(blanc.id, cadence);
  rejoindrePartie(noir.id, partie.code, () => true);
  return partie.id;
}

test('mes parties à jouer d\'abord, puis les autres par échéance, vues de mon côté', async () => {
  const alice = nouveauJoueur();
  const bob = nouveauJoueur();
  const enAttente = creerPartie(alice.id).id;
  const aMoi = commencer(alice, bob, '5+0');
  const tard = commencer(alice, bob, 'quotidien');
  jouerCoup(tard, alice.id, { de: 'e2', vers: 'e4' });
  const tot = commencer(bob, alice, 'quotidien');
  jouerCoup(tot, bob.id, { de: 'e2', vers: 'e4' });
  jouerCoup(tot, alice.id, { de: 'e7', vers: 'e5' });
  // l'échéance de « tot » est dans 1 h, celle de « tard » dans 24 h
  db.prepare('UPDATE parties SET echeance = ? WHERE id = ?').run(new Date(Date.now() + 3600_000).toISOString(), tot);

  const { body } = await enCours(alice);

  assert.deepEqual(body.map((partie) => partie.id), [aMoi, tot, tard, enAttente]);
  assert.deepEqual(
    body.map(({ adversaire, aMoiDeJouer, dernierCoup }) => ({ adversaire, aMoiDeJouer, dernierCoup })),
    [
      { adversaire: bob.nom, aMoiDeJouer: true, dernierCoup: null },
      { adversaire: bob.nom, aMoiDeJouer: false, dernierCoup: 'e5' },
      { adversaire: bob.nom, aMoiDeJouer: false, dernierCoup: 'e4' },
      { adversaire: null, aMoiDeJouer: false, dernierCoup: null },
    ],
  );
  assert.equal(body[1].cadence.id, 'quotidien');
});

test('quand mon adversaire joue, mon salon personnel reçoit « parties:maj »', { timeout: 5000 }, async (t) => {
  const serveur = await demarrerServeur(app);
  t.after(() => serveur.fermer());
  const alice = nouveauJoueur();
  const bob = nouveauJoueur();
  const id = commencer(alice, bob, 'quotidien');
  const socket = connecterSocket(serveur.url, cookiePour(bob.id));
  t.after(() => socket.close());
  await attendre(socket, 'connect');

  const maj = attendreQue(socket, 'parties:maj', () => true);
  await request(appConnectee(app, alice.id)).post(`/api/parties/${id}/coups`).send({ de: 'e2', vers: 'e4' });
  await maj;
});
