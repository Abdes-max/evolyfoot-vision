import { router, useLocalSearchParams } from "expo-router";
import { allerOnglet } from "../../lib/aller";
import { EcranEquipe } from "../../vision";

export default function Equipe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EcranEquipe key={id} id={id} garde={() => allerOnglet("/joueurs")} supprime={() => router.dismissTo("/equipes")} />;
}
