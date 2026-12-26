import { type FormEvent, useState } from "react";
import { api, CATEGORIES, type Categorie, type TestResume } from "./api";
import { EXERCICES, exercice } from "./exercices";
import { useRafraichir } from "./suivi";
import { date, doute, Erreur, kmh, nombre, Page, resume, Supprimer, texteErreur, useData } from "./ui";
import { REGION, t } from "./langue";
import { FicheProfil } from "./FicheProfil";

export function Joueurs({ ajouter }: { ajouter: boolean }) {
  const { data: joueurs, error, reload } = useData(api.joueurs, "joueurs");
  useRafraichir(reload);
  const [ajout, setAjout] = useState(ajouter);
  return (
    <Page titre={t("Joueurs")} sous={t("Choisis un joueur pour voir son profil, ses notes et ses tests.")}>
      {error && <Erreur texte={error} reessayer={reload} />}
      {joueurs?.length === 0 && !ajout && <p className="vide">{t("Aucun joueur pour l'instant. Ajoute le premier pour commencer.")}</p>}
      {joueurs && joueurs.length > 0 && (
        <ul className="liste">
          {joueurs.map((joueur) => (
            <li key={joueur.id}>
              <a href={`#/joueur/${joueur.id}`}>
                <span>
                  <strong>{joueur.surnom}</strong>
                  <small>
                    {CATEGORIES[joueur.categorie]}
                    {joueur.dernier_test && t(", testé le {0}", date(joueur.dernier_test.cree_le))}
                  </small>
                </span>
                {joueur.dernier_test && resume(joueur.dernier_test) ? (
                  <span className="temps">
                    {resume(joueur.dernier_test)?.valeur}
                    <small> {resume(joueur.dernier_test)?.unite} ({resume(joueur.dernier_test)?.detail})</small>
                  </span>
                ) : (
                  <small>{joueur.dernier_test ? doute(joueur.dernier_test.confiance) : t("Pas encore testé")}</small>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
      {joueurs && (ajout ? <NouveauJoueur annuler={() => setAjout(false)} /> : (
        <button className="principal" onClick={() => setAjout(true)}>
          {t("Ajouter un joueur")}
        </button>
      ))}
    </Page>
  );
}

function NouveauJoueur({ annuler }: { annuler: () => void }) {
  const [surnom, setSurnom] = useState("");
  const [categorie, setCategorie] = useState<Categorie>("u10");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      location.hash = `#/joueur/${(await api.ajouterJoueur(surnom, categorie)).id}`;
    } catch (reason) {
      setError(texteErreur(reason));
      setBusy(false);
    }
  }
  return (
    <form className="carte" onSubmit={submit}>
      <h2>{t("Nouveau joueur")}</h2>
      <label>
        {t("Surnom")}
        <input value={surnom} onChange={(e) => setSurnom(e.target.value)} maxLength={30} required autoFocus autoComplete="off" />
        <small>{t("Un surnom suffit, pas de nom de famille. Pour un enfant, il faut l'accord des parents avant de filmer.")}</small>
      </label>
      <fieldset>
        <legend>{t("Catégorie")}</legend>
        {(Object.keys(CATEGORIES) as Categorie[]).map((key) => (
          <label key={key} className="choix">
            <input type="radio" name="categorie" checked={categorie === key} onChange={() => setCategorie(key)} />
            {CATEGORIES[key]}
          </label>
        ))}
      </fieldset>
      {error && <Erreur texte={error} />}
      <div className="rangee">
        <button className="principal" disabled={busy || !surnom.trim()}>
          {t("Ajouter")}
        </button>
        <button type="button" onClick={annuler}>
          {t("Annuler")}
        </button>
      </div>
    </form>
  );
}

const ETAPES = { plots: t("Plots à placer"), analyse: t("Analyse en cours"), echec: t("Analyse refusée"), termine: "" };

export function PageJoueur({ id }: { id: string }) {
  const { data: joueur, error, reload } = useData(() => api.joueur(id), id);
  useRafraichir(reload);
  if (!joueur) return <Page titre={t("Joueur")} retour="#/joueurs">{error && <Erreur texte={error} reessayer={reload} />}</Page>;
  const fiables = EXERCICES.map(({ id }) => joueur.tests.filter((test) => test.fiable && test.exercice === id));
  return (
    <Page titre={joueur.surnom} sous={CATEGORIES[joueur.categorie]} retour="#/joueurs">
      <a className="bouton principal" href={`#/joueur/${id}/filmer`}>
        {t("Filmer un test")}
      </a>
      {joueur.profil && <FicheProfil profil={joueur.profil} tests={joueur.tests} joueurId={id} />}
      {fiables.map((tests) => tests.length > 1 && <Progression key={tests[0].exercice} tests={tests} />)}
      {joueur.tests.length === 0 ? (
        <p className="vide">{t("Aucun test. Le premier servira de point de départ.")}</p>
      ) : (
        <section>
          <h2>{t("Tests")}</h2>
          <ul className="liste">
            {[...joueur.tests].reverse().map((test) => (
              <li key={test.id}>
                <a href={`#/test/${test.id}`}>
                  <span>
                    <strong>{exercice(test.exercice).nom}</strong>
                    <small>{date(test.cree_le)}</small>
                  </span>
                  {!resume(test) ? (
                    <small>{ETAPES[test.etape]}</small>
                  ) : (
                    <span className="temps">
                      {doute(test.confiance) && <small className="douteux">{doute(test.confiance)} </small>}
                      {resume(test)!.valeur}
                      <small> {resume(test)!.unite} ({resume(test)!.detail})</small>
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Supprimer
        libelle={t("Supprimer ce joueur")}
        confirmation={t("Supprimer {0}, ses tests et ses vidéos ? C'est définitif.", joueur.surnom)}
        action={async () => {
          await api.supprimerJoueur(id);
          location.hash = "#/joueurs";
        }}
      />
    </Page>
  );
}

/** Ce que suit la progression de chaque exercice. Une vitesse et un nombre doivent monter, un temps descendre. */
const SUIVIS: Record<string, string> = { sprint: t("Entre parenthèses, le temps à 15 m"), slalom: t("Temps du slalom"), "aller-retour": t("Temps total"), jonglage: t("Touches en 30 s"), passes: t("Passes en 30 s"), "tir-fort": t("Points sur 9"), "tir-faible": t("Points sur 9"), "tir-conduite": t("Points sur 9"), parcours: t("Temps avec pénalités") };

/** Derniers tests fiables d'un exercice. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const sprint = tests[0].exercice === "sprint";
  const monte = sprint || ["jonglage", "passes", "tir-fort", "tir-faible", "tir-conduite"].includes(tests[0].exercice);
  const valeur = (test: TestResume) => (sprint ? test.vitesse_max_m_s! : (test.parcours_s ?? test.temps_total_s ?? test.slalom_s ?? test.touches ?? test.passes ?? test.points)!);
  const record = monte ? Math.max(...tests.map(valeur)) : Math.min(...tests.map(valeur));
  const part = (test: TestResume) => (monte ? (record ? valeur(test) / record : 0) : record / valeur(test));
  return (
    <section className="carte">
      <h2>{sprint ? t("Vitesse maximale") : exercice(tests[0].exercice).nom}</h2>
      <ol className="progression">
        {recents.map((test) => (
          <li key={test.id}>
            <small>{new Date(test.cree_le).toLocaleDateString(REGION, { day: "numeric", month: "short" })}</small>
            <span className="piste">
              <span className={part(test) === 1 ? "barre record" : "barre"} style={{ width: `${part(test) * 100}%` }} />
            </span>
            <strong>
              {resume(test)!.valeur} {resume(test)!.unite} <small>({resume(test)!.detail})</small>
            </strong>
          </li>
        ))}
      </ol>
      <p className="note">
        {t("{0}. Record : {1}.", SUIVIS[tests[0].exercice], sprint ? `${kmh(record)} km/h` : monte ? record : `${nombre(record)} s`)}
      </p>
    </section>
  );
}
