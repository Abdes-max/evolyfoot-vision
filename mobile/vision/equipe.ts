import { useSyncExternalStore } from "react";
import type { Equipe, Joueur } from "./api";

/** Équipe affichée sur tous les écrans, jusqu'à la fermeture de l'application. `null` : tous ; "" : les joueurs sans équipe. */
let choisie: string | null = null;
const ecrans = new Set<() => void>();

export function choisirEquipe(id: string | null) {
  choisie = id;
  ecrans.forEach((prevenir) => prevenir());
}
const suivre = (prevenir: () => void) => {
  ecrans.add(prevenir);
  return () => void ecrans.delete(prevenir);
};

/** Les joueurs de l'équipe choisie. Une équipe supprimée, ou d'un autre compte, ramène à tous. */
export function useEffectif<J extends Joueur>(joueurs: J[] | undefined, equipes: Equipe[] | undefined) {
  const voulue = useSyncExternalStore(suivre, () => choisie, () => null);
  const seuls = equipes?.length ? joueurs?.some((joueur) => !joueur.equipe_id) : false;
  const equipe = equipes?.find(({ id }) => id === voulue);
  const choix = equipe || (voulue === "" && seuls) ? voulue : null;
  return { choix, equipe, seuls, effectif: choix === null ? joueurs : joueurs?.filter((joueur) => joueur.equipe_id === choix) };
}
