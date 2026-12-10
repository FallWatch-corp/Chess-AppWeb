import { Form, Link, redirect, useNavigation, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/home";
import type { loader as rootLoader } from "../root";
import { appelerApi } from "../api.server";
import { categoriesCadences, formaterCadence, libelleCadence, type Cadence } from "../cadence";
import { TempsPourJouer } from "../temps-pour-jouer";
import { formaterElo } from "../classements";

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
  return { cadences };
}

export default function Home({ loaderData, actionData }: Route.ComponentProps) {
  const racine = useRouteLoaderData<typeof rootLoader>("root");
  const enCours = useNavigation().state !== "idle";
  const { cadences } = loaderData;
  // Mes parties en cours viennent du loader racine (déjà triées par le serveur).
  const parties = racine?.parties ?? [];

  if (!racine?.joueur) {
    return (
      <main className="container mx-auto flex flex-col items-center gap-6 p-8">
        <h1 className="text-2xl font-semibold">Jouer une partie privée</h1>
        <p className="text-gray-500">Connectez-vous pour jouer.</p>
      </main>
    );
  }

  return (
    <main className="container mx-auto flex flex-col items-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Jouer une partie privée</h1>
      {parties.length > 0 && (
        <section className="flex flex-col items-center gap-2">
          <h2 className="text-lg font-semibold">Mes parties en cours</h2>
          <ul className="flex flex-col gap-2">
            {parties.map((partie) => (
              <li key={partie.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link to={`/parties/${partie.id}`} className="text-blue-600 underline dark:text-blue-400">
                  {partie.adversaire ? `Partie contre ${partie.adversaire}` : "En attente d'un adversaire"}
                </Link>
                <span className="text-sm text-gray-500">{libelleCadence(partie.cadence)}</span>
                {partie.dernierCoup && (
                  <span className="text-sm text-gray-500">
                    dernier coup : <span className="font-mono">{partie.dernierCoup}</span>
                  </span>
                )}
                {partie.aMoiDeJouer && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900">À vous de jouer</span>
                )}
                {/* les autres cadences ont aussi une échéance (la pendule du joueur au trait) : seul le quotidien l'affiche ici */}
                {partie.cadence.categorie === "quotidien" && partie.echeance && (
                  <TempsPourJouer echeance={partie.echeance} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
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
