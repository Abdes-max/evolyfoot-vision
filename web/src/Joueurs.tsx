import { type FormEvent, useState } from "react";
import { api, CATEGORIES, type Categorie, type TestResume } from "./api";
import { EXERCICES, exercice } from "./exercices";
import { date, Erreur, kmh, nombre, Page, resume, Supprimer, texteErreur, useData } from "./ui";

export function Joueurs({ ajouter }: { ajouter: boolean }) {
  const { data: joueurs, error, reload } = useData(api.joueurs, "joueurs");
  const [ajout, setAjout] = useState(ajouter);
  return (
    <Page titre="Joueurs" sous="Choisis un joueur pour voir ses tests ou en filmer un.">
      {error && <Erreur texte={error} reessayer={reload} />}
      {joueurs?.length === 0 && !ajout && <p className="vide">Aucun joueur pour l'instant. Ajoute le premier pour commencer.</p>}
      {joueurs && joueurs.length > 0 && (
        <ul className="liste">
          {joueurs.map((joueur) => (
            <li key={joueur.id}>
              <a href={`#/joueur/${joueur.id}`}>
                <span>
                  <strong>{joueur.surnom}</strong>
                  <small>
                    {CATEGORIES[joueur.categorie]}
                    {joueur.dernier_test && `, testé le ${date(joueur.dernier_test.cree_le)}`}
                  </small>
                </span>
                {joueur.dernier_test ? (
                  <span className="temps">
                    {resume(joueur.dernier_test)?.valeur}
                    <small> {resume(joueur.dernier_test)?.unite} ({resume(joueur.dernier_test)?.detail})</small>
                  </span>
                ) : (
                  <small>Pas encore testé</small>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
      {joueurs && (ajout ? <NouveauJoueur annuler={() => setAjout(false)} /> : (
        <button className="principal" onClick={() => setAjout(true)}>
          Ajouter un joueur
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
      <h2>Nouveau joueur</h2>
      <label>
        Surnom
        <input value={surnom} onChange={(e) => setSurnom(e.target.value)} maxLength={30} required autoFocus autoComplete="off" />
        <small>Un surnom suffit, pas de nom de famille. Pour un enfant, il faut l'accord des parents avant de filmer.</small>
      </label>
      <fieldset>
        <legend>Catégorie</legend>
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
          Ajouter
        </button>
        <button type="button" onClick={annuler}>
          Annuler
        </button>
      </div>
    </form>
  );
}

const ETAPES = { plots: "Plots à placer", analyse: "Analyse en cours", echec: "Analyse refusée", termine: "" };

export function PageJoueur({ id }: { id: string }) {
  const { data: joueur, error, reload } = useData(() => api.joueur(id), id);
  if (!joueur) return <Page titre="Joueur" retour="#/joueurs">{error && <Erreur texte={error} reessayer={reload} />}</Page>;
  const fiables = EXERCICES.map(({ id }) => joueur.tests.filter((test) => test.fiable && test.exercice === id));
  return (
    <Page titre={joueur.surnom} sous={CATEGORIES[joueur.categorie]} retour="#/joueurs">
      <a className="bouton principal" href={`#/joueur/${id}/filmer`}>
        Filmer un test
      </a>
      {fiables.map((tests) => tests.length > 1 && <Progression key={tests[0].exercice} tests={tests} />)}
      {joueur.tests.length === 0 ? (
        <p className="vide">Aucun test. Le premier servira de point de départ.</p>
      ) : (
        <section>
          <h2>Tests</h2>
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
                      {!test.fiable && <small className="douteux">À vérifier </small>}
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
        libelle="Supprimer ce joueur"
        confirmation={`Supprimer ${joueur.surnom}, ses tests et ses vidéos ? C'est définitif.`}
        action={async () => {
          await api.supprimerJoueur(id);
          location.hash = "#/joueurs";
        }}
      />
    </Page>
  );
}

/** Ce que suit la progression de chaque exercice. Une vitesse et un nombre doivent monter, un temps descendre. */
const SUIVIS: Record<string, string> = { sprint: "Entre parenthèses, le temps à 15 m", slalom: "Temps du slalom", "aller-retour": "Temps total", jonglage: "Touches en 30 s", passes: "Passes en 30 s" };

/** Derniers tests fiables d'un exercice. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const sprint = tests[0].exercice === "sprint";
  const monte = sprint || ["jonglage", "passes"].includes(tests[0].exercice);
  const valeur = (test: TestResume) => (sprint ? test.vitesse_max_m_s! : (test.temps_total_s ?? test.slalom_s ?? test.touches ?? test.passes)!);
  const record = monte ? Math.max(...tests.map(valeur)) : Math.min(...tests.map(valeur));
  const part = (test: TestResume) => (monte ? valeur(test) / record : record / valeur(test));
  return (
    <section className="carte">
      <h2>{sprint ? "Vitesse maximale" : exercice(tests[0].exercice).nom}</h2>
      <ol className="progression">
        {recents.map((test) => (
          <li key={test.id}>
            <small>{new Date(test.cree_le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</small>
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
        {`${SUIVIS[tests[0].exercice]}. Record : ${sprint ? `${kmh(record)} km/h` : monte ? record : `${nombre(record)} s`}.`}
      </p>
    </section>
  );
}
