import { useEffect, useRef, useState } from "react";
import type { Passage } from "./api";
import { useApi } from "./contexte";
import { envoyerVideo, supprimerFichier } from "./envoi";
import { texteErreur } from "./ui";

/** Envoi d'une vidéo : la copie locale est supprimée une fois reçue par le serveur, gardée en cas d'échec pour réessayer. */
export function useEnvoi(passage: Passage, fini: (testId: string) => void) {
  const api = useApi();
  const [part, setPart] = useState<number>();
  const [erreur, setErreur] = useState<string>();
  const envoi = useRef<ReturnType<typeof envoyerVideo>>(undefined);
  const parti = useRef(false);
  useEffect(() => {
    parti.current = false;
    return () => {
      parti.current = true;
      envoi.current?.annuler();
    };
  }, []);

  async function envoyer(uri: string) {
    setErreur(undefined);
    setPart(0);
    try {
      envoi.current = envoyerVideo(api, passage, uri, (valeur) => !parti.current && setPart(valeur));
      const test = await envoi.current.fini;
      supprimerFichier(uri);
      if (!parti.current) fini(test.id);
    } catch (raison) {
      if (parti.current) return;
      setErreur(texteErreur(raison));
      setPart(undefined);
    } finally {
      envoi.current = undefined;
    }
  }
  return { part, erreur, envoyer, effacerErreur: () => setErreur(undefined) };
}
