import { getLocales } from "expo-localization";
import { garderLangue, lireLangue, relancer } from "./memoire";
import textes from "./textes.json";

export const LANGUES = { fr: "Français", en: "English", es: "Español", de: "Deutsch" };
export type Langue = keyof typeof LANGUES;

const connue = (code: string | null | undefined): code is Langue => code != null && code in LANGUES;

/** Choix de l'éducateur, sinon langue du téléphone ; l'anglais pour les langues qui manquent. */
function trouver(): Langue {
  const choix = lireLangue();
  if (connue(choix)) return choix;
  return getLocales().map(({ languageCode }) => languageCode).find(connue) ?? "en";
}
export const langue = trouver();

/** Les textes sont lus une fois au démarrage : changer de langue relance l'application. */
export function changerLangue(choix: Langue) {
  garderLangue(choix);
  relancer();
}

// --- Partie identique dans web/src/langue.ts ---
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
