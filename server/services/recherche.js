const { trouverCadence, categorieDe } = require('./cadences.js');
const { lireClassement } = require('../repository/joueurs.js');
const { creerPartie, rejoindrePartie } = require('./parties.js');
const { ErreurApi } = require('./erreur-api.js');

// La file d'attente des joueurs qui cherchent un adversaire, une entrée par joueur (deux onglets = une entrée).
// ponytail: en mémoire, perdue au redémarrage (les clients affichent un message à la reconnexion) ;
// la mettre en base si le serveur tourne en plusieurs instances.
const file = new Map(); // joueurId -> { joueurId, elo, cadence, depuis }

// ±100 au départ, +50 toutes les 10 s, ±400 au maximum.
function fenetre(attenteMs) {
  return Math.min(100 + 50 * Math.floor(attenteMs / 10_000), 400);
}

// L'Elo (celui de la catégorie de la cadence, #71) est relu en base : le client n'envoie que la cadence.
// Relancer (autre onglet, autre cadence) remplace la recherche ; même cadence = on garde l'ancienneté.
function chercher(joueurId, cadence, maintenant = Date.now()) {
  if (!trouverCadence(cadence)) throw new ErreurApi(400, 'Cadence inconnue.');
  const avant = file.get(joueurId);
  const depuis = avant?.cadence === cadence ? avant.depuis : maintenant;
  file.set(joueurId, { joueurId, elo: lireClassement(joueurId, categorieDe(cadence)).elo, cadence, depuis });
}

function annuler(joueurId) {
  file.delete(joueurId);
}

// L'état de chaque recherche, pour l'afficher au joueur.
function etats(maintenant = Date.now()) {
  return [...file.values()].map(({ joueurId, cadence, depuis }) => ({
    joueurId, cadence, attenteMs: maintenant - depuis, fenetre: fenetre(maintenant - depuis),
  }));
}

// Associe tout ce qui peut l'être et renvoie les parties créées : [{ partieId, joueurs: [a, b] }].
// partieId vaut null si la création a échoué : les deux joueurs sont déjà sortis de la file, il faut les prévenir.
// Deux joueurs vont ensemble si même cadence et écart d'Elo dans la fenêtre des deux (la plus petite).
// Le plus ancien choisit en premier, et prend le plus proche en Elo.
// Aucun await : rien ne peut modifier la file entre le choix et le retrait, donc jamais deux parties pour un joueur.
function associer(maintenant = Date.now()) {
  const parties = [];
  // Une Map parcourue saute les entrées supprimées en route : un joueur déjà associé n'est pas revu.
  for (const a of file.values()) {
    let meilleur = null;
    for (const b of file.values()) {
      if (b === a || b.cadence !== a.cadence) continue;
      const ecart = Math.abs(a.elo - b.elo);
      const permis = Math.min(fenetre(maintenant - a.depuis), fenetre(maintenant - b.depuis));
      if (ecart <= permis && (!meilleur || ecart < Math.abs(a.elo - meilleur.elo))) meilleur = b;
    }
    if (!meilleur) continue;

    file.delete(a.joueurId);
    file.delete(meilleur.joueurId);
    const joueurs = [a.joueurId, meilleur.joueurId];
    try {
      // Les couleurs sont tirées au hasard par rejoindrePartie, comme pour une partie privée.
      const { code } = creerPartie(a.joueurId, a.cadence);
      const { id } = rejoindrePartie(meilleur.joueurId, code);
      parties.push({ partieId: id, joueurs });
    } catch (erreur) {
      console.error('Création de la partie impossible :', erreur);
      parties.push({ partieId: null, joueurs });
    }
  }
  return parties;
}

module.exports = { fenetre, chercher, annuler, etats, associer };
