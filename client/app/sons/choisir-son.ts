// Quel son jouer ? Fonctions pures (sans navigateur), testées dans client/tests/choisir-son.test.mjs.
// Chaque nom correspond à un fichier client/public/sons/<nom>.ogg (ou .wav pour les sons de synthèse).

export type Son =
  | "deplacement"
  | "capture"
  | "roque"
  | "promotion"
  | "echec"
  | "mat"
  | "pat"
  | "debut"
  | "fin"
  | "illegal"
  | "temps-faible";

// Ce dont on a besoin d'une partie pour savoir ce qui vient de se passer.
export type EtatSonore = {
  statut: string;
  coups: string[]; // en notation algébrique (SAN), comme l'API les envoie : "e4", "Bxf7+", "O-O"…
  fin: { cause: string } | null;
};

// Le son d'un coup. cause : la cause de fin si ce coup termine la partie, sinon null.
// Un seul son par coup, le plus important l'emporte :
// mat ou pat, puis toute autre fin (répétition, matériel insuffisant, 50 coups), puis échec,
// promotion, roque, prise, et enfin le simple déplacement.
export function sonDuCoup(san: string, cause: string | null = null): Son {
  if (cause === "mat" || san.includes("#")) return "mat";
  if (cause === "pat") return "pat";
  if (cause !== null) return "fin";
  if (san.includes("+")) return "echec";
  if (san.includes("=")) return "promotion";
  if (san.startsWith("O-O")) return "roque";
  if (san.includes("x")) return "capture";
  return "deplacement";
}

// Le son à jouer en passant de l'état avant à l'état après (null : rien de nouveau à entendre).
// Au chargement de la page, avant et après sont le même état : aucun son.
export function sonDuChangement(avant: EtatSonore, apres: EtatSonore): Son | null {
  const terminee = apres.statut === "terminee" && avant.statut !== "terminee";
  const cause = terminee ? (apres.fin?.cause ?? null) : null;

  // Un ou plusieurs coups nouveaux (plusieurs après une reconnexion) : on n'entend que le dernier.
  if (apres.coups.length > avant.coups.length) return sonDuCoup(apres.coups.at(-1)!, cause);

  if (avant.statut === "en_attente" && apres.statut === "en_cours") return "debut";

  // Fin sans coup : abandon, temps écoulé, délai de retour dépassé.
  if (terminee) return cause === "mat" ? "mat" : cause === "pat" ? "pat" : "fin";

  return null;
}
