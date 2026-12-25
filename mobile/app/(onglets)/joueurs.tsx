import { router } from "expo-router";
import { EcranJoueurs } from "../../vision";

export default function Joueurs() {
  return <EcranJoueurs ouvrirJoueur={(id) => router.push(`/joueur/${id}`)} />;
}
