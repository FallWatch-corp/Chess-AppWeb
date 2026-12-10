import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRevalidator,
  useSearchParams,
} from "react-router";
import { useEffect } from "react";
import { io } from "socket.io-client";

import type { Route } from "./+types/root";
import { appelerApi, obtenirJoueurConnecte } from "./api.server";
import { CATEGORIES, formaterElo } from "./classements";
import { categoriesCadences, type Cadence } from "./cadence";
import "./app.css";

// Une de mes parties pas terminées, telle que l'API l'envoie (GET /api/parties/en-cours), déjà triée.
export type PartieEnCours = {
  id: number;
  statut: "en_attente" | "en_cours";
  adversaire: string | null;
  cadence: Cadence;
  dernierCoup: string | null;
  echeance: string | null;
  aMoiDeJouer: boolean;
};

export async function loader({ request }: Route.LoaderArgs) {
  const joueur = await obtenirJoueurConnecte(request);
  // Ici et pas dans l'accueil : le compteur de l'en-tête en a besoin sur toutes les pages.
  const reponseParties = joueur ? await appelerApi(request, "/api/parties/en-cours") : null;
  const parties: PartieEnCours[] = reponseParties?.ok ? await reponseParties.json() : [];
  // le bouton de connexion envoie le navigateur directement sur l'API,
  // donc il faut l'adresse publique de l'API (pas celle dans Docker)
  const urlApi = process.env.URL_API ?? "http://localhost:3000";
  return {
    joueur,
    parties,
    // utilisée aussi par le navigateur pour ouvrir la connexion Socket.IO
    urlApi,
    urlConnexion: `${urlApi}/api/auth/login`,
    urlDeconnexion: `${urlApi}/api/auth/logout`,
  };
}

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const { joueur, parties, urlApi, urlConnexion, urlDeconnexion } = loaderData;
  const aJouer = parties.filter((partie) => partie.aMoiDeJouer).length;
  const { revalidate } = useRevalidator();

  // Le serveur prévient mon salon personnel (joueur:<id>) quand une de mes parties change :
  // on recharge alors les loaders, donc la liste de l'accueil et le compteur de l'en-tête.
  const connecte = Boolean(joueur);
  useEffect(() => {
    if (!connecte) return;
    const socket = io(urlApi, { withCredentials: true });
    socket.on("parties:maj", () => {
      // Sur une page de partie, partie:etat la met déjà à jour : pas de rechargement à chaque coup.
      if (!window.location.pathname.startsWith("/parties/")) void revalidate();
    });
    return () => {
      socket.disconnect();
    };
  }, [connecte, urlApi, revalidate]);
  // l'API nous renvoie ici avec ?erreur=connexion si la connexion GitHub a raté
  const [parametres] = useSearchParams();
  const connexionRatee = parametres.get("erreur") === "connexion" && !joueur;

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <Link to="/" className="font-semibold">
          Chess-AppWeb
        </Link>
        {joueur ? (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {aJouer > 0 && (
              <Link to="/" className="rounded bg-amber-100 px-2 py-1 text-sm text-amber-900">
                {aJouer} {aJouer > 1 ? "parties" : "partie"} en attente de votre coup
              </Link>
            )}
            <Link to="/historique" className="underline hover:no-underline">
              Historique
            </Link>
            {/* le nom, puis un Elo par catégorie (« 1000? » tant qu'il est provisoire) */}
            <span className="flex flex-col items-end leading-tight">
              <span>{joueur.nom}</span>
              <span className="text-xs text-gray-500">
                {CATEGORIES.map((categorie, i) => (
                  <span key={categorie}>
                    {i > 0 && " · "}
                    {categoriesCadences[categorie]}{" "}
                    <span className="font-mono">
                      {formaterElo(joueur.classements[categorie].elo, joueur.classements[categorie].provisoire)}
                    </span>
                  </span>
                ))}
              </span>
            </span>
            {/* formulaire HTML classique : c'est l'API qui efface le cookie puis nous renvoie ici */}
            <form method="post" action={urlDeconnexion}>
              <button
                type="submit"
                className="rounded border px-3 py-1.5 hover:bg-gray-100"
              >
                Se déconnecter
              </button>
            </form>
          </div>
        ) : (
          <a
            href={urlConnexion}
            className="rounded bg-gray-900 px-3 py-1.5 text-white hover:bg-gray-700"
          >
            Se connecter avec GitHub
          </a>
        )}
      </header>
      {connexionRatee && (
        <p role="alert" className="bg-red-50 px-4 py-3 text-center text-red-700">
          La connexion avec GitHub a été annulée ou a échoué. Vous pouvez réessayer.
        </p>
      )}
      <Outlet />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
