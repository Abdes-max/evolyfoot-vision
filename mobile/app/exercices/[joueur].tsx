import { router, useLocalSearchParams } from "expo-router";
import { EcranFilmer } from "../../vision";

export default function Exercices() {
  const { joueur } = useLocalSearchParams<{ joueur: string }>();
  return <EcranFilmer choisir={(exercice) => router.push(exercice === "endurance" ? `/endurance?joueur=${joueur}` : `/passage/${joueur}?exercice=${exercice}`)} />;
}
