import { useEffect, useRef, useState } from "react";
import { Form, Link, redirect, useNavigate, useNavigation, useRouteLoaderData } from "react-router";
import { io, type Socket } from "socket.io-client";
import type { Route } from "./+types/home";
import type { loader as rootLoader } from "../root";
import { appelerApi } from "../api.server";
import { categoriesCadences, formaterCadence, libelleCadence, type Cadence } from "../cadence";
import { formaterElo } from "../classements";

type PartieEnCours = { id: number; statut: "en_attente" | "en_cours" };

export function meta({}: Route.MetaArgs) {
  return [{ title: "Chess-AppWeb" }];
}

// Les formulaires de la page arrivent ici, on les differencie avec "intent" :
// "creer" (bouton d'une cadence), "apercu" (voir la partie avant de la rejoindre), "rejoindre" (confirmer).
export async function action({ request }: Route.ActionArgs) {
  const formulaire = await request.formData();
  const rejoindre = formulaire.get("intent") === "rejoindre";

  if (formulaire.get("intent") === "apercu") {
    // Le serveur ne renvoie pas le code : on le garde ici pour le bouton de confirmation.
    const code = String(formulaire.get("code") ?? "").trim().toUpperCase();
    const reponse = await appelerApi(request, `/api/parties/code/${encodeURIComponent(code)}`);
    // 404 et 409 : l'API nous donne deja le message a afficher
    if ([404, 409].includes(reponse.status)) {
      const { erreur } = await reponse.json();
      return { erreur };
    }
    if (!reponse.ok) {
      throw new Response("Le serveur ne répond pas correctement.", { status: 502 });
    }
    // l'Elo du créateur est celui de la catégorie de la partie (#71)
    const apercu: { createur: { nom: string; elo: number; provisoire: boolean }; cadence: Cadence } =
      await reponse.json();
    return { apercu: { code, ...apercu } };
  }

  const reponse = rejoindre
    ? await appelerApi(request, "/api/parties/rejoindre", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: formulaire.get("code") }),
      })
    : await appelerApi(request, "/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cadence: formulaire.get("cadence") }),
      });

  if (reponse.status === 401) {
    return { erreur: "Vous devez être connecté pour jouer." };
  }
  // 400, 403, 404 et 409 : l'API nous donne deja le message a afficher
  if ([400, 403, 404, 409].includes(reponse.status)) {
    const { erreur } = await reponse.json();
    return { erreur };
  }
  if (!reponse.ok) {
    throw new Response("Le serveur ne répond pas correctement.", { status: 502 });
  }

  const partie: { id: number } = await reponse.json();
  return redirect(`/parties/${partie.id}`);
}

// La liste vient du serveur : elle n'est définie qu'à un seul endroit (server/services/cadences.js).
export async function loader({ request }: Route.LoaderArgs) {
  const reponse = await appelerApi(request, "/api/cadences");
  if (!reponse.ok) {
    throw new Response("Le serveur ne répond pas correctement.", { status: 502 });
  }
  const cadences: Cadence[] = await reponse.json();

  // Mes parties à reprendre. Sans session, l'API répond 401 : on n'affiche alors rien.
  const reponseParties = await appelerApi(request, "/api/parties/en-cours");
  const parties: PartieEnCours[] = reponseParties.ok ? await reponseParties.json() : [];

  return { cadences, parties };
}

export default function Home({ loaderData, actionData }: Route.ComponentProps) {
  const racine = useRouteLoaderData<typeof rootLoader>("root");
  const enCours = useNavigation().state !== "idle";
  const { cadences, parties } = loaderData;

  if (!racine?.joueur) {
    return (
      <main className="container mx-auto flex flex-col items-center gap-6 p-8">
        <h1 className="text-2xl font-semibold">Jouer</h1>
        <p className="text-gray-500">Connectez-vous pour jouer.</p>
      </main>
    );
  }

  return (
    <main className="container mx-auto flex flex-col items-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Jouer</h1>
      {parties.length > 0 && (
        <section className="flex flex-col items-center gap-2">
          <h2 className="text-lg font-semibold">Mes parties à reprendre</h2>
          <ul className="flex flex-col gap-1">
            {parties.map((partie) => (
              <li key={partie.id}>
                <Link to={`/parties/${partie.id}`} className="text-blue-600 underline dark:text-blue-400">
                  Reprendre ma partie en cours
                </Link>{" "}
                <span className="text-sm text-gray-500">
                  ({partie.statut === "en_attente" ? "en attente d'un adversaire" : "en cours"})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <RechercheJoueur urlApi={racine.urlApi} cadences={cadences} />

      <h2 className="text-lg font-semibold">Créer une partie privée</h2>
      <Form method="post" className="flex flex-col gap-3">
        <input type="hidden" name="intent" value="creer" />
        {Object.entries(categoriesCadences).map(([categorie, libelle]) => (
          <fieldset key={categorie} className="flex flex-wrap items-center gap-2">
            <legend className="mb-1 text-sm text-gray-500">{libelle}</legend>
            {cadences
              .filter((c) => c.categorie === categorie)
              .map((c) => (
                <button key={c.id} type="submit" name="cadence" value={c.id} disabled={enCours} className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
                  {formaterCadence(c)}
                </button>
              ))}
          </fieldset>
        ))}
      </Form>

      <p className="text-gray-500">ou</p>

      <Form method="post" className="flex gap-2">
        <label htmlFor="code" className="sr-only">
          Code de la partie
        </label>
        <input
          id="code"
          name="code"
          required
          maxLength={6}
          placeholder="Code"
          autoComplete="off"
          className="w-32 rounded border px-3 py-2 font-mono uppercase tracking-widest"
        />
        <button
          type="submit"
          name="intent"
          value="apercu"
          disabled={enCours}
          className="rounded border px-4 py-2 hover:bg-gray-100 disabled:opacity-50"
        >
          Rejoindre
        </button>
      </Form>

      {actionData?.apercu && (
        <>
          <p className="text-gray-500">
            Partie de {actionData.apercu.createur.nom} ({categoriesCadences[actionData.apercu.cadence.categorie]}{" "}
            <span className="font-mono">
              {formaterElo(actionData.apercu.createur.elo, actionData.apercu.createur.provisoire)}
            </span>
            ) · {libelleCadence(actionData.apercu.cadence)}
          </p>
          <Form method="post" className="flex flex-col gap-3">
            <input type="hidden" name="code" value={actionData.apercu.code} />
            <button type="submit" name="intent" value="rejoindre" disabled={enCours} className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
              Rejoindre la partie
            </button>
          </Form>
        </>
      )}

      {actionData?.erreur && (
        <p role="alert" className="text-red-600">
          {actionData.erreur}
        </p>
      )}
    </main>
  );
}

type EtatRecherche = { attenteMs: number; fenetre: number };

// « Rechercher un joueur » : le serveur garde la file d'attente et choisit l'adversaire
// (server/services/recherche.js). On n'envoie que la cadence ; l'identité vient du cookie.
function RechercheJoueur({ urlApi, cadences }: { urlApi: string; cadences: Cadence[] }) {
  const navigate = useNavigate();
  const [cadence, setCadence] = useState("10+0");
  // null = pas de recherche ; la cadence cherchée sinon (le socket n'est ouvert que pendant la recherche).
  const [cherchee, setCherchee] = useState<string | null>(null);
  const [etat, setEtat] = useState<EtatRecherche | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Pour que le bouton Annuler puisse parler au socket ouvert par l'effet.
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!cherchee) return;
    const socket = io(urlApi, { withCredentials: true });
    socketRef.current = socket;
    const arreter = (texte: string | null) => {
      setCherchee(null);
      setEtat(null);
      setMessage(texte);
    };

    let dejaConnecte = false;
    socket.on("connect", () => {
      // La file vit en mémoire sur le serveur : après une coupure (ou un redémarrage), notre place est perdue.
      if (dejaConnecte) {
        socket.emit("recherche:annuler");
        return arreter("La connexion a été coupée : la recherche est interrompue, relancez-la.");
      }
      dejaConnecte = true;
      socket.emit("recherche:lancer", cherchee, (reponse: { erreur?: string }) => {
        if (reponse.erreur) arreter(reponse.erreur);
      });
    });
    socket.on("recherche:etat", (nouveau: EtatRecherche) => setEtat(nouveau));
    // annulée depuis un autre onglet, ou partie impossible à créer (avec un message)
    socket.on("recherche:annulee", (raison?: { erreur?: string }) => arreter(raison?.erreur ?? null));
    socket.on("recherche:trouvee", ({ partieId }: { partieId: number }) => navigate(`/parties/${partieId}`));

    // Quitter la page ferme le socket ; le serveur nous retire de la file s'il ne reste aucune page de recherche.
    return () => {
      socketRef.current = null;
      socket.disconnect();
    };
  }, [cherchee, urlApi, navigate]);

  if (cherchee) {
    const secondes = Math.floor((etat?.attenteMs ?? 0) / 1000);
    return (
      <section className="flex flex-col items-center gap-2">
        <p role="status">
          Recherche en cours… <span className="font-mono">{Math.floor(secondes / 60)}:{String(secondes % 60).padStart(2, "0")}</span>
        </p>
        {etat && <p className="text-sm text-gray-500">Adversaires de ±{etat.fenetre} Elo</p>}
        <button
          type="button"
          onClick={() => {
            // On prévient le serveur (et nos autres onglets) ; le socket se ferme ensuite, au nettoyage de l'effet.
            socketRef.current?.emit("recherche:annuler");
            setCherchee(null);
            setEtat(null);
          }}
          className="rounded border px-4 py-2 hover:bg-gray-100"
        >
          Annuler
        </button>
      </section>
    );
  }

  return (
    <section className="flex flex-col items-center gap-2">
      <h2 className="text-lg font-semibold">Rechercher un joueur</h2>
      <div className="flex gap-2">
        <label htmlFor="cadence-recherche" className="sr-only">Cadence</label>
        <select id="cadence-recherche" value={cadence} onChange={(e) => setCadence(e.target.value)} className="rounded border px-3 py-2">
          {cadences.map((c) => (
            <option key={c.id} value={c.id}>{libelleCadence(c)}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            setMessage(null);
            setCherchee(cadence);
          }}
          className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
        >
          Rechercher un joueur
        </button>
      </div>
      {message && <p role="alert" className="text-red-600">{message}</p>}
    </section>
  );
}
