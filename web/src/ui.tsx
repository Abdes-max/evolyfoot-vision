import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { Confiance, TestResume } from "./api";
import { changerLangue, LANGUES, type Langue, langue, pl, REGION, t } from "./langue";

export const nombre = (value: number, digits = 2) =>
  value.toLocaleString(REGION, { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Une vitesse se lit en km/h ; l'API la donne en m/s. */
export const enClair = (value: number, unit: string): [number, string] => (unit === "m/s" ? [value * 3.6, "km/h"] : [value, unit]);
export const kmh = (value: number) => nombre(value * 3.6, 1);

/** Le chiffre principal d'un test, et son détail ; rien tant que l'analyse n'est pas finie. */
export type Resume = { valeur: string; unite: string; detail: string };
export const plotsDeplaces = (nombre: number | null) =>
  nombre === null ? t("plots non contrôlés") : nombre === 0 ? t("aucun plot déplacé") : pl(nombre, "{0} plot déplacé", "{0} plots déplacés");
export function resume(test: TestResume): Resume | null {
  if (test.parcours_s != null) return { valeur: nombre(test.parcours_s), unite: "s", detail: t("pénalités comprises") };
  if (test.temps_total_s != null) return { valeur: nombre(test.temps_total_s), unite: "s", detail: t("demi-tour {0} s", nombre(test.demi_tour_s!)) };
  if (test.slalom_s != null) return { valeur: nombre(test.slalom_s), unite: "s", detail: plotsDeplaces(test.plots_deplaces ?? null) };
  if (test.touches != null) return { valeur: nombre(test.touches, 0), unite: pl(test.touches, "touche", "touches"), detail: t("série de {0}", test.serie_max) };
  if (test.passes != null) return { valeur: nombre(test.passes, 0), unite: pl(test.passes, "passe", "passes"), detail: t("en 30 s") };
  if (test.sprint_moyen_s != null) return { valeur: nombre(test.sprint_moyen_s), unite: "s", detail: t("en moyenne sur 6 sprints") };
  if (test.longueur_cm != null) return { valeur: nombre(test.longueur_cm, 0), unite: "cm", detail: t("en 3 sauts") };
  if (test.hauteur_cm != null) return { valeur: nombre(test.hauteur_cm, 0), unite: "cm", detail: t("en 3 sauts") };
  if (test.navettes != null) return { valeur: nombre(test.navettes, 0), unite: pl(test.navettes, "navette", "navettes"), detail: test.palier ? t("palier {0}", test.palier) : t("premier palier non terminé") };
  if (test.points != null) return { valeur: nombre(test.points, 0), unite: "/ 9", detail: pl(test.tirs_cadres ?? 0, "{0} tir cadré", "{0} tirs cadrés") };
  if (test.vitesse_max_m_s === null || test.temps_15m_s === null) return null;
  return { valeur: kmh(test.vitesse_max_m_s), unite: "km/h", detail: `${nombre(test.temps_15m_s)} s` };
}
/** Dans les listes : rien quand le résultat est sûr. */
export const doute = ({ confiance, valide }: { confiance: Confiance | null; valide?: boolean }) => (valide ? t("validé") : confiance === "a_refaire" ? t("à refaire") : confiance === "a_verifier" ? t("à vérifier") : "");
const ETAPES = { plots: t("Plots à placer"), analyse: t("Analyse en cours"), echec: t("Analyse refusée"), termine: "" };
/** Dans les listes, à droite : le résultat, son détail et s'il faut le contrôler ; sinon, où en est le test. */
export function Resultat({ test }: { test: TestResume }) {
  const chiffre = resume(test);
  const signal = doute(test) && <small className={test.valide ? "progres" : "douteux"}>{doute(test)}</small>;
  if (!chiffre) return signal || <small>{ETAPES[test.etape]}</small>;
  return (
    <span className="resultat">
      <span className="temps">
        {chiffre.valeur} <small>{chiffre.unite}</small>
      </span>
      <small>{chiffre.detail}</small>
      {signal}
    </span>
  );
}
export const date = (iso: string) => new Date(iso).toLocaleDateString(REGION, { day: "numeric", month: "long", year: "numeric" });
export const texteErreur = (error: unknown) => (error instanceof Error ? error.message : t("Une erreur est survenue. Réessaie."));

/** Charge une donnée, et la recharge à la demande. */
export function useData<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const latest = useRef(load);
  latest.current = load;
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await latest.current();
      if (mine === turn.current) setState({ data });
    } catch (error) {
      if (mine === turn.current) setState((before) => ({ ...before, error: texteErreur(error) }));
    }
  }, []);
  useEffect(() => {
    setState({});
    void reload();
    return () => void turn.current++;
  }, [key, reload]);
  return { ...state, reload };
}

/** `fond` : la photo derrière la page, avant la connexion. */
export function Page({ titre, sous, retour, large, logo, fond, children }: { titre: string; sous?: string; retour?: string; large?: boolean; logo?: boolean; fond?: boolean; children: ReactNode }) {
  useEffect(() => {
    document.title = `${titre} · EvolyFoot Vision`;
    window.scrollTo(0, 0);
  }, [titre]);
  return (
    <main className={large ? "large" : fond ? "sur-photo" : undefined}>
      <header>
        {retour && (
          <a className="retour" href={retour}>
            {t("‹ Retour")}
          </a>
        )}
        {logo && <img className="enseigne" src="/logo.png" alt="EvolyFoot Vision" width="88" height="88" />}
        <h1>{titre}</h1>
        {sous && <p className="sous">{sous}</p>}
      </header>
      {children}
    </main>
  );
}

export function Erreur({ texte, reessayer }: { texte: string; reessayer?: () => void }) {
  return (
    <div className="erreur" role="alert">
      <p>{texte}</p>
      {reessayer && <button onClick={reessayer}>{t("Réessayer")}</button>}
    </div>
  );
}

/** Changer de langue recharge la page ; le navigateur prévient s'il reste une vidéo à envoyer. */
export const ChoixLangue = () => (
  <label className="langue">
    {t("Langue")}
    <select value={langue} onChange={(event) => changerLangue(event.target.value as Langue)}>
      {Object.entries(LANGUES).map(([code, nom]) => (
        <option key={code} value={code} lang={code}>
          {nom}
        </option>
      ))}
    </select>
  </label>
);

/** Suppression en deux temps : le premier appui demande confirmation. */
export function Supprimer({ libelle, confirmation, action, children }: { libelle: string; confirmation: string; action: () => Promise<void>; children?: ReactNode }) {
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<string>();
  if (!asked)
    return (
      <button className="discret" onClick={() => setAsked(true)}>
        {libelle}
      </button>
    );
  return (
    <div className="erreur" role="alert">
      <p>{error ?? confirmation}</p>
      {children}
      <div className="rangee">
        <button className="danger" onClick={() => action().catch((reason) => setError(texteErreur(reason)))}>
          {t("Supprimer")}
        </button>
        <button onClick={() => setAsked(false)}>{t("Annuler")}</button>
      </div>
    </div>
  );
}
