import textes from "./textes.json";

export const LANGUES = { fr: "Français", en: "English", es: "Español", de: "Deutsch" };
export type Langue = keyof typeof LANGUES;

const CLE = "evolyvision.langue";
const connue = (code: string | null | undefined): code is Langue => code != null && code in LANGUES;

/** Choix de l'éducateur, sinon langue du navigateur ; l'anglais pour les langues qui manquent. */
function trouver(): Langue {
  const choix = localStorage.getItem(CLE);
  if (connue(choix)) return choix;
  return navigator.languages.map((code) => code.slice(0, 2)).find(connue) ?? "en";
}
export const langue = trouver();
document.documentElement.lang = langue;
/** Pour les dates et les nombres. */
export const REGION = { fr: "fr-FR", en: "en-GB", es: "es-ES", de: "de-DE" }[langue];

/** Les textes sont lus une fois au chargement : changer de langue recharge la page. */
export function changerLangue(choix: Langue) {
  localStorage.setItem(CLE, choix);
  location.reload();
}

// --- Partie identique dans mobile/vision/langue.ts ---
const RANG = { en: 0, es: 1, de: 2 };
/** Le texte français sert de clé ; `{0}`, `{1}`… reçoivent les valeurs. */
export function t(texte: string, ...valeurs: (string | number | null | undefined)[]): string {
  const traduit = langue === "fr" ? texte : ((textes as Record<string, string[]>)[texte]?.[RANG[langue]] ?? texte);
  return traduit.replace(/\{(\d)\}/g, (_, rang) => String(valeurs[Number(rang)] ?? ""));
}
/** Singulier ou pluriel ; `{0}` est le nombre. En français, zéro est au singulier. */
export const pl = (n: number, un: string, plusieurs: string) => t((langue === "fr" ? n < 2 : n === 1) ? un : plusieurs, n);
/** Nom d'exercice au milieu d'une phrase ; en allemand, un nom garde sa majuscule. */
export const enPhrase = (nom: string) => (langue === "de" ? nom : nom.toLowerCase());
export const CONFIDENTIALITE = langue === "fr" ? "/confidentialite/" : `/confidentialite/${langue}/`;
