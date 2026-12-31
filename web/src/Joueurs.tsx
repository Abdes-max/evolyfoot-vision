import { identite } from "./equipe";
import { type FormEvent, useState } from "react";
import { api, CATEGORIES, type Categorie, type Equipe, type TestResume } from "./api";
import { Categories, ChoixEquipe, useGroupe } from "./Equipes";
import { EXERCICES, exercice } from "./exercices";
import { useRafraichir } from "./suivi";
import { date, Erreur, kmh, nombre, Page, Resultat, resume, Supprimer, texteErreur, useData } from "./ui";
import { REGION, t } from "./langue";
import { EvolutionProfil, FicheProfil } from "./FicheProfil";

export function Joueurs({ ajouter }: { ajouter: boolean }) {
  const { tous, equipes, effectif, equipe, error, reload, ...filtre } = useGroupe();
  useRafraichir(reload);
  const [ajout, setAjout] = useState(ajouter);
  return (
    <Page titre={t("Joueurs")} sous={t("Choisis un joueur pour voir son profil, ses notes et ses tests.")}>
      {error && <Erreur texte={error} reessayer={reload} />}
      <ChoixEquipe equipes={equipes} {...filtre} />
      {effectif?.length === 0 && !ajout && <p className="vide">{tous?.length ? t("Aucun joueur dans cette équipe.") : t("Aucun joueur pour l'instant. Ajoute le premier pour commencer.")}</p>}
      {effectif && effectif.length > 0 && (
        <ul className="liste">
          {effectif.map((joueur) => (
            <li key={joueur.id}>
              <a href={`#/joueur/${joueur.id}`}>
                <span>
                  <strong>{joueur.surnom}</strong>
                  <small>
                    {CATEGORIES[joueur.categorie]}
                    {joueur.dernier_test && t(", testé le {0}", date(joueur.dernier_test.cree_le))}
                  </small>
                </span>
                {joueur.dernier_test ? <Resultat test={joueur.dernier_test} /> : <small>{t("Pas encore testé")}</small>}
              </a>
            </li>
          ))}
        </ul>
      )}
      {equipes && (ajout ? <NouveauJoueur equipes={equipes} equipe={equipe} annuler={() => setAjout(false)} /> : (
        <>
          <button className="principal" onClick={() => setAjout(true)}>
            {t("Ajouter un joueur")}
          </button>
          <a className="bouton" href="#/equipes">
            {t("Gérer les équipes")}
          </a>
        </>
      ))}
    </Page>
  );
}

function NouveauJoueur({ equipes, equipe, annuler }: { equipes: Equipe[]; equipe?: Equipe; annuler: () => void }) {
  const [surnom, setSurnom] = useState("");
  const [equipeId, setEquipeId] = useState(equipe?.id ?? "");
  const [categorie, setCategorie] = useState<Categorie>(equipe?.categorie ?? "u10");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      location.hash = `#/joueur/${(await api.ajouterJoueur(surnom, categorie, equipeId)).id}`;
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
      {equipes.length > 0 && (
        <fieldset>
          <legend>{t("Équipe")}</legend>
          {[{ id: "", nom: t("Sans équipe"), categorie }, ...equipes].map((une) => (
            <label key={une.id} className="choix">
              <input type="radio" name="equipe" checked={equipeId === une.id} onChange={() => {
                setEquipeId(une.id);
                setCategorie(une.categorie);
              }} />
              {une.nom}
            </label>
          ))}
        </fieldset>
      )}
      <Categories valeur={categorie} change={setCategorie} />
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

const ONGLETS = { "": t("Profil"), evolution: t("Évolution"), tests: t("Tests") };

/** Trois onglets, dans l'adresse : le retour du navigateur et celui d'un test ramènent au bon. */
export function PageJoueur({ id, onglet }: { id: string; onglet: string }) {
  const { data: joueur, error, reload } = useData(() => api.joueur(id), id);
  useRafraichir(reload);
  if (!joueur) return <Page titre={t("Joueur")} retour="#/joueurs">{error && <Erreur texte={error} reessayer={reload} />}</Page>;
  const { profil, tests } = joueur;
  const suivis = EXERCICES.map(({ id }) => tests.filter((test) => test.fiable && test.exercice === id)).filter((faits) => faits.length > 1);
  return (
    <Page titre={joueur.surnom} sous={identite(joueur)} retour="#/joueurs">
      <a className="bouton principal" href={`#/joueur/${id}/filmer`}>
        {t("Filmer un test")}
      </a>
      <nav className="onglets" aria-label={joueur.surnom}>
        {Object.entries(ONGLETS).map(([cle, nom]) => (
          <a key={cle} className="bouton" href={`#/joueur/${id}${cle && `/${cle}`}`} aria-current={cle === onglet ? "page" : undefined}>
            {nom}
          </a>
        ))}
      </nav>
      {onglet === "evolution" ? (
        <>
          {!suivis.length && !profil?.saisons.some((saison) => saison.note !== null) && <p className="vide">{t("L'évolution apparaîtra ici après les premiers tests réussis.")}</p>}
          {profil && <EvolutionProfil profil={profil} />}
          {suivis.map((faits) => <Progression key={faits[0].exercice} tests={faits} />)}
        </>
      ) : onglet === "tests" ? (
        tests.length === 0 ? (
          <p className="vide">{t("Aucun test. Le premier servira de point de départ.")}</p>
        ) : (
          <ul className="liste">
            {[...tests].reverse().map((test) => (
              <li key={test.id}>
                <a href={`#/test/${test.id}`}>
                  <span>
                    <strong>{exercice(test.exercice).nom}</strong>
                    <small>{date(test.cree_le)}</small>
                  </span>
                  <Resultat test={test} />
                </a>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          {profil && <FicheProfil profil={profil} tests={tests} joueurId={id} />}
          <Supprimer
            libelle={t("Supprimer ce joueur")}
            confirmation={t("Supprimer {0}, ses tests et ses vidéos ? C'est définitif.", joueur.surnom)}
            action={async () => {
              await api.supprimerJoueur(id);
              location.hash = "#/joueurs";
            }}
          />
        </>
      )}
    </Page>
  );
}

/** Ce que suit la progression de chaque exercice. Une vitesse et un nombre doivent monter, un temps descendre. */
const SUIVIS: Record<string, string> = { sprint: t("Entre parenthèses, le temps à 15 m"), slalom: t("Temps du slalom"), "aller-retour": t("Temps total"), jonglage: t("Touches en 30 s"), passes: t("Passes en 30 s"), "tir-fort": t("Points sur 9"), "tir-faible": t("Points sur 9"), "tir-conduite": t("Points sur 9"), parcours: t("Temps avec pénalités"), saut: t("Meilleur saut en cm"), sprints: t("Temps moyen des sprints"), "saut-longueur": t("Meilleur saut en cm"), endurance: t("Navettes terminées") };

/** Derniers tests fiables d'un exercice. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const sprint = tests[0].exercice === "sprint";
  const monte = sprint || ["jonglage", "passes", "tir-fort", "tir-faible", "tir-conduite", "saut", "saut-longueur", "endurance"].includes(tests[0].exercice);
  const valeur = (test: TestResume) => (sprint ? test.vitesse_max_m_s! : (test.parcours_s ?? test.temps_total_s ?? test.slalom_s ?? test.touches ?? test.passes ?? test.points ?? test.hauteur_cm ?? test.longueur_cm ?? test.sprint_moyen_s ?? test.navettes)!);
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
        {t("{0}. Record : {1}.", SUIVIS[tests[0].exercice], sprint ? `${kmh(record)} km/h` : tests[0].exercice.startsWith("saut") ? `${nombre(record, 0)} cm` : monte ? record : `${nombre(record)} s`)}
      </p>
    </section>
  );
}
