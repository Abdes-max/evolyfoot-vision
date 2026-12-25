import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { creerApi, VisionProvider } from "../vision";
import { garderJeton, lireJeton, oublierJeton } from "./jeton";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://vision.evolyfoot.com";

type Valeur = { jeton: string | null; chargement: boolean; ouvrir: (jeton: string) => void; fermer: () => void };
const Contexte = createContext<Valeur | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [jeton, setJeton] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const fermer = useCallback(() => {
    setJeton(null);
    void oublierJeton();
  }, []);
  const ouvrir = useCallback((nouveau: string) => {
    setJeton(nouveau);
    void garderJeton(nouveau);
  }, []);

  useEffect(() => {
    lireJeton().then((garde) => {
      setJeton(garde);
      setChargement(false);
      if (!garde) return;
      // Session refusée : retour à la connexion. Sans réseau, elle est gardée.
      creerApi(API_URL, garde, fermer)
        .session()
        .then(
          (session) => session.etat !== "connecte" && fermer(),
          () => undefined,
        );
    });
  }, [fermer]);

  const valeur = useMemo(() => ({ jeton, chargement, ouvrir, fermer }), [jeton, chargement, ouvrir, fermer]);
  return (
    <Contexte.Provider value={valeur}>
      <VisionProvider url={API_URL} jeton={jeton} surDeconnexion={fermer}>
        {children}
      </VisionProvider>
    </Contexte.Provider>
  );
}

export function useSession(): Valeur {
  const valeur = useContext(Contexte);
  if (!valeur) throw new Error("useSession s'utilise sous SessionProvider");
  return valeur;
}
