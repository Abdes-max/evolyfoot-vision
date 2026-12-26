import { router, useLocalSearchParams } from "expo-router";
import { EcranCamera } from "../../vision";

export default function CameraGuidee() {
  const { joueur, exercice } = useLocalSearchParams<{ joueur: string; exercice: string }>();
  return (
    <EcranCamera
      joueurId={joueur}
      exercice={exercice}
      fermer={() => router.back()}
      envoye={() => router.dismissTo(`/joueur/${joueur}`)}
    />
  );
}
