import { router, useLocalSearchParams } from "expo-router";
import { allerOnglet } from "../../lib/aller";
import { EcranChoixJoueur } from "../../vision";

export default function ChoixJoueur() {
  const { exercice } = useLocalSearchParams<{ exercice: string }>();
  return (
    <EcranChoixJoueur
      exercice={exercice}
      choisir={(joueur) => router.push(`/passage/${joueur}?exercice=${exercice}`)}
      ajouter={() => allerOnglet("/joueurs?nouveau=1")}
    />
  );
}
