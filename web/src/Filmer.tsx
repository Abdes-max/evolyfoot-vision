import { api, CATEGORIES } from "./api";
import { EXERCICES, exercice } from "./exercices";
import { Preparation } from "./NouveauTest";
import { Erreur, Page, useData } from "./ui";
import { t } from "./langue";

/** Une carte par exercice. */
function Liste({ lien }: { lien: (id: string) => string }) {
  return (
    <ul className="exercices">
      {EXERCICES.map(({ id, nom, mesures, icone, pret }) => {
        const contenu = (
          <>
            <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
              <path d={icone} />
            </svg>
            <span>
              <strong>{nom}</strong>
              <small>{mesures}</small>
            </span>
            {!pret && <span className="bientot">{t("Bientôt")}</span>}
          </>
        );
        return (
          <li key={id} className={pret ? "carte" : "carte attente"}>
            {pret ? <a href={lien(id)}>{contenu}</a> : <div>{contenu}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** Onglet « Exercices » : la liste, puis le détail de chacun. */
export const Exercices = () => (
  <Page titre={t("Exercices")} sous={t("Choisis un exercice pour voir comment il se passe.")} large>
    <Liste lien={(id) => `#/exercices/${id}`} />
  </Page>
);

export function DetailExercice({ id }: { id: string }) {
  const { nom, objectif, mesures } = exercice(id);
  return (
    <Page titre={nom} retour="#/exercices">
      <section className="carte">
        <h2>{t("Ce que l'exercice montre")}</h2>
        <p>{objectif}</p>
        <p className="note">{t("Mesuré : {0}.", mesures)}</p>
      </section>
      <a className="bouton principal" href={`#/exercices/${id}/joueur`}>
        {t("Tester un joueur")}
      </a>
      <Preparation exercice={id} />
    </Page>
  );
}

/** Choix de l'exercice, puis du joueur. Depuis la fiche d'un joueur, seul l'exercice reste à choisir. */
export function Filmer({ joueurId }: { joueurId?: string }) {
  return (
    <Page titre={t("Filmer un test")} sous={t("Choisis l'exercice.")} retour={joueurId && `#/joueur/${joueurId}`} large>
      <Liste lien={(id) => (joueurId ? `#/joueur/${joueurId}/${id}` : `#/filmer/${id}`)} />
      {!joueurId && (
        <section className="exercices">
          <h2>{t("Match")}</h2>
          <div className="carte attente">
            <div>
              <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
                <path d="M4 10h40v28H4ZM24 10v28M24 30a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM4 18h6v12H4M44 18h-6v12h6" />
              </svg>
              <span>
                <strong>{t("Filmer un match")}</strong>
                <small>{t("Toute l'équipe, sans plots")}</small>
              </span>
              <span className="bientot">{t("Bientôt")}</span>
            </div>
          </div>
        </section>
      )}
    </Page>
  );
}

export function ChoixJoueur({ id, retour }: { id: string; retour: string }) {
  const { data: joueurs, error, reload } = useData(api.joueurs, "joueurs");
  return (
    <Page titre={exercice(id).nom} sous={t("Quel joueur passe ?")} retour={retour}>
      {error && <Erreur texte={error} reessayer={reload} />}
      {joueurs && joueurs.length > 0 && (
        <ul className="liste">
          {joueurs.map((joueur) => (
            <li key={joueur.id}>
              <a href={`#/joueur/${joueur.id}/${id}`}>
                <strong>{joueur.surnom}</strong>
                <small>{CATEGORIES[joueur.categorie]}</small>
              </a>
            </li>
          ))}
        </ul>
      )}
      {joueurs && (
        <a className="bouton" href="#/joueurs/nouveau">
          {t("Ajouter un joueur")}
        </a>
      )}
    </Page>
  );
}
