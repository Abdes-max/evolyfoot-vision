import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, type Confiance, envoyerVideo, HORS_LIGNE } from "./api";
import { exercice as trouver } from "./exercices";
import { nombre, texteErreur } from "./ui";
import { enPhrase, t } from "./langue";

/** Une vidéo confiée au suivi : l'envoi continue quand on change de page. */
type Envoi = { cle: number; joueurId: string; joueur: string; exercice: string; video: File; part?: number; erreur?: string };
/** Vert : résultat prêt. Gris : en attente. Orange : à regarder. Rouge : à refaire ou refusé. */
type Genre = "bon" | "attente" | "attention" | "erreur";
type Avis = { cle: number; genre: Genre; texte: string; test?: string };
const FINS: Record<Confiance, [Genre, string]> = { sur: ["bon", t("résultat prêt.")], a_verifier: ["attention", t("résultat à vérifier.")], a_refaire: ["erreur", t("passage à refaire.")] };
type Suivi = {
  envoyer: (envoi: Pick<Envoi, "joueurId" | "joueur" | "exercice" | "video">) => void;
  /** À appeler quand une analyse vient d'être lancée : son résultat sera annoncé. */
  suivre: (testId: string) => void;
  /** Change à chaque analyse finie, pour rafraîchir la page ouverte. */
  version: number;
};
const Contexte = createContext<Suivi>({ envoyer: () => undefined, suivre: () => undefined, version: 0 });
export const useSuivi = () => useContext(Contexte);
/** Recharge la page ouverte quand une analyse se termine. */
export function useRafraichir(recharger: () => Promise<void>) {
  const { version } = useSuivi();
  useEffect(() => {
    if (version) void recharger();
  }, [version, recharger]);
}

const PAUSE_MS = 4000;
const LECTURE_MS = 10000;
let compteur = 0;

/** Envois et analyses en cours, et leur annonce en bas de l'écran. `testOuvert` : ce test montre déjà son résultat. */
export function SuiviProvider({ testOuvert, children }: { testOuvert?: string; children: ReactNode }) {
  const [envois, setEnvois] = useState<Envoi[]>([]);
  const [avis, setAvis] = useState<Avis[]>([]);
  const [version, setVersion] = useState(0);
  const ouvert = useRef(testOuvert);
  ouvert.current = testOuvert;
  const attendus = useRef(new Set<string>());
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const taches = useRef(new Map<number, () => void>());
  const file = useRef(Promise.resolve());
  const vivant = useRef(true);

  const annoncer = useCallback((genre: Genre, texte: string, test?: string) => {
    if (vivant.current) setAvis((avant) => [...avant, { cle: ++compteur, genre, texte, test }]);
  }, []);

  const relever = useCallback(async () => {
    clearTimeout(minuteur.current);
    try {
      const encore = new Set(await api.analyses());
      for (const id of [...attendus.current].filter((id) => !encore.has(id))) {
        attendus.current.delete(id);
        const test = await api.test(id).catch((raison) => {
          if (raison instanceof Error && raison.message === HORS_LIGNE) attendus.current.add(id);
          return null; // supprimé entre-temps
        });
        if (!vivant.current) return;
        setVersion((n) => n + 1);
        if (!test || test.id === ouvert.current) continue;
        const [genre, fin]: [Genre, string] =
          test.etape === "termine" ? FINS[test.confiance ?? "sur"] : test.etape === "plots" ? ["attention", t("plots à placer.")] : ["erreur", t("analyse refusée.")];
        annoncer(genre, `${test.joueur}, ${enPhrase(trouver(test.exercice).nom)} : ${fin}`, id);
      }
      for (const id of encore) attendus.current.add(id);
    } catch {
      // Hors ligne : nouvel essai au tour suivant.
    }
    clearTimeout(minuteur.current);
    if (vivant.current && attendus.current.size) minuteur.current = setTimeout(relever, PAUSE_MS);
  }, [annoncer]);

  useEffect(() => {
    vivant.current = true;
    const enCours = taches.current;
    void relever(); // analyses lancées avant, ou depuis un autre appareil
    return () => {
      vivant.current = false;
      clearTimeout(minuteur.current);
      for (const annuler of enCours.values()) annuler();
    };
  }, [relever]);

  const suivre = useCallback(
    (id: string) => {
      attendus.current.add(id);
      clearTimeout(minuteur.current);
      minuteur.current = setTimeout(relever, PAUSE_MS);
    },
    [relever],
  );

  const lancer = useCallback(
    (envoi: Envoi) => {
      const changer = (suite: Partial<Envoi>) => vivant.current && setEnvois((avant) => avant.map((autre) => (autre.cle === envoi.cle ? { ...autre, ...suite } : autre)));
      let annule = false;
      taches.current.set(envoi.cle, () => (annule = true));
      // Un envoi à la fois : le réseau du terrain est souvent lent.
      file.current = file.current.then(async () => {
        if (annule || !vivant.current) return;
        try {
          changer({ part: 0 });
          const tache = envoyerVideo(envoi.joueurId, envoi.exercice, envoi.video, (part) => changer({ part }));
          taches.current.set(envoi.cle, tache.annuler);
          const test = await tache.fini;
          taches.current.delete(envoi.cle);
          setEnvois((avant) => avant.filter(({ cle }) => cle !== envoi.cle));
          suivre(test.id);
          setVersion((n) => n + 1);
          annoncer("attente", t("{0} : vidéo envoyée. Continue, on te prévient quand l'analyse est prête.", envoi.joueur));
        } catch (raison) {
          changer({ part: undefined, erreur: texteErreur(raison) });
        }
      });
    },
    [annoncer, suivre],
  );

  const envoyer = useCallback<Suivi["envoyer"]>(
    (demande) => {
      const envoi = { ...demande, cle: ++compteur };
      setEnvois((avant) => [...avant, envoi]);
      lancer(envoi);
    },
    [lancer],
  );
  const reessayer = (envoi: Envoi) => {
    setEnvois((avant) => avant.map((autre) => (autre.cle === envoi.cle ? { ...autre, erreur: undefined } : autre)));
    lancer(envoi);
  };
  const abandonner = (envoi: Envoi) => {
    taches.current.get(envoi.cle)?.();
    taches.current.delete(envoi.cle);
    setEnvois((avant) => avant.filter(({ cle }) => cle !== envoi.cle));
  };

  // Fermer la page perdrait les vidéos pas encore envoyées.
  const reste = envois.length > 0;
  useEffect(() => {
    if (!reste) return;
    const retenir = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", retenir);
    return () => removeEventListener("beforeunload", retenir);
  }, [reste]);

  const premier = avis[0];
  const fermer = useCallback(() => setAvis((avant) => avant.slice(1)), []);
  useEffect(() => {
    if (!premier) return;
    const fin = setTimeout(fermer, LECTURE_MS);
    return () => clearTimeout(fin);
  }, [premier, fermer]);

  const enEchec = envois.find(({ erreur }) => erreur);
  const enCours = envois.find(({ part }) => part !== undefined);
  const valeur = useMemo(() => ({ envoyer, suivre, version }), [envoyer, suivre, version]);
  return (
    <Contexte.Provider value={valeur}>
      {children}
      <div className="annonces">
        <div role="status">
          {premier && (
            <div className={`annonce ${premier.genre}`} key={premier.cle}>
              <p>{premier.texte}</p>
              {premier.test && <a href={`#/test/${premier.test}`} onClick={fermer}>{t("Voir")}</a>}
              <button onClick={fermer} aria-label={t("Fermer le message")}>×</button>
            </div>
          )}
        </div>
        {enEchec && (
          <div className="annonce erreur-envoi" role="alert">
            <p>
              {t("{0} : vidéo non envoyée. {1}", enEchec.joueur, enEchec.erreur)}
            </p>
            <button onClick={() => reessayer(enEchec)}>{t("Réessayer")}</button>
            <button onClick={() => abandonner(enEchec)}>{t("Abandonner")}</button>
          </div>
        )}
        {enCours && (
          <div className="annonce attente">
            <p>
              {enCours.part! < 1 ? t("{0} : envoi {1} %", enCours.joueur, nombre(enCours.part! * 100, 0)) : t("{0} : lecture de la vidéo…", enCours.joueur)}
              {envois.length > 1 && t(", {0} vidéos à envoyer", envois.length)}
              <progress value={enCours.part} />
            </p>
            <button onClick={() => abandonner(enCours)}>{t("Annuler")}</button>
          </div>
        )}
      </div>
    </Contexte.Provider>
  );
}
