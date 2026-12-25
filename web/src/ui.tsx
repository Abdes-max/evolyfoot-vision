import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { TestResume } from "./api";

export const nombre = (value: number, digits = 2) =>
  value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Une vitesse se lit en km/h ; l'API la donne en m/s. */
export const enClair = (value: number, unit: string): [number, string] => (unit === "m/s" ? [value * 3.6, "km/h"] : [value, unit]);
export const kmh = (value: number) => nombre(value * 3.6, 1);

/** Le chiffre principal d'un test, et son détail ; rien tant que l'analyse n'est pas finie. */
export type Resume = { valeur: string; unite: string; detail: string };
export const plotsDeplaces = (nombre: number | null) =>
  nombre === null ? "plots non contrôlés" : nombre === 0 ? "aucun plot déplacé" : nombre === 1 ? "1 plot déplacé" : `${nombre} plots déplacés`;
export function resume(test: TestResume): Resume | null {
  if (test.temps_total_s != null) return { valeur: nombre(test.temps_total_s), unite: "s", detail: `demi-tour ${nombre(test.demi_tour_s!)} s` };
  if (test.slalom_s != null) return { valeur: nombre(test.slalom_s), unite: "s", detail: plotsDeplaces(test.plots_deplaces ?? null) };
  if (test.touches != null) return { valeur: nombre(test.touches, 0), unite: test.touches > 1 ? "touches" : "touche", detail: `série de ${test.serie_max}` };
  if (test.passes != null) return { valeur: nombre(test.passes, 0), unite: test.passes > 1 ? "passes" : "passe", detail: "en 30 s" };
  if (test.vitesse_max_m_s === null || test.temps_15m_s === null) return null;
  return { valeur: kmh(test.vitesse_max_m_s), unite: "km/h", detail: `${nombre(test.temps_15m_s)} s` };
}
export const date = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
export const texteErreur = (error: unknown) => (error instanceof Error ? error.message : "Une erreur est survenue. Réessaie.");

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

export function Page({ titre, sous, retour, large, children }: { titre: string; sous?: string; retour?: string; large?: boolean; children: ReactNode }) {
  useEffect(() => {
    document.title = `${titre} · EvolyFoot Vision`;
    window.scrollTo(0, 0);
  }, [titre]);
  return (
    <main className={large ? "large" : undefined}>
      <header>
        {retour && (
          <a className="retour" href={retour}>
            ‹ Retour
          </a>
        )}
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
      {reessayer && <button onClick={reessayer}>Réessayer</button>}
    </div>
  );
}

/** Suppression en deux temps : le premier appui demande confirmation. */
export function Supprimer({ libelle, confirmation, action }: { libelle: string; confirmation: string; action: () => Promise<void> }) {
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
      <div className="rangee">
        <button className="danger" onClick={() => action().catch((reason) => setError(texteErreur(reason)))}>
          Supprimer
        </button>
        <button onClick={() => setAsked(false)}>Annuler</button>
      </div>
    </div>
  );
}
