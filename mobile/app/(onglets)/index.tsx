import { router } from "expo-router";
import { EcranAccueil } from "../../vision";

export default function Accueil() {
  return (
    <EcranAccueil
      filmer={() => router.navigate("/exercices")}
      voirJoueurs={() => router.navigate("/joueurs")}
      ajouter={() => router.navigate("/joueurs?nouveau=1")}
      ouvrirJoueur={(id) => router.push(`/joueur/${id}`)}
      ouvrirTest={(id) => router.push(`/test/${id}`)}
    />
  );
}
