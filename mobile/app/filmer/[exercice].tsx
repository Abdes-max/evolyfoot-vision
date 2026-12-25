import { router } from "expo-router";
import { EcranChoixJoueur } from "../../vision";

/** Seul le sprint est analysé pour l'instant : les autres exercices ne mènent pas ici. */
export default function ChoixJoueur() {
  return <EcranChoixJoueur exercice="sprint" choisir={(joueur) => router.push(`/sprint/${joueur}`)} ajouter={() => router.navigate("/joueurs")} />;
}
