import { router, useLocalSearchParams } from "expo-router";
import { EcranJoueur } from "../../vision";

export default function Joueur() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <EcranJoueur
      id={id}
      filmer={() => router.push(`/exercices/${id}`)}
      ouvrirTest={(test) => router.push(`/test/${test}`)}
      supprime={() => router.dismissTo("/joueurs")}
    />
  );
}
