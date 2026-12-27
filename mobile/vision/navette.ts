import { useCallback, useEffect, useRef, useState } from "react";

// Fichier identique dans web/src et mobile/vision. Même table que `endurance.py` : 8,5 km/h, puis 0,5 km/h de plus par minute.
export const PALIERS = Array.from({ length: 20 }, (_, rang) => {
  const vitesse = 8.5 + rang / 2;
  return { palier: rang + 1, vitesse, navettes: Math.floor((vitesse * 1000) / 60 / 20 + 0.5), duree: 72 / vitesse };
});
/** Instant de chaque bip, en secondes après le départ : TEMPS[n] termine la navette n. */
const TEMPS = PALIERS.flatMap(({ navettes, duree }) => Array<number>(navettes).fill(duree)).reduce<number[]>((temps, duree) => [...temps, temps.at(-1)! + duree], [0]);
const FIN = TEMPS.length - 1;
const DEBUTS = PALIERS.map((_, rang) => PALIERS.slice(0, rang).reduce((total, { navettes }) => total + navettes, 0));
const ATTENTE = 5; // secondes entre le bouton et le départ
const RETARD = 1500; // au-delà, l'application a été mise en veille : l'allure n'est plus la bonne

/** Palier en cours après `faites` navettes, et navettes déjà faites dans ce palier. */
export function situation(faites: number) {
  const rang = DEBUTS.filter((debut) => debut <= Math.max(0, faites)).length - 1;
  return { ...PALIERS[rang], dansPalier: Math.max(0, faites) - DEBUTS[rang] };
}
/** Dernier palier terminé en entier. */
export const palierFini = (faites: number) => PALIERS.filter((_, rang) => DEBUTS[rang] + PALIERS[rang].navettes <= faites).length;

export const nouvelleSeance = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

/** Les bips du test. `sonner(true)` : départ ou nouveau palier. `faites` vaut -1 avant le départ. */
export function useBips(sonner: (palier: boolean) => void) {
  const [etat, setEtat] = useState<"arret" | "marche" | "veille">("arret");
  const [faites, setFaites] = useState(-1);
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const son = useRef(sonner);
  useEffect(() => {
    son.current = sonner;
  });
  const arreter = useCallback(() => {
    clearTimeout(minuteur.current);
    setEtat("arret");
  }, []);
  const demarrer = useCallback(() => {
    clearTimeout(minuteur.current);
    const depart = Date.now() + ATTENTE * 1000;
    setFaites(-1);
    setEtat("marche");
    const programmer = (rang: number) => {
      // Chaque bip est compté depuis le départ : les retards ne s'ajoutent pas.
      const prevu = depart + TEMPS[rang] * 1000;
      minuteur.current = setTimeout(() => {
        if (Date.now() - prevu > RETARD) return setEtat("veille");
        son.current(DEBUTS.includes(rang));
        setFaites(rang);
        if (rang < FIN) programmer(rang + 1);
        else setEtat("arret");
      }, prevu - Date.now());
    };
    programmer(0);
  }, []);
  useEffect(() => () => clearTimeout(minuteur.current), []);
  return { etat, faites, demarrer, arreter, fini: faites === FIN };
}
