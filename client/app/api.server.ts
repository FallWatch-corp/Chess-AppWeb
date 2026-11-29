// Pour appeler notre API depuis les loaders et les actions.
// On renvoie le cookie du navigateur sinon l'API ne sait pas qui est connecté.
const API_URL = process.env.API_URL ?? "http://localhost:3000";

export function appelerApi(
  request: Request,
  chemin: string,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);

  return fetch(`${API_URL}${chemin}`, { ...init, headers });
}

import type { Classements } from "./classements";

// un classement par catégorie : bullet, blitz, rapide, quotidien (#71)
export type Joueur = { nom: string; classements: Classements };

export async function obtenirJoueurConnecte(
  request: Request,
): Promise<Joueur | null> {
  const reponse = await appelerApi(request, "/api/moi");
  if (reponse.status === 401) return null;
  if (!reponse.ok) {
    throw new Response("L'API est indisponible.", { status: 502 });
  }
  return reponse.json();
}
