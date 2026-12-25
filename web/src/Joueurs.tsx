import { type FormEvent, useState } from "react";
import { api, CATEGORIES, type Categorie, type TestResume } from "./api";
import { date, Erreur, kmh, nombre, Page, Supprimer, texteErreur, useData } from "./ui";

export function Accueil({ compte }: { compte: boolean }) {
  const { data: joueurs, error, reload } = useData(api.joueurs, "joueurs");
  const [ajout, setAjout] = useState(false);
  return (
    <Page titre="Joueurs" sous="Choisis un joueur pour filmer son sprint de 15 m.">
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
                    {kmh(joueur.dernier_test.vitesse_max_m_s)}
                    <small> km/h ({nombre(joueur.dernier_test.temps_15m_s)} s)</small>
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
      {compte && (
        <a className="bouton discret" href="#/compte">
          Mon compte
        </a>
      )}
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
  if (!joueur) return <Page titre="Joueur" retour="#/">{error && <Erreur texte={error} reessayer={reload} />}</Page>;
  const fiables = joueur.tests.filter((test) => test.fiable && test.temps_15m_s !== null);
  return (
    <Page titre={joueur.surnom} sous={CATEGORIES[joueur.categorie]} retour="#/">
      <a className="bouton principal" href={`#/joueur/${id}/sprint`}>
        Filmer un sprint
      </a>
      {fiables.length > 1 && <Progression tests={fiables} />}
      {joueur.tests.length === 0 ? (
        <p className="vide">Aucun test. Le premier sprint servira de point de départ.</p>
      ) : (
        <section>
          <h2>Tests</h2>
          <ul className="liste">
            {[...joueur.tests].reverse().map((test) => (
              <li key={test.id}>
                <a href={`#/test/${test.id}`}>
                  <span>
                    <strong>Sprint 15 m</strong>
                    <small>{date(test.cree_le)}</small>
                  </span>
                  {test.temps_15m_s === null ? (
                    <small>{ETAPES[test.etape]}</small>
                  ) : (
                    <span className="temps">
                      {!test.fiable && <small className="douteux">À vérifier </small>}
                      {kmh(test.vitesse_max_m_s!)}
                      <small> km/h ({nombre(test.temps_15m_s)} s)</small>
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
          location.hash = "#/";
        }}
      />
    </Page>
  );
}

/** Vitesse maximale des derniers tests fiables. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const record = Math.max(...tests.map((test) => test.vitesse_max_m_s!));
  return (
    <section className="carte">
      <h2>Vitesse maximale</h2>
      <ol className="progression">
        {recents.map((test) => (
          <li key={test.id}>
            <small>{new Date(test.cree_le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</small>
            <span className="piste">
              <span className={test.vitesse_max_m_s === record ? "barre record" : "barre"} style={{ width: `${(test.vitesse_max_m_s! / record) * 100}%` }} />
            </span>
            <strong>{kmh(test.vitesse_max_m_s!)} km/h <small>({nombre(test.temps_15m_s!)} s)</small></strong>
          </li>
        ))}
      </ol>
      <p className="note">Entre parenthèses, le temps à 15 m. Record : {kmh(record)} km/h.</p>
    </section>
  );
}
