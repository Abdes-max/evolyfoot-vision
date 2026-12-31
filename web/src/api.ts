import { langue, t } from "./langue";
export type Categorie = "u8" | "u10" | "u12" | "u14";
export const CATEGORIES: Record<Categorie, string> = { u8: "U8-U9", u10: "U10-U11", u12: "U12-U13", u14: "U14-U15" };

export type Etape = "plots" | "analyse" | "termine" | "echec";
/** `equipe_id` vide : sans équipe. */
export type Joueur = { id: string; surnom: string; categorie: Categorie; equipe_id: string; poste?: string; numero?: string; pied?: string };
export type Equipe = { id: string; nom: string; categorie: Categorie };
/** Bilan d'un import : `id` est celui de l'équipe dans Vision. */
export type Import = { id: string; ajoutes: number; mis_a_jour: number };
/** `joueurs` : identifiants de tout l'effectif. */
export type SaisieEquipe = { nom: string; categorie: Categorie; joueurs: string[] };
/** « sur » : rien n'a gêné la lecture de la vidéo. */
export type Confiance = "sur" | "a_verifier" | "a_refaire";
export type TestResume = { id: string; exercice: string; cree_le: string; etape: Etape; fiable: boolean; confiance: Confiance | null; valide?: boolean; temps_15m_s: number | null; vitesse_max_m_s: number | null; temps_total_s?: number | null; demi_tour_s?: number | null; slalom_s?: number | null; plots_deplaces?: number | null; touches?: number | null; serie_max?: number | null; passes?: number | null; points?: number | null; tirs_cadres?: number | null; vitesse_tir_m_s?: number | null; parcours_s?: number | null; hauteur_cm?: number | null; longueur_cm?: number | null; sprint_moyen_s?: number | null; perte_pct?: number | null; navettes?: number | null; palier?: number | null };
/** Arrivée d'un tir : `x` de -1 (poteau gauche) à 1, `z` de 0 (sol) à 1 (barre) ; au-delà, hors du but. */
export type Tir = { x: number; z: number; points: number; vitesse_m_s: number };
/** Notes sur 100, calculées par le serveur. Un axe jamais mesuré vaut `null`. */
export type Axe = { id: string; libelle: string; exercice: string; note: number | null; precedente: number | null };
export type Profil = {
  note: number | null;
  note_precedente: number | null;
  axes_requis: number;
  /** Notes du dernier tir de chaque pied, une fois les deux testés. */
  parcours?: { temps_s: number; note: number; precedente: number | null } | null;
  pieds?: { fort: number; faible: number } | null;
  axes: Axe[];
  courbe: { date: string; note: number | null; notes: Record<string, number | null> }[];
  saisons: { saison: string; tests: number; note: number | null; ecart: number | null }[];
  priorite: { axe: string; conseil: string; exercices: string[] } | null;
};
export type JoueurDetail = Joueur & { tests: TestResume[]; profil?: Profil };
export type Evolution = "progrès" | "recul" | "stable";
/** `evolution` : vitesse maximale du dernier sprint fiable, comparée au précédent. */
export type JoueurListe = JoueurDetail & {
  dernier_test: TestResume | null;
  evolution: Evolution | null;
};

export type Mesure = {
  cle: "sprint_moyen_s" | "meilleur_sprint_s" | "perte_pct" | "navettes" | "vitesse_palier_m_s" | "distance_m" | "longueur_cm" | "moyenne_longueur_cm" | "hauteur_cm" | "moyenne_cm" | "parcours_s" | "chrono_s" | "penalites_s" | "etape_sprint_s" | "etape_slalom_s" | "etape_passe_s" | "etape_tir_s" | "points" | "tirs_cadres" | "vitesse_tir_m_s" | "passes" | "touches" | "serie_max" | "slalom_s" | "plots_deplaces" | "temps_total_s" | "demi_tour_s" | "temps_10m_s" | "temps_15m_s" | "vitesse_depart_m_s" | "vitesse_max_m_s" | "reaction_s";
  famille: string;
  libelle: string;
  unite: string;
  valeur: number | null;
  evolution: Evolution | null;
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
  exercice: string;
  joueur_id: string;
  joueur: string;
  cree_le: string;
  etape: Etape;
  erreur: string | null;
  conseil: Conseil | null;
  alertes?: string[];
  mesures?: Mesure[];
  tirs?: Tir[];
  longueurs?: number[];
  sprints?: number[];
  sauts?: { hauteur_cm: number; duree_s: number }[];
  passe_reussie?: boolean;
  fiable?: boolean;
  confiance?: Confiance;
  /** L'éducateur a contrôlé la vidéo d'un test « à vérifier » : il compte. `validable` : il peut le faire. */
  valide?: boolean;
  validable?: boolean;
  /** La vidéo annotée se prépare après le résultat ; « absente » : elle n'a pas pu être faite. */
  video?: "preparation" | "prete" | "absente";
};
/** Copie de chaque nuit, montrée à l'administrateur seul. `le` : dernière réussie. */
export type Sauvegarde = { le: string | null; en_retard: boolean };
/** `emails` : le serveur sait envoyer un lien. `inscription` : on peut créer un compte avec le code d'invitation. `a_confirmer` : l'adresse attend sa confirmation. `photo` : version de la photo de profil. */
export type Session =
  | { etat: "local" | "installation" }
  | { etat: "deconnecte"; emails: boolean; inscription: boolean }
  | { etat: "connecte"; email: string; admin: boolean; a_confirmer: boolean; photo: string | null; sauvegarde: Sauvegarde | null };
export type Educateur = { id: string; email: string; admin: boolean; confirme: boolean; cree_le: string; joueurs: number };
/** `code` à `null` : inscriptions fermées. `possible` : le serveur sait confirmer une adresse par e-mail. */
export type Invitation = { code: string | null; possible: boolean };
export type Acces = { id: string; email: string; mot_de_passe: string };
export type Point = [number, number];

/** Émis quand le serveur ne reconnaît plus la session. */
export const DECONNECTE = "deconnecte";

export const HORS_LIGNE = t("Le serveur ne répond pas. Vérifie la connexion, puis réessaie.");

function message(body: string): string {
  try {
    const { detail } = JSON.parse(body);
    if (typeof detail === "string") return detail;
  } catch {
    // Réponse qui ne vient pas de l'API : message général ci-dessous.
  }
  return t("La demande a échoué. Réessaie.");
}

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const answer = await fetch(`/api${path}`, {
    method,
    headers: { "Accept-Language": langue, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error(HORS_LIGNE);
  });
  const text = await answer.text();
  if (answer.status === 401) dispatchEvent(new Event(DECONNECTE));
  if (!answer.ok) throw new Error(message(text));
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  session: () => call<Session>("/session"),
  installer: (code: string, email: string, mot_de_passe: string) => call<void>("/installation", "POST", { code, email, mot_de_passe }),
  connexion: (email: string, mot_de_passe: string, rester: boolean) => call<void>("/connexion", "POST", { email, mot_de_passe, rester }),
  inscrire: (code: string, email: string, mot_de_passe: string) => call<void>("/inscription", "POST", { code, email, mot_de_passe }),
  motDePasseOublie: (email: string) => call<void>("/mot-de-passe-oublie", "POST", { email }),
  choisirMotDePasse: (jeton: string, mot_de_passe: string) => call<void>("/nouveau-mot-de-passe", "POST", { jeton, mot_de_passe }),
  confirmer: (jeton: string) => call<void>("/confirmation", "POST", { jeton }),
  renvoyerConfirmation: () => call<void>("/compte/confirmation", "POST"),
  deconnexion: () => call<void>("/session", "DELETE"),
  changerMotDePasse: (actuel: string, nouveau: string) => call<void>("/compte/mot-de-passe", "PUT", { actuel, nouveau }),
  envoyerPhoto: async (photo: File) => {
    const answer = await fetch("/api/compte/photo", { method: "POST", headers: { "Accept-Language": langue, "Content-Type": "application/octet-stream" }, body: photo }).catch(() => {
      throw new Error(HORS_LIGNE);
    });
    if (answer.status === 401) dispatchEvent(new Event(DECONNECTE));
    if (!answer.ok) throw new Error(message(await answer.text()));
  },
  supprimerPhoto: () => call<void>("/compte/photo", "DELETE"),
  educateurs: () => call<Educateur[]>("/educateurs"),
  ajouterEducateur: (email: string) => call<Acces>("/educateurs", "POST", { email }),
  nouveauMotDePasse: (id: string) => call<Acces>(`/educateurs/${id}/mot-de-passe`, "POST"),
  supprimerEducateur: (id: string) => call<void>(`/educateurs/${id}`, "DELETE"),
  joueurs: () => call<JoueurListe[]>("/joueurs"),
  joueur: (id: string) => call<JoueurDetail>(`/joueurs/${id}`),
  invitation: () => call<Invitation>("/invitation"),
  nouvelleInvitation: () => call<Invitation>("/invitation", "POST"),
  fermerInscriptions: () => call<void>("/invitation", "DELETE"),
  ajouterJoueur: (surnom: string, categorie: Categorie, equipe_id: string) => call<Joueur>("/joueurs", "POST", { surnom, categorie, equipe_id }),
  equipes: () => call<Equipe[]>("/equipes"),
  garderEquipe: (id: string | null, equipe: SaisieEquipe) => call<Equipe>(id ? `/equipes/${id}` : "/equipes", id ? "PUT" : "POST", equipe),
  importerEquipe: (code: string) => call<Import>("/equipes/import", "POST", { code }),
  endurance: (seance: string, resultats: { joueur_id: string; navettes: number }[]) => call<string[]>("/endurance", "POST", { seance, resultats }),
  supprimerEquipe: (id: string, joueurs: boolean) => call<void>(`/equipes/${id}?joueurs=${joueurs}`, "DELETE"),
  supprimerJoueur: (id: string) => call<void>(`/joueurs/${id}`, "DELETE"),
  /** Tests en cours d'analyse. */
  analyses: () => call<string[]>("/analyses"),
  test: (id: string) => call<Test>(`/tests/${id}`),
  analyser: (id: string, plots: Point[]) => call<Test>(`/tests/${id}/analyse`, "POST", { plots }),
  valider: (id: string, valide: boolean) => call<Test>(`/tests/${id}/validation`, valide ? "PUT" : "DELETE"),
  supprimerTest: (id: string) => call<void>(`/tests/${id}`, "DELETE"),
};

/** XMLHttpRequest, car fetch ne donne pas l'avancement d'un envoi. */
export function envoyerVideo(joueurId: string, exercice: string, video: File, avancement: (part: number) => void) {
  const request = new XMLHttpRequest();
  const fini = new Promise<Test>((resolve, reject) => {
    request.upload.onprogress = (event) => event.lengthComputable && avancement(event.loaded / event.total);
    request.onload = () => {
      if (request.status === 401) dispatchEvent(new Event(DECONNECTE));
      request.status < 300 ? resolve(JSON.parse(request.responseText)) : reject(new Error(message(request.responseText)));
    };
    request.onerror = () => reject(new Error(HORS_LIGNE));
    request.onabort = () => reject(new Error(t("Envoi annulé.")));
    request.open("POST", `/api/joueurs/${joueurId}/tests?exercice=${exercice}`);
    request.setRequestHeader("Accept-Language", langue);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.send(video);
  });
  return { fini, annuler: () => request.abort() };
}
