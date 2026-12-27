import { useEffect, useRef, useState } from "react";
import { api, CATEGORIES } from "./api";
import { ChoixEquipe, useGroupe } from "./Equipes";
import { exercice } from "./exercices";
import { nouvelleSeance, palierFini, situation, useBips } from "./navette";
import { Erreur, nombre, Page, texteErreur } from "./ui";
import { pl, t } from "./langue";

/** Sons préparés au premier appui : un téléphone refuse un son qui n'a pas été demandé. */
function useSons() {
  const sons = useRef<{ contexte: AudioContext; navette: AudioBuffer; palier: AudioBuffer }>(undefined);
  useEffect(() => () => void sons.current?.contexte.close(), []);
  async function preparer() {
    if (!sons.current) {
      const contexte = new AudioContext();
      const lire = async (nom: string) => contexte.decodeAudioData(await (await fetch(`/${nom}.wav`)).arrayBuffer());
      sons.current = { contexte, navette: await lire("navette"), palier: await lire("palier") };
    }
    await sons.current.contexte.resume();
  }
  function sonner(palier: boolean) {
    if (!sons.current) return;
    const { contexte, ...choix } = sons.current;
    const source = contexte.createBufferSource();
    source.buffer = palier ? choix.palier : choix.navette;
    source.connect(contexte.destination);
    source.start();
  }
  return { preparer, sonner };
}

/** L'écran reste allumé pendant le test, quand le navigateur le permet. */
function useEcranAllume(actif: boolean) {
  useEffect(() => {
    if (!actif) return;
    let verrou: WakeLockSentinel | undefined;
    let quitte = false;
    navigator.wakeLock?.request("screen").then((obtenu) => (quitte ? void obtenu.release() : (verrou = obtenu)), () => undefined);
    const retenir = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", retenir);
    // Le bouton « retour » du téléphone ne fait pas perdre le test.
    const page = location.href;
    const rester = () => void (location.href === page && history.pushState(null, "", page));
    rester();
    addEventListener("popstate", rester);
    return () => {
      quitte = true;
      void verrou?.release();
      removeEventListener("beforeunload", retenir);
      removeEventListener("popstate", rester);
    };
  }, [actif]);
}

/** Navettes de 20 m pour un groupe. `seul` : le joueur depuis la fiche duquel le test est lancé. */
export function Endurance({ seul }: { seul?: string }) {
  const { tous, equipes, effectif, equipe, error, reload, ...filtre } = useGroupe();
  const [absents, setAbsents] = useState(new Set<string>());
  const [arrets, setArrets] = useState<Record<string, number>>({});
  const [phase, setPhase] = useState<"choix" | "course" | "fin">("choix");
  const [seance, setSeance] = useState("");
  const [refus, setRefus] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const { preparer, sonner } = useSons();
  const { etat, faites, demarrer, arreter, fini } = useBips(sonner);
  useEcranAllume(phase !== "choix");

  const groupe = seul ? tous?.filter(({ id }) => id === seul) : effectif;
  const possibles = groupe?.filter(({ categorie }) => categorie !== "u8") ?? [];
  const partants = possibles.filter(({ id }) => !absents.has(id));
  const enCourse = partants.filter(({ id }) => !(id in arrets));
  const nom = exercice("endurance").nom;

  function terminer() {
    arreter();
    // Arrêt décidé par l'éducateur : ceux qui couraient encore gardent les navettes déjà faites.
    if (etat !== "veille") setArrets({ ...Object.fromEntries(enCourse.map(({ id }) => [id, Math.max(0, faites)])), ...arrets });
    setPhase("fin");
  }
  async function lancer() {
    setRefus(undefined);
    try {
      await preparer();
    } catch {
      return setRefus(t("Le son n'a pas pu être lancé. Réessaie."));
    }
    setArrets({});
    setSeance(nouvelleSeance());
    setPhase("course");
    demarrer();
  }
  async function enregistrer() {
    setOccupe(true);
    setRefus(undefined);
    try {
      await api.endurance(seance, partants.filter(({ id }) => arrets[id] > 0).map(({ id }) => ({ joueur_id: id, navettes: arrets[id] })));
      location.hash = seul ? `#/joueur/${seul}/tests` : "#/joueurs";
    } catch (reason) {
      setRefus(texteErreur(reason));
      setOccupe(false);
    }
  }

  if (phase === "course") {
    const { palier, vitesse, navettes, dansPalier } = situation(faites);
    return (
      <Page titre={nom}>
        <section className="course sans-menu" role="status">
          <p className="chrono">
            {faites < 0 ? t("Prêts") : faites}
            {faites >= 0 && <small> {pl(faites, "navette", "navettes")}</small>}
          </p>
          <p>{faites < 0 ? t("Départ au premier bip.") : t("Palier {0} à {1} km/h, navette {2} sur {3}", palier, nombre(vitesse, 1), Math.min(dansPalier + 1, navettes), navettes)}</p>
        </section>
        {etat === "veille" && <Erreur texte={t("Les bips se sont arrêtés : le téléphone s'est mis en veille ou a changé d'application. Seuls les joueurs déjà arrêtés ont un résultat.")} />}
        <section className="carte">
          <h2>{pl(enCourse.length, "{0} joueur en course", "{0} joueurs en course")}</h2>
          <p className="note">{t("Touche un joueur dès qu'il s'arrête, ou qu'il manque la ligne deux fois de suite. Touche-le encore pour corriger.")}</p>
          <div className="coureurs">
            {partants.map(({ id, surnom }) => (
              <button key={id} aria-pressed={id in arrets} disabled={faites < 0 || etat === "veille"} onClick={() => {
                const suite = { ...arrets };
                if (id in suite) delete suite[id];
                else suite[id] = faites;
                setArrets(suite);
              }}>
                <strong>{surnom}</strong>
                <small>{id in arrets ? pl(arrets[id], "{0} navette", "{0} navettes") : t("en course")}</small>
              </button>
            ))}
          </div>
        </section>
        <button className={enCourse.length && etat === "marche" && !fini ? undefined : "principal"} onClick={terminer}>
          {enCourse.length && etat === "marche" ? t("Arrêter pour tous") : t("Voir les résultats")}
        </button>
      </Page>
    );
  }

  if (phase === "fin") {
    const classes = partants.filter(({ id }) => arrets[id] > 0).sort((un, autre) => arrets[autre.id] - arrets[un.id]);
    return (
      <Page titre={nom} sous={t("Résultats à enregistrer")}>
        <span className="sans-menu" hidden />
        {refus && <Erreur texte={refus} />}
        {classes.length ? (
          <ul className="liste resultats">
            {classes.map(({ id, surnom }) => (
              <li key={id}>
                <div>
                  <strong>{surnom}</strong>
                  <small>{pl(arrets[id], "{0} navette", "{0} navettes")}, {palierFini(arrets[id]) ? t("palier {0}", palierFini(arrets[id])) : t("premier palier non terminé")}</small>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="vide">{t("Aucun résultat à enregistrer.")}</p>
        )}
        {classes.length > 0 && (
          <button className="principal" disabled={occupe} onClick={enregistrer}>
            {t("Enregistrer")}
          </button>
        )}
        <button disabled={occupe} onClick={() => setPhase("choix")}>
          {t("Recommencer sans enregistrer")}
        </button>
      </Page>
    );
  }

  return (
    <Page titre={nom} sous={t("Qui court ?")} retour={seul ? `#/joueur/${seul}/filmer` : "#/exercices/endurance"}>
      {(refus ?? error) && <Erreur texte={(refus ?? error)!} reessayer={refus ? undefined : reload} />}
      {!seul && <ChoixEquipe equipes={equipes} {...filtre} />}
      {groupe && possibles.length === 0 && <p className="vide">{t("Aucun joueur à partir de U10-U11 : avant cet âge, ce test est trop exigeant.")}</p>}
      {possibles.length > 0 && (
        <section className="carte">
          <fieldset className="effectif">
            {possibles.map(({ id, surnom, categorie }) => (
              <label key={id} className="choix">
                <input type="checkbox" checked={!absents.has(id)} onChange={(e) => {
                  const suite = new Set(absents);
                  if (e.target.checked) suite.delete(id);
                  else suite.add(id);
                  setAbsents(suite);
                }} />
                <span>
                  {surnom}
                  <small>{CATEGORIES[categorie]}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {possibles.length < (groupe?.length ?? 0) && <p className="note">{t("Les U8-U9 ne sont pas proposés : ce test est trop exigeant à leur âge.")}</p>}
        </section>
      )}
      <button onClick={() => preparer().then(() => sonner(true), () => setRefus(t("Le son n'a pas pu être lancé. Réessaie.")))}>{t("Essayer le son")}</button>
      <button className="principal" disabled={!partants.length} onClick={lancer}>
        {t("Démarrer les bips")}
      </button>
      <p className="note">{t("Le premier bip part 5 s après. Garde l'écran allumé et cette page ouverte jusqu'à la fin.")}</p>
    </Page>
  );
}
