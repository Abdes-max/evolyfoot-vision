export type Categorie = "u10" | "u12";
export const CATEGORIES: Record<Categorie, string> = { u10: "U10-U11", u12: "U12-U13" };

export type Etape = "plots" | "analyse" | "termine" | "echec";
export type Joueur = { id: string; surnom: string; categorie: Categorie };
export type JoueurListe = Joueur & { dernier_test: { cree_le: string; temps_15m_s: number } | null };
export type TestResume = { id: string; cree_le: string; etape: Etape; fiable: boolean; temps_15m_s: number | null };
export type JoueurDetail = Joueur & { tests: TestResume[] };

export type Mesure = {
  cle: "temps_10m_s" | "temps_15m_s" | "vitesse_depart_m_s" | "vitesse_max_m_s" | "reaction_s";
  famille: string;
  libelle: string;
  unite: string;
  valeur: number | null;
  evolution: "progrès" | "recul" | "stable" | null;
  ecart: number | null;
  meilleur: number | null;
  part_du_meilleur: number | null;
};
export type Conseil = {
  constat: string;
  priorite: string;
  exercices: { id: string; titre: string; raison: string }[];
  a_observer: string;
  prochain_test: string;
};
export type Test = {
  id: string;
  joueur_id: string;
  joueur: string;
  cree_le: string;
  etape: Etape;
  erreur: string | null;
  conseil: Conseil | null;
  alertes?: string[];
  mesures?: Mesure[];
  fiable?: boolean;
};
export type Point = [number, number];

/** Émis quand le serveur demande le mot de passe. */
export const DECONNECTE = "deconnecte";

const HORS_LIGNE = "Le serveur ne répond pas. Vérifie la connexion, puis réessaie.";

function message(body: string): string {
  try {
    const { detail } = JSON.parse(body);
    if (typeof detail === "string") return detail;
  } catch {
    // Réponse qui ne vient pas de l'API : message général ci-dessous.
  }
  return "La demande a échoué. Réessaie.";
}

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const answer = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error(HORS_LIGNE);
  });
  const text = await answer.text();
  if (answer.status === 401 && path !== "/connexion") dispatchEvent(new Event(DECONNECTE));
  if (!answer.ok) throw new Error(message(text));
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  connexion: (mot_de_passe: string) => call<void>("/connexion", "POST", { mot_de_passe }),
  joueurs: () => call<JoueurListe[]>("/joueurs"),
  joueur: (id: string) => call<JoueurDetail>(`/joueurs/${id}`),
  ajouterJoueur: (surnom: string, categorie: Categorie) => call<Joueur>("/joueurs", "POST", { surnom, categorie }),
  supprimerJoueur: (id: string) => call<void>(`/joueurs/${id}`, "DELETE"),
  test: (id: string) => call<Test>(`/tests/${id}`),
  analyser: (id: string, plots: Point[]) => call<Test>(`/tests/${id}/analyse`, "POST", { plots }),
  supprimerTest: (id: string) => call<void>(`/tests/${id}`, "DELETE"),
};

/** XMLHttpRequest, car fetch ne donne pas l'avancement d'un envoi. */
export function envoyerVideo(joueurId: string, video: File, avancement: (part: number) => void) {
  const request = new XMLHttpRequest();
  const fini = new Promise<Test>((resolve, reject) => {
    request.upload.onprogress = (event) => event.lengthComputable && avancement(event.loaded / event.total);
    request.onload = () => {
      if (request.status === 401) dispatchEvent(new Event(DECONNECTE));
      request.status < 300 ? resolve(JSON.parse(request.responseText)) : reject(new Error(message(request.responseText)));
    };
    request.onerror = () => reject(new Error(HORS_LIGNE));
    request.open("POST", `/api/joueurs/${joueurId}/tests`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.send(video);
  });
  return { fini, annuler: () => request.abort() };
}
