import { createContext, type ReactNode, useContext, useMemo } from "react";
import { type Api, creerApi } from "./api";

const Contexte = createContext<Api | null>(null);

/** Seul point d'entrée du module : l'application hôte donne l'adresse de l'API et le jeton de l'éducateur. */
export function VisionProvider(props: { url: string; jeton: string | null; surDeconnexion: () => void; children: ReactNode }) {
  const { url, jeton, surDeconnexion, children } = props;
  const api = useMemo(() => creerApi(url, jeton, surDeconnexion), [url, jeton, surDeconnexion]);
  return <Contexte.Provider value={api}>{children}</Contexte.Provider>;
}

/** Change à chaque analyse finie, pour rafraîchir l'écran ouvert. Fourni par `SuiviProvider`. */
export const VersionContexte = createContext(0);

export function useApi(): Api {
  const api = useContext(Contexte);
  if (!api) throw new Error("useApi s'utilise sous VisionProvider");
  return api;
}
