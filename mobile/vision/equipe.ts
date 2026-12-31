import { useSyncExternalStore } from "react";
import { CATEGORIES, type Equipe, type Joueur } from "./api";
import { t } from "./langue";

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

const POSTES: Record<string, string> = { Gardien: t("Gardien"), Défenseur: t("Défenseur"), Milieu: t("Milieu"), Attaquant: t("Attaquant") };
const PIEDS: Record<string, string> = { Droit: t("Pied droit"), Gauche: t("Pied gauche"), "Les deux": t("Deux pieds") };

/** « U12-U13 · Attaquant · N° 10 · Pied gauche ». Un joueur créé à la main n'a que sa catégorie. */
export const identite = ({ categorie, poste, numero, pied }: Joueur) =>
  [CATEGORIES[categorie], POSTES[poste ?? ""], numero && t("N° {0}", numero), PIEDS[pied ?? ""]].filter(Boolean).join(" · ");
