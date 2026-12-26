import { reloadAppAsync } from "expo";
import * as SecureStore from "expo-secure-store";

const CLE = "evolyfoot-vision.langue";

// Lecture immédiate : les textes sont choisis avant le premier écran.
export function lireLangue(): string | null {
  try {
    return SecureStore.getItem(CLE);
  } catch {
    return null;
  }
}
export function garderLangue(langue: string) {
  try {
    SecureStore.setItem(CLE, langue);
  } catch {
    // Trousseau en panne : l'application reprend la langue du téléphone.
  }
}
export const relancer = () => void reloadAppAsync();
