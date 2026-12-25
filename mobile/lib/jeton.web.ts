// Version navigateur, pour les essais : le jeton reste en mémoire et disparaît au rechargement.
let memoire: string | null = null;
export const lireJeton = async () => memoire;
export const garderJeton = async (jeton: string) => void (memoire = jeton);
export const oublierJeton = async () => void (memoire = null);
