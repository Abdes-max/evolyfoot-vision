// Version navigateur, pour les essais.
const CLE = "evolyvision.langue";
export const lireLangue = () => (typeof localStorage === "undefined" ? null : localStorage.getItem(CLE));
export const garderLangue = (langue: string) => localStorage.setItem(CLE, langue);
export const relancer = () => location.reload();
