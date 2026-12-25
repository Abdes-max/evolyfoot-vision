import { router, useLocalSearchParams } from "expo-router";
import { EcranChoixJoueur } from "../../vision";

export default function ChoixJoueur() {
  const { exercice } = useLocalSearchParams<{ exercice: string }>();
  return (
    <EcranChoixJoueur
      exercice={exercice}
      choisir={(joueur) => router.push(`/passage/${joueur}?exercice=${exercice}`)}
      ajouter={() => router.navigate("/joueurs")}
    />
  );
}
