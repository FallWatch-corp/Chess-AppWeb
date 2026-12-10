# Chess-AppWeb

Application web d'échecs en ligne : on se connecte avec GitHub, on crée une partie privée en choisissant sa cadence, on partage son code, et on joue contre la personne qui l'a reçu. Chaque joueur a un classement Elo par catégorie de cadence : bullet, blitz, rapide et quotidien.

| Partie | Technologies |
| --- | --- |
| API (`server/`) | Node.js, Express, Socket.IO, SQLite (`node:sqlite`), chess.js |
| Client (`client/`) | React Router (mode framework, rendu côté serveur), socket.io-client, react-chessboard, Tailwind CSS |
| Livraison | Docker, GitHub Actions, images publiées sur ghcr.io |

Le dépôt est un monorepo npm avec deux *workspaces* : `server` et `client`. Un seul `npm install` à la racine installe tout.

- [Démarrer en développement](#démarrer-en-développement)
- [Lancer les tests](#lancer-les-tests)
- [Déployer avec Docker](#déployer-avec-docker)
- [Règles des échecs : chess.js](#règles-des-échecs--chessjs)
- [Cadences](#cadences)
- [Classements Elo par catégorie](#classements-elo-par-catégorie)
- [Les sons](#les-sons)
- [Temps réel : Socket.IO](#temps-réel--socketio)

---

## Démarrer en développement

### 1. Prérequis

- **Node.js 24**, la version utilisée par la CI et les images Docker. L'API utilise `node:sqlite` et l'option `--env-file`, qui demandent un Node récent. Vérifie avec `node --version`.
- **npm**, fourni avec Node.
- **Git**.
- Un **compte GitHub**, pour créer l'application OAuth et se connecter.
- Optionnel : **Docker Desktop**, pour démarrer avec Docker plutôt qu'avec Node.

### 2. Créer l'application GitHub OAuth

La connexion passe par GitHub. Il faut déclarer une application OAuth une fois par environnement (une pour le développement, une pour le déploiement).

1. Ouvre [github.com/settings/applications/new](https://github.com/settings/applications/new) (Settings → Developer settings → OAuth Apps → New OAuth App).
2. Remplis le formulaire :

   | Champ | Valeur en développement |
   | --- | --- |
   | Application name | ce que tu veux, par exemple `Chess-AppWeb dev` |
   | Homepage URL | `http://localhost:5173` |
   | Redirect URI | `http://localhost:3000/api/auth/callback` |

   Le champ **Redirect URI** doit contenir **exactement** cette valeur : c'est l'adresse de l'API (`URL_API`) suivie de `/api/auth/callback`. Sinon, GitHub refuse la connexion.
3. Sur la page de l'application créée, copie le **Client ID**, puis clique **Generate a new client secret** et copie-le tout de suite : GitHub ne l'affiche qu'une fois.

### 3. Configurer les variables d'environnement

L'API lit ses réglages dans `server/.env`. Ce fichier est ignoré par git : **les secrets ne vont jamais dans le dépôt**.

```bash
cp server/.env.example server/.env
```

Puis complète `server/.env` :

| Variable | Rôle | Valeur en développement |
| --- | --- | --- |
| `GITHUB_CLIENT_ID` | Identifiant public de l'application OAuth | le Client ID copié à l'étape 2 |
| `GITHUB_CLIENT_SECRET` | Secret de l'application OAuth | le secret copié à l'étape 2 |
| `SESSION_SECRET` | Clé qui signe le cookie de session (HMAC) | une longue chaîne au hasard (voir ci-dessous) |
| `URL_API` | Adresse de l'API **vue par le navigateur** | `http://localhost:3000` |
| `URL_CLIENT` | Adresse du site **vue par le navigateur** | `http://localhost:5173` |
| `DATABASE_PATH` | Fichier SQLite (créé automatiquement) | `./data/chess-app.db` |

Pour générer `SESSION_SECRET` :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Au démarrage, l'API vérifie que `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`, `URL_API` et `URL_CLIENT` sont définies. S'il en manque une, elle s'arrête et affiche leur liste.

Le client n'a pas besoin de fichier `.env` en développement : par défaut, il joint l'API sur `http://localhost:3000`.

### 4. Installer et lancer

```bash
npm install     # une seule fois, à la racine : installe l'API et le client
npm run dev     # lance l'API et le client en même temps
```

| Service | Adresse |
| --- | --- |
| Site (client) | <http://localhost:5173> |
| API | <http://localhost:3000> (santé : <http://localhost:3000/api/health>) |

Ouvre <http://localhost:5173> et clique **Se connecter avec GitHub**.

La base SQLite est créée au premier démarrage dans `server/data/` (ignoré par git). Pour repartir de zéro, arrête l'application et supprime ce dossier.

Pour lancer un seul des deux services : `npm run dev -w server` ou `npm run dev -w client`.

### Démarrer en développement avec Docker (optionnel)

Le fichier `compose.yml` à la racine construit les images à partir du code source. Les secrets sont lus dans un fichier `.env` **à la racine** (ignoré par git), avec les mêmes valeurs que `server/.env` :

```dotenv
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
SESSION_SECRET=...
```

```bash
docker compose up --build
```

Le site et l'API sont alors aux mêmes adresses qu'avec `npm run dev`. La base est gardée dans le volume Docker `donnees_sqlite`.

### Problèmes fréquents

| Symptôme | Cause probable |
| --- | --- |
| L'API s'arrête avec « Variables d'environnement manquantes » | `server/.env` absent, vide ou pas enregistré |
| Erreur 500 « fetch failed » sur le site | L'API ne tourne pas : regarde les lignes `[server]` dans le terminal |
| Page 404 chez GitHub en cliquant « Se connecter » | `GITHUB_CLIENT_ID` invalide (resté à la valeur d'exemple, par exemple) |
| GitHub affiche une erreur `redirect_uri` | Le champ Redirect URI de l'application OAuth ne correspond pas à `URL_API` + `/api/auth/callback` |
| Une modification de `server/.env` n'est pas prise en compte | Le fichier n'est lu qu'au démarrage : relance `npm run dev` |

---

## Lancer les tests

```bash
npm test                              # tests d'intégration de l'API, puis tests du client
npm run lint                          # ESLint sur l'API et le client
npm run typecheck --workspace=client  # vérification TypeScript du client
```

Ces commandes ne demandent ni `server/.env` ni application OAuth :

- chaque fichier de test utilise **sa propre base SQLite temporaire** (`server/tests/helpers/base-temporaire.js`), et ta base de développement n'est jamais touchée ;
- **GitHub est simulé** : `server/tests/auth.test.js` remplace `fetch` par un faux GitHub ;
- les tests envoient de vraies requêtes HTTP à l'application Express avec `supertest`, sans ouvrir de port ;
- les tests du temps réel (`server/tests/temps-reel.test.js` et `server/tests/clavardage.test.js`) démarrent un vrai serveur HTTP + Socket.IO sur un port libre et s'y connectent avec `socket.io-client`, avec un vrai cookie signé (`server/tests/helpers/temps-reel.js`).

Pour lancer un seul fichier : `node --test tests/parties-coups.test.js` depuis le dossier `server`.

Côté client, `npm test -w client` teste le choix du son (`client/tests/choisir-son.test.mjs`). Node 24 lit directement le fichier TypeScript (il retire les types au chargement) : pas de compilation ni d'outil de test en plus.

**Intégration continue** (`.github/workflows/ci.yml`) : les tests tournent à chaque push sur `main` et sur chaque pull request. Sur `main`, si les tests passent, les images de l'API et du client sont publiées sur ghcr.io.

---

## Déployer avec Docker

La machine de déploiement n'a besoin **que de Docker** : ni Node, ni code source. Elle télécharge les images publiées par la CI sur ghcr.io.

### 1. Les images

À chaque push sur `main` dont les tests passent, la CI publie deux images :

- `ghcr.io/fallwatch-corp/chess-appweb-server`
- `ghcr.io/fallwatch-corp/chess-appweb-client`

Chacune reçoit deux tags :

- `latest`, qui suit le dernier push sur `main` ;
- `sha-xxxxxxx`, les 7 premiers caractères du commit, qui ne change jamais.

Pour un déploiement, utilise un tag **`sha-…`** : tu sais exactement quelle version tourne, et tu peux revenir en arrière. Les tags disponibles sont listés dans l'onglet **Packages** du dépôt GitHub.

Si les paquets sont privés, connecte d'abord Docker à ghcr.io avec un jeton GitHub ayant la permission `read:packages` :

```bash
docker login ghcr.io -u <ton-compte-github>
```

### 2. Préparer la machine

Copie uniquement le dossier `deploy/` sur la machine :

```text
deploy/
├── compose.yml      # les deux services, à partir des images ghcr.io
├── Caddyfile        # la configuration de Caddy, utilisée seulement avec le profil public
└── .env.example     # les variables attendues
```

Crée `deploy/.env` à partir de l'exemple :

```bash
cd deploy
cp .env.example .env
```

| Variable | Rôle | Exemple |
| --- | --- | --- |
| `COMPTE` | Propriétaire des images sur ghcr.io, **en minuscules** | `fallwatch-corp` |
| `TAG` | Version à déployer | `sha-c1370bd` |
| `GITHUB_CLIENT_ID` | Client ID de l'application OAuth **de production** | |
| `GITHUB_CLIENT_SECRET` | Son secret | |
| `SESSION_SECRET` | Une nouvelle longue chaîne au hasard (pas celle du développement) | |
| `URL_API` | Adresse de l'API vue par le navigateur (connexion GitHub et Socket.IO) | `http://localhost:3000` |
| `URL_CLIENT` | Adresse du site vue par le navigateur | `http://localhost:5173` |

Crée une **application OAuth distincte** pour le déploiement (voir [l'étape 2 du développement](#2-créer-lapplication-github-oauth)), avec :

- Homepage URL : la valeur de `URL_CLIENT` ;
- Redirect URI : la valeur de `URL_API` suivie de `/api/auth/callback`.

### 3. Démarrer

Depuis le dossier `deploy/` :

```bash
docker compose up -d          # télécharge les images et démarre en arrière-plan
docker compose ps             # état des deux services
docker compose logs -f server # journaux de l'API
```

| Service | Port | Détail |
| --- | --- | --- |
| `client` | 5173 | le site |
| `server` | 3000 | l'API ; le client la joint en interne par `http://server:3000` |

### 4. Mettre à jour, arrêter

```bash
# nouvelle version : changer TAG dans .env, puis
docker compose pull
docker compose up -d

docker compose down           # arrête ; les parties sont conservées
docker compose down -v        # arrête ET supprime la base (volume donnees_sqlite)
```

La base SQLite est dans le volume nommé `donnees_sqlite`, monté sur `/data` dans le conteneur de l'API. Elle survit à `docker compose down` et aux mises à jour. Seul `down -v` l'efface.


### 5. Déploiement public avec HTTPS

Pour ouvrir l'application sur Internet, on démarre en plus **Caddy**, un mandataire inverse : il reçoit le trafic sur les ports 80 et 443, obtient tout seul un certificat HTTPS (Let's Encrypt) et redirige les requêtes :

- `/api/*` et `/socket.io/*` (le WebSocket compris) vers l'API ;
- tout le reste vers le client.

Caddy fait partie du profil `public` de `deploy/compose.yml`. Sans cette option, `docker compose up` démarre comme avant (ports 3000 et 5173).

Caddy réécrit aussi l'en-tête `Origin` des requêtes qui vont au client, de `https://` suivi du domaine en `http://` suivi du domaine. C'est nécessaire parce que, derrière Caddy, le client voit du `http://` et refuserait sinon toutes les actions de formulaire (créer, rejoindre, jouer). Une origine étrangère n'est pas réécrite et reste refusée (voir `deploy/Caddyfile`).

Dans `deploy/.env`, remplace les valeurs locales par les valeurs publiques (elles sont aussi en commentaire dans `deploy/.env.example`) :

| Variable | Valeur publique |
| --- | --- |
| `DOMAIN` | le nom DNS de la machine, par exemple `fallwatch-chess.eastus2.cloudapp.azure.com` |
| `NODE_ENV` | `production` : les cookies ne voyagent qu'en HTTPS (attribut `Secure`) |
| `URL_API` | `https://` suivi de la valeur de `DOMAIN` |
| `URL_CLIENT` | `https://` suivi de la valeur de `DOMAIN` |

L'application OAuth GitHub **de production** suit la même règle qu'à l'étape 2 : avec ces valeurs, le champ Redirect URI doit contenir `URL_API` suivi de `/api/auth/callback`.

Les ports 80 et 443 doivent être ouverts sur la machine. Ensuite, depuis `deploy/` :

```bash
docker compose --profile public up -d     # démarre l'API, le client et Caddy
docker compose --profile public down      # arrête tout, Caddy compris
```

Attention : avec le profil `public`, `deploy/compose.yml` publie quand même les ports 3000 (API) et 5173 (client). Ils répondent en HTTP direct, sans passer par Caddy ni par HTTPS. Dans le pare-feu de la machine, garde donc ouverts seulement les ports 22 (SSH), 80 et 443. Les lier à `127.0.0.1` dans `compose.yml` serait une autre solution, qui n'est pas faite ici.

Caddy garde ses certificats dans le volume `caddy_data` : ils survivent à `down`, mais pas à `down -v`. Évite de supprimer ce volume à répétition, car Let's Encrypt limite le nombre de certificats délivrés pour un même nom.


---

## Règles des échecs : chess.js

### Pourquoi chess.js

Les règles des échecs comportent beaucoup de cas particuliers : roque (avec ses conditions), prise en passant, promotion, clouage, interdiction de laisser son roi en échec, mat, pat. Les recoder soi-même serait long et risqué. [chess.js](https://github.com/jhlywa/chess.js) est la bibliothèque JavaScript de référence pour ces règles :

- elle connaît toutes les règles et détecte le mat et le pat ;
- elle lit et produit la **FEN**, le format qu'on stocke en base pour décrire une position ;
- elle donne chaque coup en notation **SAN** (`e4`, `Nf3`, `gxh8=Q`), lisible par un humain, que l'on garde dans la liste des coups ;
- elle n'a aucune dépendance et fonctionne aussi bien dans Node (validation) que dans le navigateur ;
- elle est maintenue, testée et largement utilisée.

L'affichage de l'échiquier est confié à une autre bibliothèque, `react-chessboard`, qui ne connaît pas les règles : chacune a son rôle.

### Comment on l'intègre

**Le serveur est l'arbitre.** Le client ne décide jamais si un coup est légal.

1. Le joueur dépose une pièce : le client envoie `POST /api/parties/:id/coups` avec `{ de: "e2", vers: "e4", numero: 0 }` (et `promotion: "q"` pour un pion qui arrive au bout). `numero` est le nombre de coups que le joueur voyait sur sa page quand il a joué.
2. Le serveur (`server/services/coups.js`) relit la partie en base et recrée la position avec `new Chess(partie.fen)`. On repart toujours de la FEN en base, jamais de ce qu'envoie le client.
3. Il vérifie, dans cet ordre : la partie existe (`404`), le joueur y participe (`403`), la partie est en cours (`409` « La partie est terminée. »), le coup est bien formé (`400`), `numero` est un entier positif (`400`) égal au nombre de coups en base (`409` « La position a changé, rechargez la partie. »), c'est son tour avec `chess.turn()` (`409` « Ce n'est pas votre tour. »).
4. Il joue le coup avec `chess.move({ from, to, promotion })`. Si le coup est illégal, chess.js lance une exception et l'API répond `422` « Coup illégal. ».
5. La nouvelle FEN (`chess.fen()`) et le coup en SAN sont enregistrés **dans une même transaction** (`server/repository/parties.js`, `enregistrerCoup`) : la ligne de `parties` est mise à jour et une ligne est ajoutée dans `coups`. Si l'un échoue, rien n'est enregistré.
6. La mise à jour porte la condition `WHERE fen = <ancienne FEN>` : si deux coups arrivent en même temps sur la même position, un seul est accepté.

### Deux actions en même temps

Deux actions simultanées ne peuvent pas casser une partie (`server/tests/actions-simultanees.test.js`) :

- **Coup sur une position périmée.** Avec deux onglets ouverts (permis, voir la présence), un joueur pourrait jouer dans un onglet qui n'a pas encore reçu le dernier coup. Le client envoie `numero` : si la partie a avancé depuis, le coup est refusé (`409`) au lieu d'être joué sur une position que le joueur n'a pas vue. `numero` est facultatif pour l'API, mais notre client l'envoie toujours.
- **Deux coups en même temps.** Le `UPDATE ... WHERE fen = <ancienne FEN>` et l'ajout du coup sont dans la même transaction : le second coup ne trouve plus l'ancienne FEN, rien n'est enregistré, l'API répond `409`. La FEN contient le numéro du coup et le camp au trait, donc deux moments différents de la partie n'ont jamais la même FEN.
- **Un abandon et un mat en même temps.** Les deux passent par `enregistrerFinDePartie`, dont le `UPDATE` porte `WHERE statut = 'en_cours'`. Le résultat, la cause et les deux Elo sont écrits dans la même transaction : le second trouve la partie terminée, ne modifie rien et l'API répond `409`. Il y a donc un seul résultat et une seule mise à jour des Elo.
- Node exécute une requête à la fois, et `node:sqlite` est synchrone : entre la lecture de la partie et son `UPDATE`, aucune autre requête ne peut passer. Les conditions dans le `UPDATE` restent la vraie garantie, et les tests la vérifient en préparant deux actions sur la même partie lue, avant que l'une des deux soit enregistrée.

Comme la position et la liste des coups sont en base, une partie survit à un redémarrage du serveur.

**Côté client**, chess.js sert uniquement au confort d'affichage. Pendant l'envoi, on montre déjà la position après le coup (affichage optimiste). Dès que le serveur a répondu, la page affiche la FEN qu'il renvoie : si le coup est refusé, la pièce revient à sa place et le message d'erreur de l'API s'affiche.

---

## Cadences

À la création, le joueur choisit une cadence parmi des boutons regroupés par catégorie. Une cadence s'écrit `base+incrément` : `3+2` veut dire 3 minutes pour toute la partie, plus 2 secondes ajoutées après chaque coup.

| Catégorie | Cadences |
| --- | --- |
| Bullet | `1+0`, `2+1` |
| Blitz | `3+0`, `3+2`, `5+0`, `5+2`, `5+5` |
| Rapide | `10+0`, `15+0`, `15+10` |
| Quotidien | `quotidien` : 1 jour pour chaque coup (voir [Les parties quotidiennes](#les-parties-quotidiennes)) |

En direct (bullet, blitz, rapide), chaque joueur a une pendule : voir [La pendule](#la-pendule).

### Une seule liste, côté serveur

La liste n'existe qu'à un seul endroit : `server/services/cadences.js`. Chaque cadence y a un `id` (`"3+2"`), une `categorie` (`bullet`, `blitz`, `rapide` ou `quotidien`), une `base` et un `increment`, **tous deux en secondes** (`3+2` → `base: 180, increment: 2`). Le client ne la recopie pas : il la demande au serveur (`GET /api/cadences`) pour afficher les boutons.

Le client n'envoie qu'un **identifiant** de cette liste, jamais un temps : il ne peut pas inventer une cadence de 2 heures ou de 0 seconde.

### L'API

| Requête | Réponse |
| --- | --- |
| `GET /api/cadences` | La liste complète. Publique (pas besoin d'être connecté). |
| `POST /api/parties` avec `{ "cadence": "3+2" }` | `201` et la partie créée. Sans `cadence`, la partie est en `10+0`. Un id qui n'est pas dans la liste répond `400` « Cadence inconnue. », et rien n'est enregistré. |
| `GET /api/parties/code/:code` | L'aperçu avant de rejoindre : `{ "createur": { "nom": "alice", "elo": 1032, "provisoire": false }, "cadence": { … } }`, rien d'autre (l'Elo est celui de la catégorie de la partie). Le code est accepté en minuscules et avec des espaces, comme pour `/rejoindre`. `404` si le code est inconnu, `409` si la partie a déjà commencé. Connexion obligatoire. |

`GET /api/parties/:id`, la diffusion `partie:etat` et l'historique (`GET /api/parties`) contiennent aussi la cadence, toujours sous sa forme complète : `{ "id": "3+2", "categorie": "blitz", "base": 180, "increment": 2 }`.

### Rejoindre en deux temps

Sur l'accueil, « Rejoindre » ne rejoint plus tout de suite. La page appelle d'abord l'aperçu et affiche « Partie de alice (Blitz 1032) · Blitz 3 min + 2 s », avec un bouton « Rejoindre la partie » qui envoie le vrai `POST /api/parties/rejoindre`. On sait ainsi à quel rythme on va jouer avant de s'engager.

### En base

La table `parties` garde seulement l'id, dans la colonne `cadence` (`TEXT NOT NULL DEFAULT '10+0'`). Le serveur retrouve la catégorie et les temps dans la liste à chaque lecture. Une base créée avant les cadences reçoit la colonne au démarrage (`ALTER TABLE` dans `server/repository/db.js`), et ses parties passent en `quotidien` : elles n'avaient pas de pendule, donc pas de limite de temps (#71).

### Les parties quotidiennes

En quotidien (`{ "id": "quotidien", "categorie": "quotidien", "base": 86400, "increment": 0 }`), chaque joueur a **24 heures pour jouer chaque coup** : on joue à son rythme, sans rester devant l'écran. Ici, `base` est le temps par coup, pas le temps de la partie.

- **L'échéance est en base.** La colonne `parties.echeance` (texte ISO) garde la date limite du prochain coup. Elle est posée quand l'adversaire rejoint, puis remise à 24 h à chaque coup, dans la même écriture que le coup (`server/services/pendule.js`, comme la pendule des parties en direct). Comme elle est en base, elle survit à un redémarrage.
- **Le serveur vérifie au démarrage, puis chaque seconde** (`terminerLesRetards` dans `server/server.js`, qui appelle `verifierEcheances` de `server/services/echeances.js`). Une partie dont l'échéance est passée se termine **au temps** (cause `temps`) : le camp au trait perd, et les Elo changent comme pour une autre fin. Les joueurs connectés reçoivent la fin par `partie:etat`.
- **Nulle si l'adversaire ne peut pas mater** : s'il n'a plus que le roi, ou le roi et un seul fou ou cavalier, la partie est nulle (cause `temps` aussi). C'est une **version simplifiée** de la règle de la FIDE (article 6.9) : la FIDE déclare nulle seulement si **aucune suite de coups légaux** ne permet de mater, alors que `peutMater` ne regarde que les pièces de l'adversaire. Par exemple, avec roi et cavalier contre roi et pion, un mat reste possible (le pion peut bloquer la fuite de son propre roi) : la FIDE donne la victoire, ici la partie est nulle.
- **Un coup en retard est refusé**, même avant la vérification suivante : `POST /api/parties/:id/coups` répond `409` « Le temps est écoulé. ».
- **Pas de délai de retour de 60 secondes** : fermer la page est normal en quotidien. La présence en ligne / hors ligne reste affichée, sans compte à rebours.
- **Plusieurs parties en même temps** : rien n'empêche un joueur d'avoir plusieurs parties quotidiennes en cours, en plus d'une partie en direct.
- **Côté client**, `GET /api/parties/:id` et `partie:etat` contiennent `echeance`. La page affiche « 18 h 42 min pour jouer », arrondi à la minute supérieure et mis à jour toutes les 30 secondes. Ce texte est calculé **seulement dans le navigateur** (après le premier rendu) : le serveur et le navigateur n'ont pas la même heure, et React refuserait deux rendus différents à l'hydratation. Une fois l'échéance passée, la page affiche « Temps écoulé » jusqu'à ce que le serveur termine la partie.

### La pendule

En direct (bullet, blitz, rapide), chaque joueur a une pendule. Au départ, chacun a la `base` de la cadence ; seule la pendule du joueur au trait tourne. Après chaque coup, le joueur garde le temps qui lui restait, **plus l'incrément**, et la pendule de l'adversaire démarre. Si la pendule du joueur au trait tombe à 0, il perd **au temps**, avec les mêmes règles qu'en quotidien (nulle si l'adversaire ne peut pas mater).

C'est le **serveur qui fait foi**. Le client ne fait qu'afficher.

- **En base, deux temps et une échéance.** `temps_blanc` et `temps_noir` (en millisecondes) gardent le temps de chaque joueur au début de son tour. `echeance` est l'instant où le joueur au trait tombera à 0 : on n'écrit rien pendant qu'une pendule tourne, et le temps restant se calcule (`echeance − maintenant`). Tout est mis à jour dans la même écriture que le coup, et survit donc à un redémarrage. En quotidien, `temps_blanc` et `temps_noir` valent `null`.
- **Les calculs** sont dans `server/services/pendule.js` : `penduleAuDepart` (quand l'adversaire rejoint), `penduleApresCoup` (après un coup accepté) et `penduleRestante` (ce qu'on envoie au client). Toutes prennent l'heure en paramètre, pour être testées à heure fixe.
- **La pendule tombe** : la vérification chaque seconde (`verifierEcheances`) termine la partie, et un coup arrivé après l'échéance est refusé (`409` « Le temps est écoulé. »), même si la vérification n'est pas encore passée. Un coup qui termine la partie (mat, nulle) enregistre aussi la pendule.
- **Avec le délai de retour de 60 secondes** : les deux s'appliquent. Si la pendule tombe pendant le délai, la partie est perdue au temps, et le délai qui expire ensuite ne change plus rien.
- **Côté client**, `GET /api/parties/:id` et `partie:etat` contiennent `pendule: { blanc, noir }` : le temps restant de chacun **en millisecondes, mesuré au moment de l'envoi** (`null` en salle d'attente et en quotidien ; figé une fois la partie terminée, à 0 pour celui qui a perdu au temps). On envoie une durée plutôt qu'une heure : le navigateur note quand il l'a reçue et enlève le temps écoulé depuis, avec sa propre horloge. Une horloge en avance ou en retard ne fausse donc rien. Le premier rendu affiche la valeur reçue telle quelle, identique côté serveur et navigateur : pas d'erreur d'hydratation.
- **L'affichage** : `m:ss`, les dixièmes sous 10 secondes, en rouge sous 20 secondes, mis en évidence pour le joueur au trait. Les joueurs comme les spectateurs la voient.

## Classements Elo par catégorie

Chaque joueur a **quatre classements** : Bullet, Blitz, Rapide et Quotidien. Ils commencent tous à 1000 et restent entre 100 et 3000. Une partie ne change que le classement de **sa** catégorie : gagner en bullet ne fait pas monter l'Elo en quotidien. La formule (`server/services/elo.js`) ne change pas ; seul le classement lu et écrit dépend de la catégorie.

### En base

```sql
CREATE TABLE classements (
  joueur          INTEGER NOT NULL REFERENCES joueurs(id),
  categorie       TEXT NOT NULL CHECK (categorie IN ('bullet', 'blitz', 'rapide', 'quotidien')),
  elo             INTEGER NOT NULL DEFAULT 1000 CHECK (elo BETWEEN 100 AND 3000),
  parties_jouees  INTEGER NOT NULL DEFAULT 0 CHECK (parties_jouees >= 0),
  PRIMARY KEY (joueur, categorie)
);
```

Une ligne par joueur et par catégorie, plutôt qu'une colonne par catégorie : ajouter une catégorie ne demande pas de modifier la table.

- **Création** : les quatre lignes sont créées avec le joueur, à sa première connexion, dans la même transaction (`trouverOuCreerJoueur` dans `server/repository/joueurs.js`).
- **Fin de partie** (mat, pat, nulle, abandon, temps, délai de retour dépassé) : `terminerPartie` (`server/services/fin-partie.js`) lit l'Elo des deux joueurs **dans la catégorie de la partie**, et `enregistrerFinDePartie` écrit les nouveaux Elo et ajoute 1 à `parties_jouees` **dans la même transaction** que le résultat. Les colonnes `elo_blanc_avant`, `elo_blanc_apres`, etc. de `parties` gardent donc des Elo de cette catégorie.
- **Migration** au démarrage (`server/repository/db.js`) : les joueurs inscrits avant les classements reçoivent leurs quatre lignes. Leur ancien Elo (`joueurs.elo`) devient leur Elo **Quotidien**, car leurs anciennes parties, sans pendule, sont classées Quotidien ; les autres catégories partent de 1000. `parties_jouees` compte les parties déjà terminées de chaque catégorie. Seules les lignes absentes sont créées : un redémarrage ne touche pas un classement existant. La colonne `joueurs.elo` reste dans la table mais n'est plus mise à jour.

### Classement provisoire

Tant qu'un joueur a joué **moins de 10 parties** dans une catégorie, son classement est provisoire : il s'affiche avec un point d'interrogation (« 1000? »). Le seuil est dans `server/services/classements.js` (`PARTIES_AVANT_STABLE`).

### L'API

| Requête | Ce qui change |
| --- | --- |
| `GET /api/moi` | `{ "nom": "alice", "classements": { "bullet": { "elo": 1000, "partiesJouees": 0, "provisoire": true }, "blitz": { … }, "rapide": { … }, "quotidien": { … } } }`, dans cet ordre. |
| `GET /api/parties/:id` et `partie:etat` | `blanc`, `noir` et `createur` (connu dès la salle d'attente) valent `{ "nom", "elo", "provisoire" }`, avec l'Elo **de la catégorie de la partie**. |
| `GET /api/parties/code/:code` | L'aperçu donne l'Elo du créateur dans la catégorie de la partie. |
| `GET /api/parties?categorie=blitz` | L'historique, seulement pour cette catégorie. Sans paramètre, toutes les parties. Une autre valeur répond `400`. |

### Côté client

- **L'en-tête** affiche les quatre classements sous le nom du joueur.
- **La page Historique** sert de profil : une carte par catégorie (Elo, nombre de parties, provisoire ou non), des boutons pour filtrer par catégorie (`?categorie=blitz`, `aria-current` sur le filtre actif), et pour chaque partie la catégorie et le changement d'Elo (« Blitz 1000 → 1010 (+10) »).
- **La salle d'attente** affiche l'Elo du créateur dans la catégorie de la partie (« Votre Elo Blitz : 1032 », ou « Partie de alice (Blitz 1032) » pour un spectateur), comme l'aperçu avant de rejoindre.
- **La page de partie** affiche l'Elo de chaque joueur dans la catégorie de la partie, et l'écran de fin le changement dans cette catégorie (« Blitz 1032 → 1047 (+15) »).

---

## Les sons

La page de partie joue un son pour chaque nouvel événement, chez les joueurs comme chez les spectateurs. Le bouton « Couper le son » (salle d'attente et partie) coupe ou remet le son ; le choix est gardé dans le navigateur (`localStorage`, clé `sons-actifs`).

| Événement | Son | Qui l'entend |
| --- | --- | --- |
| Un coup | `deplacement`, `capture`, `roque`, `promotion`, `echec`, `mat` ou `pat` | tout le monde |
| L'adversaire rejoint | `debut` | le créateur, en salle d'attente |
| Fin sans mat ni pat (abandon, temps écoulé, délai de retour, répétition, matériel insuffisant, 50 coups) | `fin` | tout le monde |
| Coup refusé (glissé sur une case interdite, ou refusé par le serveur) | `illegal` | le joueur qui l'a tenté |
| Ma pendule passe sous une minute | `temps-faible` | moi seulement, une fois par partie |

**Un seul son par coup**, le plus important l'emporte : mat ou pat, puis toute autre fin de partie, puis échec, promotion, roque, prise, et enfin le simple déplacement. Une prise qui donne échec joue donc le son d'échec. Le choix est fait par deux fonctions pures de `client/app/sons/choisir-son.ts`, testées sans navigateur : `sonDuCoup` (le coup en notation SAN, comme l'API l'envoie : `Bxf7+`, `O-O`, `e8=Q`…) et `sonDuChangement` (l'état d'avant, l'état d'après → le son, ou rien).

**Jamais au chargement.** Le hook `useSonsPartie` compare chaque nouvel état de la partie au précédent. Au premier rendu, les deux sont identiques : rien ne joue, ni au chargement ni au rechargement. Après une reconnexion qui rattrape plusieurs coups, seul le dernier est joué. L'alerte de temps faible ne sonne pas non plus si la pendule est déjà sous la minute à l'arrivée sur la page, ni en 1+0, qui commence à une minute pile.

**Si le navigateur bloque la lecture** (aucune interaction avec la page encore), `play()` rejette sa promesse : `jouerSon` (`client/app/sons/jouer-son.ts`) l'attrape et la partie continue sans son.

**Les fichiers** (`client/public/sons/`) sont tous sous licence [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.fr) (domaine public : utilisation libre, mention facultative), et viennent de deux sources :

- **huit enregistrements** (`.ogg`) tirés de deux packs de [Kenney](https://www.kenney.nl), seulement renommés. Les licences d'origine sont copiées à côté des fichiers (`LICENCE-kenney-*.txt`) ;
- **trois sons de synthèse** (`.wav`), créés pour ce projet par `client/scripts/generer-sons.mjs` (notes et bruit filtré, générateur à graine fixe : le script redonne toujours les mêmes fichiers). Pour les modifier : changer le script, puis `node scripts/generer-sons.mjs` depuis `client/`.

| Son | Fichier d'origine | Source |
| --- | --- | --- |
| `deplacement` | `chip-lay-1.ogg` | [Casino Audio](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips) |
| `capture` | `chips-collide-1.ogg` | Casino Audio |
| `roque` | `dice-throw-3.ogg` | Casino Audio |
| `promotion` | `confirmation_001.ogg` | [Interface Sounds](https://opengameart.org/content/interface-sounds) |
| `echec` | `glass_001.ogg` | Interface Sounds |
| `mat` | `confirmation_003.ogg` | Interface Sounds |
| `pat` | `pat.wav` | synthèse |
| `debut` | `confirmation_002.ogg` | Interface Sounds |
| `fin` | `fin.wav` | synthèse |
| `illegal` | `error_003.ogg` | Interface Sounds |
| `temps-faible` | `temps-faible.wav` | synthèse |

`jouerSon` choisit l'extension selon le son. Le format Ogg Vorbis est lu par Chrome, Edge, Firefox et Safari (depuis Safari 17, macOS 14 et iOS 17).

---

## Temps réel : Socket.IO

Quand un joueur joue, son adversaire et les spectateurs voient le coup **aussitôt**, sans recharger la page : c'est le serveur qui prévient le navigateur, par une connexion Socket.IO.

N'importe qui peut suivre une partie avec son lien, même sans compte : `GET /api/parties/:id` est public. Celui qui n'y joue pas la reçoit en spectateur (`couleur: null`), sans le code d'invitation, réservé au créateur. Il ne peut ni jouer ni abandonner : ces actions passent par HTTP et répondent `401` ou `403`.

### Le parcours d'un coup

1. Alice dépose une pièce : le client envoie `POST /api/parties/:id/coups` (HTTP, comme au projet 1).
2. Le serveur valide le coup avec chess.js et l'enregistre en base (voir [Comment on l'intègre](#comment-on-lintègre)), puis répond à Alice avec l'état à jour.
3. La route appelle ensuite `diffuserPartie(id)` (`server/temps-reel/diffusion.js`), sans faire attendre la réponse.
4. `diffuserPartie` récupère les sockets du salon `partie:<id>` et envoie à chacun un événement `partie:etat`, avec l'état **calculé pour lui** (sa `couleur` : `blanc`, `noir` ou `null` pour un spectateur).
5. Chez Bob, le hook `usePartieEnDirect` (`client/app/hooks/usePartieEnDirect.ts`) reçoit `partie:etat` et remplace l'état affiché.

Le même parcours vaut pour l'abandon et pour l'arrivée de l'adversaire dans la salle d'attente (`POST /api/parties/rejoindre`).

### Les événements

| Événement | Sens | Contenu | Rôle |
| --- | --- | --- | --- |
| `partie:rejoindre` | client → serveur | l'id de la partie, et un accusé de réception | Entrer dans le salon `partie:<id>`. Réponse `{ ok: true }` ou `{ erreur }` |
| `partie:etat` | serveur → client | l'état complet de la partie (le même objet que `GET /api/parties/:id`) | Envoyé à l'arrivée dans le salon, puis à chaque changement |
| `partie:presence` | serveur → client | `{ blanc, noir, retour, spectateurs }` : chaque couleur `en_ligne` ou `hors_ligne`, dans `retour` les millisecondes qu'il reste à un joueur déconnecté pour revenir (`null` sans délai), et `spectateurs` le nombre de spectateurs | Envoyé à tout le salon quand quelqu'un y entre ou se déconnecte |
| `partie:coup`, `partie:abandon` | client → serveur | `{ partieId }`, et un accusé de réception | Toujours refusés, la partie n'est jamais modifiée. Réponse selon `socket.data` : « Vous devez être connecté. », « Vous ne participez pas à cette partie. » ou, pour un joueur, « Les coups et l'abandon se font par HTTP. » |

L'état est fabriqué à un seul endroit, `server/services/etat-partie.js`, utilisé à la fois par la route HTTP et par Socket.IO : les deux chemins envoient toujours le même format.

Les événements du clavardage sont décrits plus bas, dans [Le clavardage](#le-clavardage).

### Les salons

- `partie:<id>` : tous ceux qui regardent une partie (les deux joueurs et les spectateurs).
- `joueur:<id>` : toutes les connexions d'un joueur connecté (plusieurs onglets ou appareils). Prévu pour la présence et les notifications.

Un socket perd ses salons à chaque déconnexion. Le client redemande donc `partie:rejoindre` à **chaque** événement `connect`, première connexion comme reconnexion, et le serveur lui renvoie l'état complet, coups manqués compris.

### La présence (en ligne / hors ligne)

- La présence se déduit des connexions ouvertes dans le salon `partie:<id>` (`server/temps-reel/presence.js`) : un joueur est `en_ligne` si au moins un socket du salon porte son identité (`socket.data.joueur`). Un spectateur ou un anonyme ne compte pour aucune couleur.
- Elle est recalculée et envoyée à tout le salon quand un socket entre dans la partie (`partie:rejoindre`) et quand un socket se déconnecte. À la déconnexion, le socket a déjà quitté ses salons : on note donc ses parties dans l'événement `disconnecting`, puis on recalcule dans `disconnect`.
- **Deuxième onglet : permis.** Un joueur peut ouvrir la même partie dans plusieurs onglets ou appareils. Fermer un onglet ne le met pas hors ligne tant qu'un autre reste ouvert, puisqu'on compte les joueurs et non les sockets. Les actions passent par HTTP et le serveur refuse un coup hors tour : deux onglets ne peuvent pas jouer deux fois.
- **Nombre de spectateurs.** Il arrive avec la présence, donc se met à jour à chaque arrivée ou départ, et s'affiche à tous (joueurs et spectateurs). Le créateur et les deux joueurs ne comptent pas. **Deux onglets :** un spectateur connecté compte **une seule fois**, quel que soit son nombre d'onglets (on le reconnaît à son compte). Un anonyme compte **une fois par onglet** : rien ne permet de savoir que deux connexions anonymes viennent de la même personne.
- Côté client, l'indicateur s'affiche à côté de l'adversaire ; un spectateur le voit à côté des deux joueurs. Si notre propre connexion tombe, l'indicateur disparaît jusqu'à la reconnexion, plutôt que d'afficher une information périmée.
- **Connexion perdue et retour.** Quand notre propre connexion tombe, la page affiche en haut « Connexion perdue, reconnexion… » (seulement après une première connexion réussie, donc pas pendant le chargement). Quand un joueur revient après plus d'une seconde hors ligne, son indicateur affiche « reconnecté » pendant 4 secondes, puis repasse à « en ligne » ; sous une seconde, on ne dit rien de spécial, parce qu'à son arrivée un adversaire est « hors ligne » pendant 100 à 200 ms avant d'ouvrir sa connexion. Le bandeau et l'indicateur sont des zones `role="status"` : un lecteur d'écran annonce leurs changements.

### Le délai de retour (60 secondes)

Un joueur qui se déconnecte en pleine partie a 60 secondes pour revenir. Sinon, il perd par abandon.

- **C'est le serveur qui décide** (`server/temps-reel/delai-retour.js`). À chaque calcul de la présence, un joueur `hors_ligne` dans une partie `en_cours` reçoit une minuterie `setTimeout` de 60 secondes, et un joueur revenu `en_ligne` voit la sienne annulée.
- **À l'expiration**, le serveur appelle le même service qu'un abandon ordinaire (`abandonner` dans `server/services/fin-partie.js`) : même vérification, même calcul des deux Elo, même mise à jour conditionnelle en base. Puis il diffuse la partie terminée au salon.
- **Les deux joueurs déconnectés** : chacun a sa minuterie. La première qui expire termine la partie ; la seconde est annulée, et un éventuel abandon tardif serait de toute façon refusé, car la partie n'est plus en cours.
- **Seulement en partie en cours** : pas de délai en salle d'attente ni après la fin.
- **Pas en quotidien** : une partie quotidienne n'a que son échéance de 24 h par coup (voir [Les parties quotidiennes](#les-parties-quotidiennes)).
- **Le créateur absent quand l'adversaire arrive** : s'il a fermé son onglet en salle d'attente, son délai de 60 secondes commence dès que l'adversaire rejoint, puisque la partie est alors en cours. C'est voulu : sans ce délai, la partie resterait bloquée indéfiniment.
- **Calculer la présence démarre et annule les minuteries.** `presencePartie` (`server/temps-reel/presence.js`) ne se contente pas de lire les connexions : elle appelle `synchroniserDelais`. Un délai déjà commencé n'est jamais relancé : un spectateur qui arrive, ou un nouveau calcul, ne remet pas les 60 secondes à zéro.
- **Le navigateur ne fait qu'afficher.** Le serveur envoie le temps restant en millisecondes (et pas une heure), ce qui évite les écarts entre l'horloge du serveur et celle du navigateur. Le client en déduit une échéance locale et affiche le compte à rebours à côté du joueur déconnecté. Il ne termine jamais la partie lui-même : la fin arrive par `partie:etat`.
- La variable `DELAI_RETOUR_MS` (optionnelle, 60000 par défaut) change la durée. Les tests la mettent à 300 ms.
- **Le délai survit à un redémarrage du serveur.** L'échéance (heure de fin, en millisecondes) est enregistrée dans la table `delais_retour` quand le délai commence, et effacée quand il est annulé ou qu'il expire. Au démarrage, `brancherTempsReel` appelle `reprendreDelais` : chaque délai d'une partie encore en cours reprend avec le temps qu'il lui restait, et un délai déjà dépassé pendant l'arrêt termine la partie par abandon tout de suite. Si les deux délais sont dépassés, celui qui finissait le plus tôt l'emporte. Un joueur qui revient après le redémarrage, dans le délai, continue la partie.
- Ce redémarrage est testé pour de vrai (`server/tests/delai-retour-redemarrage.test.js`) : le test lance `server.js` dans un processus séparé, le tue, puis le relance sur la même base.

### Reprendre une partie sur un autre appareil

La partie est liée au **compte** du joueur, pas au navigateur : en se connectant avec le même compte GitHub sur son téléphone, il retrouve sa couleur et peut jouer. Le serveur reconnaît le joueur grâce au cookie de session. La présence se calcule **par joueur** (toutes ses connexions), donc passer de l'ordinateur au téléphone dans les 60 secondes annule le délai de retour.

`GET /api/parties/en-cours` (connexion obligatoire) renvoie les parties du joueur qui ne sont pas terminées, la plus récente d'abord : `[{ "id": 12, "statut": "en_cours" }]`. Le statut vaut `en_attente` (l'adversaire n'est pas encore arrivé) ou `en_cours`. L'accueil s'en sert pour afficher « Reprendre ma partie en cours », un lien direct vers `/parties/:id`. La route est déclarée **avant** `/:id` dans `server/routes/parties.js` : sinon `/:id` la prendrait pour un numéro de partie.

### L'identité d'une connexion

- La connexion est authentifiée **une seule fois, à son ouverture**, par le cookie de session (`server/temps-reel/authentification.js`). C'est le seul moment où le cookie voyage : il est dans les en-têtes de la requête HTTP d'ouverture, pas dans les messages.
- Le serveur vérifie la signature avec la même fonction que pour HTTP (`readSession`), puis range le joueur dans `socket.data.joueur` (`{ id, nom }`, ou `null` pour un anonyme).
- **Le serveur ne lit jamais une identité dans le contenu d'un message.** Un message peut contenir n'importe quoi : `partieId` est validé, et l'identité vient toujours de `socket.data`.
- Une connexion sans session est acceptée comme anonyme : elle peut regarder une partie, jamais jouer.
- Le navigateur envoie le cookie parce que le client ouvre la connexion avec `withCredentials: true` et que le serveur l'autorise pour la seule origine `URL_CLIENT` (`cors: { origin: URL_CLIENT, credentials: true }`).

### Pourquoi les actions passent par HTTP

L'énoncé laisse le choix : jouer un coup et abandonner passent par HTTP ou par Socket.IO. **On garde HTTP pour les actions, et Socket.IO sert uniquement à diffuser.**

- **Un vrai code de réponse.** Un coup refusé renvoie `400`, `403`, `409` ou `422` avec un message, et le client sait que *son* action a échoué. Avec Socket.IO, il faudrait réinventer ces réponses avec des accusés de réception.
- **Rien à réécrire.** Les routes, la validation et les tests d'intégration du projet 1 restent valables tels quels.
- **Une seule porte d'entrée pour modifier une partie.** Les règles (tour, joueur de la partie, coup légal) sont vérifiées à un seul endroit, les services, appelés uniquement par les routes HTTP. Socket.IO ne peut modifier aucune partie : un spectateur ne peut donc pas jouer par ce chemin. (Le clavardage écrit par Socket.IO, mais seulement dans la table `messages` : voir [Le clavardage](#le-clavardage).)
- **L'identité reste celle de la requête.** Chaque requête HTTP porte le cookie du moment. Si le joueur se déconnecte dans un onglet, un autre onglet resté ouvert ne peut plus jouer, même si son socket est encore ouvert.
- **La diffusion n'est pas bloquante.** Le coup est enregistré avant d'être diffusé. Si la diffusion échouait, le coup resterait valide, et le client le verrait au prochain rechargement.

Le prix de ce choix : un joueur reçoit son propre coup deux fois (la réponse HTTP et la diffusion). C'est sans effet, puisque c'est le même état et que le client remplace simplement l'ancien.

### Le clavardage

Joueurs et spectateurs discutent sous l'échiquier, en salle d'attente, pendant et après la partie.

**Pourquoi l'envoi passe par Socket.IO, contrairement aux actions.** Un message ne modifie pas la partie : il n'y a ni règle du jeu à vérifier, ni loader à recharger. Un accusé de réception (`{ ok }` ou `{ erreur }`) suffit à dire à l'auteur si son message est refusé, et la connexion est déjà ouverte vers le bon salon.

#### Les événements du clavardage

| Événement | Sens | Contenu | Rôle |
| --- | --- | --- | --- |
| `clavardage:historique` | serveur → client | les 50 derniers messages de la partie | Envoyé à ce socket seulement, juste après `partie:etat`, à chaque `partie:rejoindre` (donc aussi à chaque reconnexion) |
| `clavardage:envoyer` | client → serveur | `{ partieId, texte }`, et un accusé de réception | Écrire dans le clavardage. Réponse `{ ok: true }` ou `{ erreur }` |
| `clavardage:message` | serveur → salon | `{ id, auteur, role, texte, envoyeLe }` | Un nouveau message, envoyé à tout le salon, auteur compris |

#### Le parcours d'un message

1. Bob tape un message : le client émet `clavardage:envoyer` avec `{ partieId, texte }` (`envoyerMessage` dans `usePartieEnDirect`).
2. `server/temps-reel/index.js` vérifie que ce socket a bien rejoint le salon `partie:<partieId>` : on n'écrit que dans une partie qu'on lit.
3. `envoyerMessage` (`server/services/clavardage.js`) applique les règles, puis enregistre le message en base (`server/repository/messages.js`).
4. Le message est diffusé avec `io.to('partie:<id>')`, donc **à tout le salon, auteur compris**. Le client n'ajoute jamais un message au moment de l'envoyer : il l'ajoute en le recevant, tel que le serveur l'a validé.

#### Les règles, vérifiées par le serveur

| Règle | Refus |
| --- | --- |
| L'auteur vient de `socket.data.joueur` (la session), jamais du message | — |
| Un anonyme lit, mais n'écrit pas ; le panneau l'invite à se connecter | `Connectez-vous pour écrire.` |
| Texte non vide une fois les espaces retirés, 300 caractères au maximum (aussi garanti par un `CHECK` en base) | `Le message est vide.` / `Le message dépasse 300 caractères.` |
| Un message par seconde **par joueur** (et pas par onglet) | `Doucement : un message par seconde au maximum.` |
| Après la fin de la partie, lecture seule | `La partie est terminée : le clavardage est en lecture seule.` |

**Le rôle affiché** (Blancs, Noirs, Spectateur) n'est pas enregistré : il est calculé à chaque lecture à partir de la partie. Le créateur qui écrit en salle d'attente n'a pas encore de couleur et apparaît comme « Joueur » ; ses messages afficheront sa couleur une fois la partie commencée.

**Pas de HTML injecté.** Le serveur enregistre le texte tel quel ; c'est l'affichage qui protège : React échappe `{m.texte}`, et le client n'utilise jamais `dangerouslySetInnerHTML`. Un `<script>` s'affiche donc comme du texte.

**L'historique** est relu en base à chaque `partie:rejoindre` : il est reçu en arrivant, après une coupure et après un redémarrage du serveur. Le client *remplace* sa liste par l'historique (pas de doublons à la reconnexion) et *ajoute* chaque `clavardage:message`.

### Rechercher un joueur

L'accueil propose « Rechercher un joueur » à côté de la partie privée (connexion obligatoire). Le serveur associe deux joueurs qui cherchent **la même cadence** et dont l'écart d'Elo (celui de la catégorie de la cadence) tient dans la plus petite des deux fenêtres : ±100 au départ, +50 toutes les 10 s d'attente, ±400 au maximum. Le plus ancien dans la file choisit en premier, et prend le plus proche en Elo. La partie est créée comme une partie privée, avec les couleurs tirées au hasard.

| Événement | Sens | Contenu | Rôle |
| --- | --- | --- | --- |
| `recherche:lancer` | client → serveur | l'id de la cadence, et un accusé de réception | Entrer dans la file. Réponse `{ ok: true }` ou `{ erreur }` (anonyme, cadence inconnue). L'Elo est relu en base, jamais envoyé par le client |
| `recherche:annuler` | client → serveur | un accusé de réception (facultatif) | Sortir de la file |
| `recherche:etat` | serveur → `joueur:<id>` | `{ attenteMs, fenetre }` | Chaque seconde pendant la recherche : temps écoulé et fenêtre d'Elo actuelle |
| `recherche:trouvee` | serveur → `joueur:<id>` | `{ partieId }` | Adversaire trouvé : le client va sur `/parties/:id` |
| `recherche:annulee` | serveur → `joueur:<id>` | rien, ou `{ erreur }` | La recherche a été annulée depuis un autre onglet, ou la partie n'a pas pu être créée (le message est affiché) |

- **Une entrée par joueur** (`server/services/recherche.js`) : la file est une `Map` indexée par l'id du joueur. Deux onglets = une seule recherche, et un joueur n'est jamais associé à lui-même.
- **Jamais deux parties pour un joueur** : `associer` choisit et retire de la file sans aucun `await`, donc rien ne peut se glisser entre les deux.
- **Une minuterie d'une seconde** (`server/temps-reel/recherche.js`) relance l'association (la fenêtre s'élargit avec l'attente) et envoie `recherche:etat`.
- **Quitter la recherche** (fermer l'onglet, aller sur une autre page) retire le joueur de la file s'il ne lui reste aucune page de recherche ouverte. Seuls comptent les sockets qui ont lancé une recherche (`socket.data.recherche`) : une page de partie ouverte dans un autre onglet est aussi dans `joueur:<id>`, mais ne le garde pas dans la file.

### Limites connues

- **Délai après un redémarrage.** Seuls les délais déjà commencés sont repris. Les joueurs encore en ligne au moment de l'arrêt n'ont pas de délai : il commence quand quelqu'un revient dans la partie et que la présence est recalculée.
- **La pendule tourne pendant un arrêt du serveur.** L'échéance en base est un instant fixe : si le serveur est arrêté, le temps du joueur au trait continue de s'écouler, et il peut avoir perdu au temps au redémarrage (la vérification du démarrage termine alors la partie). C'est cohérent avec une partie en direct, mais une panne du serveur coûte du temps au joueur au trait.
- **Abandon pendant son tour.** Une partie abandonnée garde la pendule du dernier coup : le temps de réflexion du joueur qui abandonne pendant son tour n'est pas décompté dans l'affichage final.
- **La file de recherche vit en mémoire.** Après un redémarrage du serveur, les recherches en cours sont perdues. À la reconnexion, le client arrête la recherche et affiche « La connexion a été coupée : la recherche est interrompue, relancez-la. »
- **Une seule instance du serveur.** Les salons vivent en mémoire, dans le processus Node. Avec deux instances derrière un répartiteur de charge, une diffusion n'atteindrait que les clients de la même instance. Il faudrait l'adaptateur Redis de Socket.IO (`@socket.io/redis-adapter`) et des sessions persistantes (*sticky sessions*).
- **Déconnexion dans un autre onglet.** `/logout` efface le cookie, mais un socket déjà ouvert dans un autre onglet garde son identité jusqu'à sa fermeture. Il ne peut plus jouer (les actions passent par HTTP), mais il reçoit encore les diffusions et peut encore écrire dans le clavardage. Correction possible : fermer les sockets du salon `joueur:<id>` au `/logout`.
- **Limite de débit du clavardage en mémoire.** Elle est perdue au redémarrage (sans gravité) et ne serait pas partagée entre plusieurs instances du serveur. La `Map` qui la garde (`derniersMessages`) n'est jamais vidée : une entrée par joueur ayant écrit depuis le démarrage, ce qui reste négligeable à notre échelle.
- **Historique limité.** Seuls les 50 derniers messages sont envoyés en arrivant ; les plus anciens restent en base mais ne sont pas affichés.
- **Deux sources pour l'affichage.** La réponse HTTP et la diffusion mettent toutes deux la page à jour ; si elles arrivaient dans le désordre, un état plus ancien pourrait s'afficher brièvement.
- **Cookie de session `Secure` non testé.** En production, le cookie `oauth_state` est couvert par un test (`server/tests/auth.test.js`), mais pas le cookie de session posé par `writeSession` dans `server/session.js` : le retirer ne ferait échouer aucun test. Il faudrait un test de `/api/auth/callback` qui simule la réponse de GitHub.
- **Annonces de présence : ce qui reste de #64.** Le serveur ne connaît que deux états, `en_ligne` et `hors_ligne`. Quatre choses ne sont pas faites et sont suivies dans l'issue #100, hors de la v2 : l'état « Absent » (un joueur qui a quitté l'onglet, avec `visibilitychange`), l'état « Connexion instable » (la latence), la cause de la déconnexion et un anti-rebond d'environ une seconde côté serveur. Sans cet anti-rebond, la présence est recalculée et envoyée à chaque déconnexion, même très courte : l'adversaire peut voir « hors ligne » pendant un instant.
