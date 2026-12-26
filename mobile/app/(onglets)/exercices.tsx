import { router } from "expo-router";
import { EcranExercices } from "../../vision";

export default function Exercices() {
  return <EcranExercices ouvrir={(exercice) => router.push(`/exercice/${exercice}`)} />;
}
