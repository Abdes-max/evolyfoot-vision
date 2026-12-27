import { router } from "expo-router";
import { EcranEquipes } from "../../vision";

export default function Equipes() {
  return <EcranEquipes ouvrir={(id) => router.push(`/equipes/${id}`)} />;
}
