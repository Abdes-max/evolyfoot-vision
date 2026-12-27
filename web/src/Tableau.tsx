import type { ReactNode } from "react";
import type { Evolution, JoueurListe } from "./api";
import { AConfirmer } from "./Comptes";
import { ChoixEquipe, useGroupe } from "./Equipes";
import { EXERCICES, exercice } from "./exercices";
import { useRafraichir } from "./suivi";
import { date, Erreur, kmh, nombre, Page, Resultat } from "./ui";
import { pl, REGION, t } from "./langue";

const SEMAINES = 6; // délai conseillé entre deux tests
const TENDANCES: { cle: Evolution; nom: string; classe: string }[] = [
  { cle: "progrès", nom: t("En progrès"), classe: "progres" },
  { cle: "stable", nom: t("Stables"), classe: "stable" },
  { cle: "recul", nom: t("En recul, à confirmer"), classe: "recul" },
];
const jour = (iso: string) => new Date(iso).toLocaleDateString(REGION, { day: "numeric", month: "short" });

/** `aConfirmer` : adresse e-mail encore à confirmer. */
export function Tableau({ aConfirmer }: { aConfirmer?: string }) {
  const { equipes, effectif, equipe, error, reload, ...filtre } = useGroupe();
  useRafraichir(reload);
  return (
    <Page titre={t("Tableau de bord")} large>
      {error && <Erreur texte={error} reessayer={reload} />}
      {aConfirmer && <AConfirmer email={aConfirmer} />}
      <ChoixEquipe equipes={equipes} {...filtre} />
      {effectif && <Cartes joueurs={effectif} equipe={equipe?.nom} />}
    </Page>
  );
}

function Cartes({ joueurs, equipe }: { joueurs: JoueurListe[]; equipe?: string }) {
  const tests = joueurs
    .flatMap((joueur) => joueur.tests.filter((test) => test.etape === "termine").map((test) => ({ joueur, test })))
    .sort((a, b) => b.test.cree_le.localeCompare(a.test.cree_le));
  const limite = new Date(Date.now() - SEMAINES * 7 * 86400_000).toISOString();
  const recents = joueurs.filter((joueur) => joueur.dernier_test && joueur.dernier_test.cree_le >= limite);
  const aTester = joueurs.filter((joueur) => !recents.includes(joueur));
  const records = joueurs
    .map((joueur) => ({ joueur, vitesse: Math.max(0, ...joueur.tests.filter((test) => test.fiable && test.exercice === "sprint").map((test) => test.vitesse_max_m_s!)) }))
    .filter(({ vitesse }) => vitesse > 0)
    .sort((a, b) => b.vitesse - a.vitesse);
  const suivis = joueurs.filter((joueur) => joueur.evolution);

  return (
    <div className="tableau">
      <section className="carte affiche">
        <img src="/logo.png" alt="" width="104" height="104" />
        <div>
          <h2>{t("Filme. Mesure. Fais progresser.")}</h2>
          <p>{t("Un téléphone, quelques plots : des mesures pour chaque joueur, et quoi travailler ensuite.")}</p>
          <a className="bouton principal" href={joueurs.length ? "#/exercices" : "#/joueurs/nouveau"}>
            {joueurs.length ? t("Filmer un test") : t("Ajouter un premier joueur")}
          </a>
        </div>
      </section>

      <section className="carte vedette">
        <h2>{equipe ?? t("Résumé du groupe")}</h2>
        <dl className="chiffres">
          <Chiffre nom={t("Joueurs")} valeur={String(joueurs.length)} />
          <Chiffre nom={t("Tests")} valeur={String(tests.length)} />
          <Chiffre nom={t("Record km/h")} valeur={records[0] ? kmh(records[0].vitesse) : "–"} />
        </dl>
        <a className="bouton" href="#/joueurs/nouveau">
          <span className="plus" aria-hidden="true">+</span> {t("Ajouter un joueur")}
        </a>
      </section>

      <Carte titre={t("Joueurs testés")}>
        <div className="suivi">
          <Anneau part={joueurs.length ? recents.length / joueurs.length : 0} />
          <div>
            <p className="fort">
              {recents.length} / {pl(joueurs.length, "{0} joueur", "{0} joueurs")}
            </p>
            <p className="note">{t("Testés depuis moins de {0} semaines.", SEMAINES)}</p>
          </div>
        </div>
        {aTester.length > 0 && (
          <p className="puces">
            <span>{t("À tester :")}</span>
            {aTester.slice(0, 6).map((joueur) => (
              <a key={joueur.id} href={`#/joueur/${joueur.id}`}>
                {joueur.surnom}
              </a>
            ))}
            {aTester.length > 6 && <a href="#/joueurs">+ {aTester.length - 6}</a>}
          </p>
        )}
      </Carte>

      <Carte titre={t("Exercices")} lien="#/exercices">
        <ul className="ateliers">
          {EXERCICES.map(({ id, nom, pret }) => {
            const faits = tests.filter(({ test }) => test.exercice === id).length;
            return (
              <li key={id}>
                <span>{nom}</span>
                {pret ? <small>{pl(faits, "{0} test", "{0} tests")}</small> : <span className="bientot">{t("Bientôt")}</span>}
              </li>
            );
          })}
        </ul>
      </Carte>

      <Carte titre={t("Progression")} detail={t("Sprint 15 m")}>
        {suivis.length === 0 ? (
          <p className="vide">{t("Il faut deux sprints fiables par joueur pour voir une évolution.")}</p>
        ) : (
          <>
            <div className="reparti" aria-hidden="true">
              {TENDANCES.map(({ cle, classe }) => {
                const part = suivis.filter((joueur) => joueur.evolution === cle).length;
                return part > 0 && <span key={cle} className={classe} style={{ flexGrow: part }} />;
              })}
            </div>
            <ul className="tendances">
              {TENDANCES.map(({ cle, nom, classe }) => {
                const groupe = suivis.filter((joueur) => joueur.evolution === cle);
                return (
                  <li key={cle}>
                    <strong>{groupe.length}</strong>
                    <span className={`point ${classe}`} />
                    <span>
                      {nom}
                      {groupe.length > 0 && <small>{groupe.map((joueur) => joueur.surnom).join(", ")}</small>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="note">{t("Vitesse maximale, entre les deux derniers sprints fiables.")}</p>
          </>
        )}
      </Carte>

      <Carte titre={t("Meilleures vitesses")} detail={t("Sprint 15 m")}>
        {records.length === 0 ? (
          <p className="vide">{t("Le premier sprint fiable apparaîtra ici.")}</p>
        ) : (
          <ol className="records">
            {records.slice(0, 5).map(({ joueur, vitesse }) => (
              <li key={joueur.id}>
                <a href={`#/joueur/${joueur.id}`}>
                  <span>{joueur.surnom}</span>
                  <span className="temps">
                    {kmh(vitesse)}
                    <small> km/h</small>
                  </span>
                  <span className="piste">
                    <span className="barre" style={{ width: `${(vitesse / records[0].vitesse) * 100}%` }} />
                  </span>
                </a>
              </li>
            ))}
          </ol>
        )}
      </Carte>

      <Carte titre={t("Derniers tests")} lien={tests.length > 0 ? "#/joueurs" : undefined}>
        {tests.length === 0 ? (
          <p className="vide">{t("Aucun test pour l'instant.")}</p>
        ) : (
          <ul className="fil">
            {tests.slice(0, 5).map(({ joueur, test }) => (
              <li key={test.id}>
                <a href={`#/test/${test.id}`} title={date(test.cree_le)}>
                  <span>
                    <strong>{joueur.surnom}</strong>
                    <small>
                      <span className="categorie">{exercice(test.exercice).nom}</span> {jour(test.cree_le)}
                    </small>
                  </span>
                  <Resultat test={test} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </div>
  );
}

function Carte({ titre, detail, lien, children }: { titre: string; detail?: string; lien?: string; children: ReactNode }) {
  return (
    <section className="carte">
      <h2>
        {titre}
        {detail && <small>{detail}</small>}
        {lien && <a href={lien}>{t("Voir plus ›")}</a>}
      </h2>
      {children}
    </section>
  );
}

const Chiffre = ({ nom, valeur }: { nom: string; valeur: string }) => (
  <div>
    <dt>{nom}</dt>
    <dd>{valeur}</dd>
  </div>
);

function Anneau({ part }: { part: number }) {
  const tour = 2 * Math.PI * 52;
  return (
    <svg className="anneau" viewBox="0 0 120 120" role="img" aria-label={t("{0} % des joueurs testés", nombre(part * 100, 0))}>
      <circle cx="60" cy="60" r="52" />
      {part > 0 && <circle cx="60" cy="60" r="52" className="plein" strokeDasharray={`${part * tour} ${tour}`} transform="rotate(-90 60 60)" />}
      <text x="60" y="70">{nombre(part * 100, 0)}%</text>
    </svg>
  );
}
