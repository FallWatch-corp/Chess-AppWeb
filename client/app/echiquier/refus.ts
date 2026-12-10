import { Chess, type Square } from "chess.js";

// Les cases à montrer en rouge quand un coup est refusé : toujours la case de départ,
// et la case du roi si, après ce coup, il serait en échec (il l'était déjà, ou le coup le découvre).
// C'est seulement pour l'affichage : le refus lui-même vient du serveur.
export function casesRefus(fen: string, de: string, vers: string): string[] {
  const cases = [de];
  try {
    const echecs = new Chess(fen);
    const piece = echecs.get(de as Square);
    if (!piece) return cases;
    // On déplace la pièce à la main, sans les règles, pour voir si le roi resterait attaqué.
    echecs.remove(de as Square);
    echecs.put(piece, vers as Square);
    const roi = piece.type === "k" ? vers : echecs.findPiece({ type: "k", color: piece.color })[0];
    const adversaire = piece.color === "w" ? "b" : "w";
    if (roi && echecs.isAttacked(roi as Square, adversaire)) cases.push(roi);
  } catch {
    // FEN ou case invalide : la case de départ suffit
  }
  return cases;
}
