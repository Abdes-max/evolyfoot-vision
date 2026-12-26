import { router, useLocalSearchParams } from "expo-router";
import { EcranJoueurs } from "../../vision";

export default function Joueurs() {
  const { nouveau } = useLocalSearchParams<{ nouveau?: string }>();
  return (
    <EcranJoueurs
      key={nouveau}
      ajouter={nouveau === "1"}
      ferme={() => router.setParams({ nouveau: "" })}
      ouvrirJoueur={(id) => router.push(`/joueur/${id}`)}
    />
  );
}
