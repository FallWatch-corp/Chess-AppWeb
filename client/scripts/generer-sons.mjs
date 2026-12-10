// Fabrique par synthèse trois sons de la partie (client/public/sons/pat.wav, fin.wav, temps-faible.wav) :
// aucun fichier téléchargé, donc aucune question de droits. Ces sons sont versés dans le domaine public (CC0).
// Les autres sons sont des enregistrements de Kenney, eux aussi en CC0 (voir le README, « Les sons ») ;
// le script sait encore fabriquer leur ancienne version, mais ne l'écrit plus.
// Le bruit est tiré d'un générateur à graine fixe : relancer le script redonne les mêmes fichiers.
//
// Usage, depuis le dossier client : node scripts/generer-sons.mjs

import { Buffer } from 'node:buffer';
import console from 'node:console';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TAUX = 22050; // échantillons par seconde, largement assez pour des sons courts
const DOSSIER = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sons');

// Générateur pseudo-aléatoire (LCG) : le même bruit à chaque génération.
function hasard(graine) {
  let etat = graine;
  return () => {
    etat = (etat * 1664525 + 1013904223) % 4294967296;
    return (etat / 4294967296) * 2 - 1;
  };
}

function piste(duree) {
  return new Float64Array(Math.ceil(duree * TAUX));
}

// Une note : attaque de 5 ms, puis décroissance exponentielle (tau en secondes).
function note(son, debut, freq, { duree = 0.2, volume = 0.4, tau = 0.08, forme = 'sinus' } = {}) {
  const depart = Math.floor(debut * TAUX);
  const fin = Math.min(son.length, depart + Math.floor(duree * TAUX));
  for (let i = depart; i < fin; i++) {
    const t = (i - depart) / TAUX;
    const phase = 2 * Math.PI * freq * t;
    let onde = Math.sin(phase);
    // « carre » adouci : quelques harmoniques impaires, pour un son de refus plus rêche
    if (forme === 'carre') onde = Math.sin(phase) + Math.sin(3 * phase) / 3 + Math.sin(5 * phase) / 5;
    const attaque = Math.min(1, t / 0.005);
    const relache = Math.min(1, (fin - i) / (0.01 * TAUX)); // pas de clic à la coupure
    son[i] += volume * onde * attaque * relache * Math.exp(-t / tau);
  }
}

// Le « toc » d'une pièce posée sur l'échiquier : un bruit bref filtré et une note grave.
function choc(son, debut, { freq = 180, volume = 0.7, graine = 1 } = {}) {
  const bruit = hasard(graine);
  const depart = Math.floor(debut * TAUX);
  const fin = Math.min(son.length, depart + Math.floor(0.08 * TAUX));
  let filtre = 0;
  for (let i = depart; i < fin; i++) {
    const t = (i - depart) / TAUX;
    filtre += 0.35 * (bruit() - filtre); // passe-bas : un bruit sourd, pas un souffle
    son[i] += volume * filtre * Math.exp(-t / 0.012);
  }
  note(son, debut, freq, { duree: 0.08, volume: volume * 0.6, tau: 0.02 });
}

const SONS = {
  deplacement(son = piste(0.12)) {
    choc(son, 0);
    return son;
  },
  capture(son = piste(0.16)) {
    choc(son, 0, { freq: 240, volume: 0.8, graine: 2 });
    choc(son, 0.035, { freq: 200, volume: 0.6, graine: 3 });
    return son;
  },
  roque(son = piste(0.22)) {
    choc(son, 0, { graine: 4 });
    choc(son, 0.11, { freq: 160, graine: 5 });
    return son;
  },
  promotion(son = piste(0.35)) {
    choc(son, 0, { graine: 6 });
    note(son, 0.06, 784, { duree: 0.12, volume: 0.25 });
    note(son, 0.15, 1175, { duree: 0.2, volume: 0.25, tau: 0.1 });
    return son;
  },
  echec(son = piste(0.32)) {
    choc(son, 0, { graine: 7 });
    note(son, 0.04, 880, { duree: 0.12, volume: 0.3, tau: 0.06 });
    note(son, 0.13, 1175, { duree: 0.19, volume: 0.3, tau: 0.08 });
    return son;
  },
  mat(son = piste(0.8)) {
    choc(son, 0, { graine: 8 });
    note(son, 0.05, 784, { duree: 0.2, volume: 0.3, tau: 0.1 });
    note(son, 0.22, 659, { duree: 0.2, volume: 0.3, tau: 0.1 });
    note(son, 0.39, 523, { duree: 0.41, volume: 0.35, tau: 0.2 });
    return son;
  },
  pat(son = piste(0.6)) {
    choc(son, 0, { graine: 9 });
    note(son, 0.05, 587, { duree: 0.2, volume: 0.25, tau: 0.1 });
    note(son, 0.25, 587, { duree: 0.35, volume: 0.25, tau: 0.15 });
    return son;
  },
  debut(son = piste(0.55)) {
    note(son, 0, 523, { duree: 0.15, volume: 0.3, tau: 0.1 });
    note(son, 0.12, 659, { duree: 0.15, volume: 0.3, tau: 0.1 });
    note(son, 0.24, 784, { duree: 0.31, volume: 0.3, tau: 0.15 });
    return son;
  },
  fin(son = piste(0.55)) {
    note(son, 0, 659, { duree: 0.2, volume: 0.3, tau: 0.12 });
    note(son, 0.18, 523, { duree: 0.37, volume: 0.3, tau: 0.18 });
    return son;
  },
  illegal(son = piste(0.13)) {
    note(son, 0, 150, { duree: 0.13, volume: 0.25, tau: 0.08, forme: 'carre' });
    return son;
  },
  'temps-faible'(son = piste(0.3)) {
    note(son, 0, 1320, { duree: 0.09, volume: 0.25, tau: 0.05 });
    note(son, 0.15, 1320, { duree: 0.09, volume: 0.25, tau: 0.05 });
    return son;
  },
};

// WAV PCM 16 bits mono : un en-tête de 44 octets, puis les échantillons.
function versWav(son) {
  const max = Math.max(1, ...son.map(Math.abs)); // jamais de saturation
  const donnees = Buffer.alloc(son.length * 2);
  son.forEach((v, i) => donnees.writeInt16LE(Math.round((v / max) * 0.9 * 32767), i * 2));
  const entete = Buffer.alloc(44);
  entete.write('RIFF', 0);
  entete.writeUInt32LE(36 + donnees.length, 4);
  entete.write('WAVEfmt ', 8);
  entete.writeUInt32LE(16, 16); // taille du bloc fmt
  entete.writeUInt16LE(1, 20); // PCM
  entete.writeUInt16LE(1, 22); // mono
  entete.writeUInt32LE(TAUX, 24);
  entete.writeUInt32LE(TAUX * 2, 28); // octets par seconde
  entete.writeUInt16LE(2, 32); // octets par échantillon
  entete.writeUInt16LE(16, 34); // bits par échantillon
  entete.write('data', 36);
  entete.writeUInt32LE(donnees.length, 40);
  return Buffer.concat([entete, donnees]);
}

// Les sons de synthèse gardés ; les autres viennent de Kenney.
const GARDES = ['pat', 'fin', 'temps-faible'];

mkdirSync(DOSSIER, { recursive: true });
for (const [nom, fabriquer] of Object.entries(SONS)) {
  if (!GARDES.includes(nom)) continue;
  writeFileSync(join(DOSSIER, `${nom}.wav`), versWav(fabriquer()));
  console.log(`${nom}.wav`);
}
