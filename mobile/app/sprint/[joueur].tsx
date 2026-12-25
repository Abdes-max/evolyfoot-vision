import { router, useLocalSearchParams } from "expo-router";
import { EcranSprint } from "../../vision";

export default function Sprint() {
  const { joueur } = useLocalSearchParams<{ joueur: string }>();
  return (
    <EcranSprint
      joueurId={joueur}
      ouvrirCamera={() => router.push(`/camera/${joueur}`)}
      ouvrirTest={(test) => router.replace(`/test/${test}`)}
    />
  );
}
