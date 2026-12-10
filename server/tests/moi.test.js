const { test } = require('node:test');
const assert = require('node:assert/strict');
const { utiliserBaseTemporaire } = require('./helpers/base-temporaire.js');

utiliserBaseTemporaire();

const request = require('supertest');
const app = require('../app.js');
const db = require('../repository/db.js');
const { trouverOuCreerJoueur } = require('../repository/joueurs.js');
const { appConnectee } = require('./helpers/session.js');
const { eloDans, fixerElo, CLASSEMENTS_DE_DEPART } = require('./helpers/classements.js');
const { CATEGORIES } = require('../services/cadences.js');

test('la première connexion crée un joueur avec un Elo de 1000 dans les quatre catégories', () => {
  const joueur = trouverOuCreerJoueur({ githubId: 101, nom: 'alice' });

  assert.equal(joueur.nom, 'alice');
  for (const categorie of CATEGORIES) {
    assert.equal(eloDans(joueur.id, categorie), 1000, categorie);
  }
});

test('une connexion suivante réutilise le profil sans doublon et conserve ses classements', () => {
  const premier = trouverOuCreerJoueur({ githubId: 202, nom: 'bob' });
  fixerElo(premier.id, 'blitz', 1234);

  const second = trouverOuCreerJoueur({ githubId: 202, nom: 'bob' });

  assert.equal(second.id, premier.id);
  assert.equal(eloDans(second.id, 'blitz'), 1234);
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM joueurs WHERE github_id = 202').get();
  assert.equal(total, 1);
  const { lignes } = db.prepare('SELECT COUNT(*) AS lignes FROM classements WHERE joueur = ?').get(second.id);
  assert.equal(lignes, 4);
});

test('GET /api/moi sans session répond 401', async () => {
  const reponse = await request(app).get('/api/moi');

  assert.equal(reponse.status, 401);
});

test('GET /api/moi avec une session vers un joueur inexistant répond 401', async () => {
  const reponse = await request(appConnectee(app, 999999)).get('/api/moi');

  assert.equal(reponse.status, 401);
});

test('GET /api/moi connecté renvoie mon nom et mes quatre classements', async () => {
  const joueur = trouverOuCreerJoueur({ githubId: 303, nom: 'carole' });

  const reponse = await request(appConnectee(app, joueur.id)).get('/api/moi');

  assert.equal(reponse.status, 200);
  assert.deepEqual(reponse.body, { nom: 'carole', classements: CLASSEMENTS_DE_DEPART });
});
