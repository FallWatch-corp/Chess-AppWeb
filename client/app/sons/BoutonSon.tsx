import { useEffect, useState } from "react";
import { enregistrerSonsActifs, sonsActifs } from "./jouer-son";

// Coupe ou remet le son. Comme le thème, le choix est dans le navigateur :
// le premier rendu (serveur compris) montre le défaut, puis on lit le choix enregistré.
export function BoutonSon() {
  const [actifs, setActifs] = useState(true);

  useEffect(() => setActifs(sonsActifs()), []);

  function basculer() {
    enregistrerSonsActifs(!actifs);
    setActifs(!actifs);
  }

  return (
    <button
      type="button"
      onClick={basculer}
      aria-pressed={!actifs}
      className="rounded border px-3 py-1.5 text-sm hover:bg-gray-100"
    >
      <span aria-hidden>{actifs ? "🔊" : "🔇"}</span> Couper le son
    </button>
  );
}
