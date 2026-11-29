// Les classements Elo par catégorie (#71), tels que l'API les envoie (server/services/classements.js).
import { categoriesCadences, type Cadence } from "./cadence";

export type Categorie = Cadence["categorie"];
export type Classement = { elo: number; partiesJouees: number; provisoire: boolean };
export type Classements = Record<Categorie, Classement>;

// Ordre d'affichage : bullet, blitz, rapide, quotidien (le même que le serveur).
export const CATEGORIES = Object.keys(categoriesCadences) as Categorie[];

// « 1032 », ou « 1000? » tant que le classement est provisoire (moins de 10 parties dans la catégorie).
export function formaterElo(elo: number, provisoire: boolean): string {
  return provisoire ? `${elo}?` : String(elo);
}
