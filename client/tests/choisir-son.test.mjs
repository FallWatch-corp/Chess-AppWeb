// Tests du choix du son (client/app/sons/choisir-son.ts).
// Node lit directement le TypeScript (les types sont retirés au chargement) : pas de compilation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sonDuChangement, sonDuCoup } from '../app/sons/choisir-son.ts';

test('chaque sorte de coup a son son', () => {
  assert.equal(sonDuCoup('e4'), 'deplacement');
  assert.equal(sonDuCoup('Nf3'), 'deplacement');
  assert.equal(sonDuCoup('exd5'), 'capture');
  assert.equal(sonDuCoup('O-O'), 'roque');
  assert.equal(sonDuCoup('O-O-O'), 'roque');
  assert.equal(sonDuCoup('e8=Q'), 'promotion');
  assert.equal(sonDuCoup('Bb5+'), 'echec');
  assert.equal(sonDuCoup('Qxf7#'), 'mat');
});

test('le son le plus important l’emporte', () => {
  assert.equal(sonDuCoup('Bxf7+'), 'echec', 'une prise qui donne échec');
  assert.equal(sonDuCoup('O-O+'), 'echec', 'un roque qui donne échec');
  assert.equal(sonDuCoup('exd8=Q'), 'promotion', 'une prise avec promotion');
  assert.equal(sonDuCoup('exd8=Q+'), 'echec', 'une promotion qui donne échec');
  assert.equal(sonDuCoup('exd8=Q#'), 'mat', 'une promotion qui mate');
  assert.equal(sonDuCoup('O-O-O#'), 'mat', 'un roque qui mate');
});

test('la cause de fin du coup passe avant le reste', () => {
  assert.equal(sonDuCoup('Qxf7', 'mat'), 'mat');
  assert.equal(sonDuCoup('Kh1', 'pat'), 'pat');
  assert.equal(sonDuCoup('Qxg7', 'pat'), 'pat', 'une prise qui pate');
  assert.equal(sonDuCoup('Nf3+', 'repetition'), 'fin', 'un échec qui répète la position');
  assert.equal(sonDuCoup('Kxh7', 'materiel_insuffisant'), 'fin');
});

const attente = { statut: 'en_attente', coups: [], fin: null };
const debut = { statut: 'en_cours', coups: [], fin: null };
const apresE4 = { statut: 'en_cours', coups: ['e4'], fin: null };

test('aucun son quand rien ne change (chargement, rechargement)', () => {
  assert.equal(sonDuChangement(attente, attente), null);
  assert.equal(sonDuChangement(apresE4, apresE4), null);
  assert.equal(sonDuChangement(apresE4, { ...apresE4 }), null, 'même contenu, autre objet');
  const finie = { statut: 'terminee', coups: ['e4'], fin: { cause: 'abandon' } };
  assert.equal(sonDuChangement(finie, finie), null);
});

test('un nouveau coup joue le son de ce coup', () => {
  assert.equal(sonDuChangement(debut, apresE4), 'deplacement');
  const apresPrise = { statut: 'en_cours', coups: ['e4', 'd5', 'exd5'], fin: null };
  assert.equal(sonDuChangement(apresE4, apresPrise), 'capture', 'plusieurs coups manqués : le dernier');
});

test('un coup qui termine la partie joue le son de sa fin', () => {
  const avant = { statut: 'en_cours', coups: ['f3', 'e5', 'g4'], fin: null };
  const mat = { statut: 'terminee', coups: ['f3', 'e5', 'g4', 'Qh4#'], fin: { cause: 'mat' } };
  assert.equal(sonDuChangement(avant, mat), 'mat');
  const pat = { statut: 'terminee', coups: ['f3', 'e5', 'g4', 'Qh4'], fin: { cause: 'pat' } };
  assert.equal(sonDuChangement(avant, pat), 'pat');
  const repetition = { statut: 'terminee', coups: ['f3', 'e5', 'g4', 'Bf8'], fin: { cause: 'repetition' } };
  assert.equal(sonDuChangement(avant, repetition), 'fin');
});

test('l’arrivée de l’adversaire joue le son de début', () => {
  assert.equal(sonDuChangement(attente, debut), 'debut');
});

test('une fin sans coup joue le son de fin', () => {
  assert.equal(sonDuChangement(apresE4, { ...apresE4, statut: 'terminee', fin: { cause: 'abandon' } }), 'fin');
  assert.equal(sonDuChangement(apresE4, { ...apresE4, statut: 'terminee', fin: { cause: 'temps' } }), 'fin');
});

test('un état plus ancien (moins de coups) ne joue rien', () => {
  assert.equal(sonDuChangement(apresE4, debut), null);
});
