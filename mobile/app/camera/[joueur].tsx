import { router, useLocalSearchParams } from "expo-router";
import { EcranCamera } from "../../vision";

export default function CameraGuidee() {
  const { joueur, exercice } = useLocalSearchParams<{ joueur: string; exercice: string }>();
  return (
    <EcranCamera
      joueurId={joueur}
      exercice={exercice}
      fermer={() => router.back()}
      ouvrirTest={(test) => {
        // Retour du résultat vers la fiche du joueur, pas vers la caméra.
        router.dismissTo(`/joueur/${joueur}`);
        router.push(`/test/${test}`);
      }}
    />
  );
}
