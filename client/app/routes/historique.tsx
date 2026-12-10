import { Link, redirect, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/historique";
import type { loader as rootLoader } from "../root";
import { appelerApi } from "../api.server";
import { CAUSES, formaterVariation } from "../fin-partie";
import { categoriesCadences, libelleCadence, type Cadence } from "../cadence";
import { CATEGORIES, formaterElo, type Categorie } from "../classements";

type PartieTerminee = {
  id: number;
  adversaire: string;
  couleur: "blanc" | "noir";
  resultat: "victoire" | "defaite" | "nulle";
  cause: string;
  // mon Elo dans la catégorie de la partie (#71), avant et après
  eloAvant: number;
  eloApres: number;
  date: string | null;
  cadence: Cadence;
};

const RESULTATS = { victoire: "Victoire", defaite: "Défaite", nulle: "Nulle" };

// La date est mise en forme ici, côté serveur, et pas dans le composant : sinon le serveur
// et le navigateur pourraient l'écrire différemment (fuseau horaire) et React le signalerait.
const formatDate = new Intl.DateTimeFormat("fr-CA", { dateStyle: "medium", timeStyle: "short" });

export function meta({}: Route.MetaArgs) {
  return [{ title: "Historique · Chess-AppWeb" }];
}

function estCategorie(valeur: string | null): valeur is Categorie {
  return CATEGORIES.includes(valeur as Categorie);
}

export async function loader({ request }: Route.LoaderArgs) {
  // ?categorie=blitz : seulement les parties de cette catégorie ; une valeur inconnue est ignorée
  const demandee = new URL(request.url).searchParams.get("categorie");
  const categorie = estCategorie(demandee) ? demandee : null;

  const reponse = await appelerApi(request, categorie ? `/api/parties?categorie=${categorie}` : "/api/parties");
  if (reponse.status === 401) {
    // pas connecté : on envoie directement à la connexion GitHub (adresse publique de l'API)
    const urlApi = process.env.URL_API ?? "http://localhost:3000";
    throw redirect(`${urlApi}/api/auth/login`);
  }
  if (!reponse.ok) {
    throw new Response("L'API est indisponible.", { status: 502 });
  }

  const parties: PartieTerminee[] = await reponse.json();
  return {
    categorie,
    parties: parties.map((partie) => ({
      ...partie,
      // null pour les parties terminées avant qu'on enregistre la date
      date: partie.date ? formatDate.format(new Date(partie.date)) : "—",
    })),
  };
}

export default function Historique({ loaderData }: Route.ComponentProps) {
  const { categorie, parties } = loaderData;
  // Mes classements viennent du loader racine (/api/moi), déjà chargé pour l'en-tête.
  const joueur = useRouteLoaderData<typeof rootLoader>("root")?.joueur;

  return (
    <main className="container mx-auto flex flex-col items-center gap-6 p-8">
      {joueur && (
        <section className="flex w-full max-w-3xl flex-col items-center gap-3">
          <h1 className="text-2xl font-semibold">Mes classements</h1>
          <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
            {CATEGORIES.map((c) => {
              const { elo, partiesJouees, provisoire } = joueur.classements[c];
              return (
                <li key={c} className="flex flex-col items-center rounded border p-3">
                  <span className="text-sm text-gray-500">{categoriesCadences[c]}</span>
                  <span className="font-mono text-2xl">{formaterElo(elo, provisoire)}</span>
                  <span className="text-xs text-gray-500">
                    {partiesJouees} partie{partiesJouees > 1 ? "s" : ""}
                    {provisoire && " · provisoire"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <h2 className="text-xl font-semibold">Historique de mes parties</h2>

      <nav aria-label="Filtrer par catégorie" className="flex flex-wrap justify-center gap-2">
        {[null, ...CATEGORIES].map((c) => (
          <Link
            key={c ?? "toutes"}
            to={c ? `?categorie=${c}` : "."}
            aria-current={c === categorie ? "page" : undefined}
            className={`rounded border px-3 py-1 text-sm ${
              c === categorie ? "bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900" : "hover:bg-gray-100"
            }`}
          >
            {c ? categoriesCadences[c] : "Toutes"}
          </Link>
        ))}
      </nav>

      {parties.length === 0 ? (
        <p className="text-gray-500">
          {categorie
            ? `Aucune partie ${categoriesCadences[categorie]} terminée pour l'instant.`
            : "Aucune partie terminée pour l'instant."}{" "}
          <Link to="/" className="underline">
            Jouer une partie
          </Link>
        </p>
      ) : (
        <div className="w-full max-w-3xl overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b text-sm text-gray-500">
              <tr>
                <th className="p-2 font-medium">Date</th>
                <th className="p-2 font-medium">Cadence</th>
                <th className="p-2 font-medium">Adversaire</th>
                <th className="p-2 font-medium">Ma couleur</th>
                <th className="p-2 font-medium">Résultat</th>
                <th className="p-2 font-medium">Mon Elo</th>
              </tr>
            </thead>
            <tbody>
              {parties.map((partie) => (
                <tr key={partie.id} className="border-b">
                  <td className="p-2 whitespace-nowrap">{partie.date}</td>
                  <td className="p-2 whitespace-nowrap">{libelleCadence(partie.cadence)}</td>
                  <td className="p-2 font-semibold">{partie.adversaire}</td>
                  <td className="p-2">{partie.couleur === "blanc" ? "Blancs" : "Noirs"}</td>
                  <td className="p-2">
                    {RESULTATS[partie.resultat]} {CAUSES[partie.cause] ?? ""}
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    {categoriesCadences[partie.cadence.categorie]}{" "}
                    <span className="font-mono">
                      {partie.eloAvant} → {partie.eloApres} ({formaterVariation(partie.eloApres - partie.eloAvant)})
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
