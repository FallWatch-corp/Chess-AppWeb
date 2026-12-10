import { useEffect, useRef } from "react";
import { sonDuChangement, type EtatSonore } from "../sons/choisir-son";
import { jouerSon } from "../sons/jouer-son";

// Joue le son de ce qui vient d'arriver dans la partie : un coup (le mien, celui de l'adversaire,
// ou n'importe lequel pour un spectateur), l'arrivée de l'adversaire, la fin de la partie.
// L'état précédent est celui du rendu d'avant : au chargement, il n'y a rien de nouveau, donc aucun son.
export function useSonsPartie(partie: EtatSonore) {
  const avant = useRef(partie);

  useEffect(() => {
    const son = sonDuChangement(avant.current, partie);
    // On ne revient jamais à un état avec moins de coups : si une réponse plus ancienne
    // arrivait après la diffusion, le coup ne serait pas rejoué une deuxième fois.
    if (partie.coups.length >= avant.current.coups.length) avant.current = partie;
    if (son) jouerSon(son);
  }, [partie]);
}
