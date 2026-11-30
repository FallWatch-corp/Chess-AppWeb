const { setInterval } = require('node:timers');
const { chercher, annuler, etats, associer } = require('../services/recherche.js');
const { ErreurApi } = require('../services/erreur-api.js');

// Toutes les secondes : la fenêtre d'Elo s'élargit, des joueurs peuvent maintenant aller ensemble.
// Chaque joueur reçoit aussi le temps écoulé et sa fenêtre actuelle, dans son salon personnel (tous ses onglets).
function demarrerRecherche(io) {
  // unref : la minuterie seule ne garde pas le processus en vie (fin des tests).
  setInterval(() => tour(io), 1000).unref();
}

function tour(io) {
  try {
    for (const { partieId, joueurs } of associer()) {
      for (const joueurId of joueurs) io.to(`joueur:${joueurId}`).emit('recherche:trouvee', { partieId });
    }
    for (const { joueurId, attenteMs, fenetre } of etats()) {
      io.to(`joueur:${joueurId}`).emit('recherche:etat', { attenteMs, fenetre });
    }
  } catch (erreur) {
    // Une exception dans une minuterie ferait planter le serveur.
    console.error('Recherche d\'adversaire impossible :', erreur);
  }
}

// L'identité vient de socket.data (le cookie), le message ne contient que la cadence.
function brancherRecherche(io, socket) {
  socket.on('recherche:lancer', (cadence, repondre) => {
    if (typeof repondre !== 'function') return;
    const joueur = socket.data.joueur;
    if (!joueur) return repondre({ erreur: 'Vous devez être connecté pour rechercher un joueur.' });
    try {
      chercher(joueur.id, cadence);
      repondre({ ok: true });
      tour(io); // sans attendre la seconde suivante
    } catch (erreur) {
      if (!(erreur instanceof ErreurApi)) console.error(erreur);
      repondre({ erreur: erreur instanceof ErreurApi ? erreur.message : 'Erreur interne.' });
    }
  });

  socket.on('recherche:annuler', (repondre) => {
    const joueur = socket.data.joueur;
    if (joueur) {
      annuler(joueur.id);
      // Les autres onglets arrêtent aussi d'afficher la recherche.
      io.to(`joueur:${joueur.id}`).emit('recherche:annulee');
    }
    if (typeof repondre === 'function') repondre({ ok: true });
  });

  // Plus aucune connexion ouverte (onglets fermés, déconnexion) : on sort de la file.
  socket.on('disconnect', async () => {
    const joueur = socket.data.joueur;
    if (!joueur) return;
    const restants = await io.in(`joueur:${joueur.id}`).fetchSockets();
    if (restants.length === 0) annuler(joueur.id);
  });
}

module.exports = { demarrerRecherche, brancherRecherche };
