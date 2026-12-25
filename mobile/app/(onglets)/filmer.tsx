import { router } from "expo-router";
import { EcranFilmer } from "../../vision";

export default function Filmer() {
  return <EcranFilmer match choisir={(exercice) => router.push(`/filmer/${exercice}`)} />;
}
