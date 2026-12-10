import { useEffect, useState } from "react";

// « 18 h 42 min pour jouer » en quotidien. Calculé seulement dans le navigateur :
// le serveur et le navigateur n'ont pas la même heure, React refuserait deux rendus différents.
export function TempsPourJouer({ echeance }: { echeance: string }) {
  const [heure, setHeure] = useState<number | null>(null);

  useEffect(() => {
    setHeure(Date.now()); // tout de suite, sans attendre les 30 premières secondes
    const minuterie = setInterval(() => setHeure(Date.now()), 30_000);
    return () => clearInterval(minuterie);
  }, [echeance]); // une nouvelle échéance (coup de l'adversaire) se recalcule tout de suite

  if (heure === null) return null; // pendant le rendu serveur

  const reste = Date.parse(echeance) - heure;
  if (reste <= 0) return <p className="text-sm text-red-600">Temps écoulé</p>;

  // Arrondi à la minute supérieure : « 1 min » jusqu'à la dernière seconde, jamais « 0 min ».
  // Plafonné à 24 h : l'horloge du serveur, un peu en avance, donnerait sinon « 24 h 1 min » juste après un coup.
  const minutes = Math.min(Math.ceil(reste / 60_000), 24 * 60);

  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  const texte = h > 0 ? `${h} h ${min} min` : `${min} min`;
  return <p className="text-sm text-gray-500">{texte} pour jouer</p>;
}
