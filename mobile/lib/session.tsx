import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { creerApi, VisionProvider } from "../vision";
import { garderJeton, lireJeton, oublierJeton } from "./jeton";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://vision.evolyfoot.com";

type Valeur = { jeton: string | null; chargement: boolean; /** `rester` à faux : le jeton n'est pas gardé sur le téléphone, fermer l'application déconnecte. */
  ouvrir: (jeton: string, rester?: boolean) => void; fermer: () => void; photo: string | null; setPhoto: (photo: string | null) => void };
const Contexte = createContext<Valeur | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [jeton, setJeton] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const garde = useRef(true);
  const [photo, setPhoto] = useState<string | null>(null);
  const fermer = useCallback(() => {
    setJeton(null);
    setPhoto(null);
    void oublierJeton();
  }, []);
  const ouvrir = useCallback((nouveau: string, rester = garde.current) => {
    garde.current = rester;
    setJeton(nouveau);
    void (rester ? garderJeton(nouveau) : oublierJeton());
  }, []);

  useEffect(() => {
    lireJeton().then((ancien) => {
      setJeton(ancien);
      setChargement(false);
    });
  }, []);

  useEffect(() => {
    if (!jeton) return;
    let actuel = true;
    // Session refusée : retour à la connexion. Sans réseau, elle est gardée.
    creerApi(API_URL, jeton, fermer)
      .session()
      .then(
        (session) => {
          if (!actuel) return;
          if (session.etat === "connecte") setPhoto(session.photo);
          else fermer();
        },
        () => undefined,
      );
    return () => {
      actuel = false;
    };
  }, [jeton, fermer]);

  const valeur = useMemo(() => ({ jeton, chargement, ouvrir, fermer, photo, setPhoto }), [jeton, chargement, ouvrir, fermer, photo]);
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
