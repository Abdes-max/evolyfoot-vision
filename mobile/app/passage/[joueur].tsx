import { router, useLocalSearchParams } from "expo-router";
import { EcranPassage } from "../../vision";

export default function Passage() {
  const { joueur, exercice } = useLocalSearchParams<{ joueur: string; exercice: string }>();
  return (
    <EcranPassage
      joueurId={joueur}
      exercice={exercice}
      ouvrirCamera={() => router.push(`/camera/${joueur}?exercice=${exercice}`)}
      envoye={() => router.dismissTo(`/joueur/${joueur}?onglet=tests`)}
    />
  );
}
