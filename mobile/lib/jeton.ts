import * as SecureStore from "expo-secure-store";

const CLE = "evolyfoot-vision.jeton";

// Trousseau du téléphone : le jeton donne accès au compte. S'il est en panne, la session reste en mémoire.
export const lireJeton = () => SecureStore.getItemAsync(CLE).catch(() => null);
export const garderJeton = (jeton: string) => SecureStore.setItemAsync(CLE, jeton).catch(() => undefined);
export const oublierJeton = () => SecureStore.deleteItemAsync(CLE).catch(() => undefined);
