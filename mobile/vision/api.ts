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
export type Evolution = "progrès" | "recul" | "stable";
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
  taille_image?: [number, number];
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
/** `emails` : le serveur sait envoyer un lien. `inscription` : on peut créer un compte avec le code d'invitation. `a_confirmer` : l'adresse attend sa confirmation. */
export type Session =
  | { etat: "local" | "installation" }
  | { etat: "deconnecte"; emails: boolean; inscription: boolean }
  | { etat: "connecte"; email: string; admin: boolean; a_confirmer: boolean; photo: string | null; sauvegarde: Sauvegarde | null };
export type Point = [number, number];
/** Un passage filmé. `plots` : posés sur la caméra, dans le sens de course, en part de la largeur et de la hauteur de l'image. */
export type Passage = { joueurId: string; exercice: string; plots?: Point[] };
export function cheminEnvoi({ joueurId, exercice, plots = [] }: Passage) {
  const parts = plots.flat().map((part) => `&plots=${part.toFixed(5)}`);
  return `/api/joueurs/${joueurId}/tests?exercice=${exercice}${parts.join("")}`;
}

export const HORS_LIGNE = t("Le serveur ne répond pas. Vérifie la connexion, puis réessaie.");

export function messageErreur(corps: string): string {
  try {
    const { detail } = JSON.parse(corps);
    if (typeof detail === "string") return detail;
  } catch {
    // Réponse qui ne vient pas de l'API : message général ci-dessous.
  }
  return t("La demande a échoué. Réessaie.");
}

/** Client de l'API Vision. `surDeconnexion` est appelé quand le serveur ne reconnaît plus le jeton. */
export function creerApi(url: string, jeton: string | null, surDeconnexion: () => void) {
  // Toujours présent : sans jeton, le serveur ne doit pas se rabattre sur un cookie.
  const entetes: Record<string, string> = { "X-Client-Platform": "mobile", "Accept-Language": langue, Authorization: `Bearer ${jeton ?? ""}` };

  async function appel<T>(chemin: string, methode = "GET", corps?: unknown): Promise<T> {
    let reponse: Response;
    let texte: string;
    try {
      reponse = await fetch(`${url}/api${chemin}`, {
        method: methode,
        headers: corps === undefined ? entetes : { ...entetes, "Content-Type": "application/json" },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
      texte = await reponse.text();
    } catch {
      throw new Error(HORS_LIGNE);
    }
    if (reponse.status === 401) surDeconnexion();
    if (!reponse.ok) throw new Error(messageErreur(texte));
    try {
      return (texte ? JSON.parse(texte) : undefined) as T;
    } catch {
      throw new Error(HORS_LIGNE); // page d'un portail Wi-Fi, par exemple
    }
  }

  return {
    url,
    entetes,
    surDeconnexion,
    session: () => appel<Session>("/session"),
    connexion: (email: string, mot_de_passe: string, rester: boolean) =>
      appel<{ jeton: string }>("/connexion", "POST", { email, mot_de_passe, rester }),
    inscrire: (code: string, email: string, mot_de_passe: string) =>
      appel<{ jeton: string }>("/inscription", "POST", { code, email, mot_de_passe }),
    motDePasseOublie: (email: string) => appel<void>("/mot-de-passe-oublie", "POST", { email }),
    renvoyerConfirmation: () => appel<void>("/compte/confirmation", "POST"),
    deconnexion: () => appel<void>("/session", "DELETE"),
    changerMotDePasse: (actuel: string, nouveau: string) =>
      appel<{ jeton: string }>("/compte/mot-de-passe", "PUT", { actuel, nouveau }),
    supprimerPhoto: () => appel<void>("/compte/photo", "DELETE"),
    /** Photo de profil ; `version` vient de la session et change avec la photo. */
    photo: (version: string) => ({ uri: `${url}/api/compte/photo?${version}`, headers: entetes }),
    joueurs: () => appel<JoueurListe[]>("/joueurs"),
    joueur: (id: string) => appel<JoueurDetail>(`/joueurs/${id}`),
    ajouterJoueur: (surnom: string, categorie: Categorie, equipe_id: string) => appel<Joueur>("/joueurs", "POST", { surnom, categorie, equipe_id }),
    equipes: () => appel<Equipe[]>("/equipes"),
    garderEquipe: (id: string | null, equipe: SaisieEquipe) => appel<Equipe>(id ? `/equipes/${id}` : "/equipes", id ? "PUT" : "POST", equipe),
    importerEquipe: (code: string) => appel<Import>("/equipes/import", "POST", { code }),
    endurance: (seance: string, resultats: { joueur_id: string; navettes: number }[]) => appel<string[]>("/endurance", "POST", { seance, resultats }),
    supprimerEquipe: (id: string, joueurs: boolean) => appel<void>(`/equipes/${id}?joueurs=${joueurs}`, "DELETE"),
    supprimerJoueur: (id: string) => appel<void>(`/joueurs/${id}`, "DELETE"),
    /** Tests en cours d'analyse. */
    analyses: () => appel<string[]>("/analyses"),
    test: (id: string) => appel<Test>(`/tests/${id}`),
    analyser: (id: string, plots: Point[]) => appel<Test>(`/tests/${id}/analyse`, "POST", { plots }),
    valider: (id: string, valide: boolean) => appel<Test>(`/tests/${id}/validation`, valide ? "PUT" : "DELETE"),
    supprimerTest: (id: string) => appel<void>(`/tests/${id}`, "DELETE"),
    /** Image ou vidéo protégée d'un test, à donner à `Image` ou `useVideoPlayer`. */
    fichier: (id: string, nom: "image" | "video") => ({ uri: `${url}/api/tests/${id}/${nom}`, headers: entetes }),
  };
}
export type Api = ReturnType<typeof creerApi>;
