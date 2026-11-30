// Vérification de casesRefus : node app/echiquier/refus.check.ts
import assert from "node:assert/strict";
import { casesRefus } from "./refus.ts";

// Coup simplement impossible (une tour ne saute pas) : seulement la case de départ.
assert.deepEqual(casesRefus("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "a1", "a3"), ["a1"]);

// Roi en échec par la dame en h4 (après f3 e5 g4) : un coup qui ne pare pas montre aussi le roi.
const echec = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
assert.deepEqual(casesRefus(echec, "a2", "a3"), ["a2", "e1"]);

// Pièce clouée : le fou e2 protège le roi e1 de la tour e8.
const cloue = "4r2k/8/8/8/8/8/4B3/4K3 w - - 0 1";
assert.deepEqual(casesRefus(cloue, "e2", "d3"), ["e2", "e1"]);

// Le roi qui va sur une case attaquée : sa case d'arrivée.
assert.deepEqual(casesRefus("4r2k/8/8/8/8/8/8/3K4 w - - 0 1", "d1", "e1"), ["d1", "e1"]);

console.log("casesRefus : ok");
