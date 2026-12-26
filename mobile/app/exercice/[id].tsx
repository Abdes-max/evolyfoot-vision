import { router, useLocalSearchParams } from "expo-router";
import { EcranExercice } from "../../vision";

export default function Exercice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EcranExercice exercice={id} tester={() => router.push(`/filmer/${id}`)} />;
}
