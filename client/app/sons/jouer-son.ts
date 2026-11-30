import type { Son } from "./choisir-son";

const CLE = "sons-actifs";

// Le choix est gardé dans le navigateur ; sans choix enregistré, le son est actif.
export function sonsActifs() {
  try {
    return localStorage.getItem(CLE) !== "non";
  } catch {
    return true; // localStorage bloqué (navigation privée) : on garde le défaut
  }
}

export function enregistrerSonsActifs(actifs: boolean) {
  try {
    localStorage.setItem(CLE, actifs ? "oui" : "non");
  } catch {
    // tant pis, le choix ne sera pas retenu
  }
}

// Trois sons sont fabriqués par synthèse (.wav), les autres sont des enregistrements de Kenney (.ogg).
const SYNTHESE: Son[] = ["pat", "fin", "temps-faible"];

// Un lecteur par son, créé au premier usage : le fichier n'est téléchargé qu'une fois.
const lecteurs = new Map<Son, HTMLAudioElement>();

// Joue un son, sauf si le joueur l'a coupé. Ne lève jamais d'erreur : si le navigateur
// refuse la lecture (aucune interaction avec la page encore), on ne joue rien, la partie continue.
export function jouerSon(son: Son) {
  if (typeof Audio === "undefined" || !sonsActifs()) return;
  try {
    let lecteur = lecteurs.get(son);
    if (!lecteur) {
      lecteur = new Audio(`/sons/${son}.${SYNTHESE.includes(son) ? "wav" : "ogg"}`);
      lecteurs.set(son, lecteur);
    }
    lecteur.currentTime = 0; // deux coups rapprochés : on relance le son depuis le début
    // play() renvoie une promesse rejetée quand le navigateur bloque la lecture
    lecteur.play()?.catch(() => {});
  } catch {
    // Audio indisponible : aucun son, rien d'autre
  }
}
