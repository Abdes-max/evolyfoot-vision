import { router, useLocalSearchParams } from "expo-router";
import { allerOnglet } from "../lib/aller";
import { EcranEndurance } from "../vision";

export default function Endurance() {
  const { joueur } = useLocalSearchParams<{ joueur?: string }>();
  return <EcranEndurance seul={joueur} enregistre={() => (joueur ? router.dismissTo(`/joueur/${joueur}?onglet=tests`) : allerOnglet("/joueurs"))} />;
}
