import type { Axe, Profil } from "./api";

// Fichier identique dans web/src et mobile/vision : la géométrie de la toile et de la courbe.
export const TOILE = { largeur: 400, hauteur: 290, x: 200, y: 145, rayon: 100 };
export const point = (rang: number, total: number, part: number): [number, number] => {
  const angle = (rang / total) * 2 * Math.PI - Math.PI / 2;
  return [TOILE.x + Math.cos(angle) * TOILE.rayon * part, TOILE.y + Math.sin(angle) * TOILE.rayon * part];
};
export const contour = (axes: Axe[], part: number) => axes.map((_, rang) => point(rang, axes.length, part).join(",")).join(" ");
/** Relie les axes mesurés seulement : un axe non testé n'est pas un zéro. */
export const surface = (axes: Axe[], lire: (axe: Axe) => number | null) =>
  axes.flatMap((axe, rang) => (lire(axe) === null ? [] : [point(rang, axes.length, lire(axe)! / 100).join(",")])).join(" ");

export const COURBE = { largeur: 330, hauteur: 150, gauche: 28, droite: 316, haut: 14, bas: 128 };
export type Repere = { x: number; y: number; note: number; date: string };
/** `axe` vide : la note globale. */
export function tracer(courbe: Profil["courbe"], axe: string): Repere[] {
  const connus = courbe.flatMap(({ date, note, notes }) => {
    const valeur = axe ? notes[axe] : note;
    return valeur == null ? [] : [{ date, note: valeur }];
  });
  const debut = Date.parse(connus[0]?.date ?? "");
  const duree = Date.parse(connus.at(-1)?.date ?? "") - debut || 1;
  return connus.map(({ date, note }) => ({
    date,
    note,
    x: COURBE.gauche + 12 + ((Date.parse(date) - debut) / duree) * (COURBE.droite - COURBE.gauche - 24),
    y: hauteur(note),
  }));
}
export const hauteur = (note: number) => COURBE.bas - (note / 100) * (COURBE.bas - COURBE.haut);
export const signe = (ecart: number) => (ecart > 0 ? `+${ecart}` : ecart < 0 ? `−${-ecart}` : "=");
