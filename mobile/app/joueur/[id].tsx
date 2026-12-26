import { router, useLocalSearchParams } from "expo-router";
import { EcranJoueur } from "../../vision";
import { allerOnglet } from "../../lib/aller";

export default function Joueur() {
  const { id, onglet } = useLocalSearchParams<{ id: string; onglet?: string }>();
  return (
    <EcranJoueur
      id={id}
      onglet={onglet}
      changerOnglet={(choisi) => router.setParams({ onglet: choisi })}
      filmer={() => router.push(`/exercices/${id}`)}
      tester={(exercice) => router.push(`/passage/${id}?exercice=${exercice}`)}
      ouvrirTest={(test) => router.push(`/test/${test}`)}
      supprime={() => allerOnglet("/joueurs")}
    />
  );
}
