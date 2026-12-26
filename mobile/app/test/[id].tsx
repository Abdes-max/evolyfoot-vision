import { router, useLocalSearchParams } from "expo-router";
import { EcranTest } from "../../vision";

export default function Test() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EcranTest id={id} refilmer={(joueur, exercice) => router.push(`/passage/${joueur}?exercice=${exercice}`)} supprime={() => router.back()} />;
}
