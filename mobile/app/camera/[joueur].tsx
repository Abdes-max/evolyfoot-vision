import { router, useLocalSearchParams } from "expo-router";
import { EcranCamera } from "../../vision";

export default function CameraGuidee() {
  const { joueur } = useLocalSearchParams<{ joueur: string }>();
  return (
    <EcranCamera
      joueurId={joueur}
      fermer={() => router.back()}
      ouvrirTest={(test) => {
        // Retour du résultat vers la fiche du joueur, pas vers la caméra.
        router.dismissTo(`/joueur/${joueur}`);
        router.push(`/test/${test}`);
      }}
    />
  );
}
