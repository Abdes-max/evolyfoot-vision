import { useEffect, useState } from "react";
import { api, type Confiance, type Mesure, type Test, type Tir } from "./api";
import { enumere, exercice, PASSAGES } from "./exercices";
import { Plots } from "./Plots";
import { useSuivi } from "./suivi";
import { date, enClair, Erreur, kmh, nombre, Page, plotsDeplaces, Supprimer, texteErreur, useData } from "./ui";
import { pl, t } from "./langue";

export function PageTest({ id }: { id: string }) {
  const { data: test, error, reload } = useData(() => api.test(id), id);
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string>();
  const { suivre } = useSuivi();
  const attente = test?.etape === "analyse" ? 1500 : test?.video === "preparation" ? 4000 : 0;
  useEffect(() => {
    if (!attente) return;
    const timer = setInterval(reload, attente);
    return () => clearInterval(timer);
  }, [attente, reload]);

  if (!test) return <Page titre={t("Test")} retour="#/">{error && <Erreur texte={error} reessayer={reload} />}</Page>;
  const joueur = `#/joueur/${test.joueur_id}`;
  const { metres, reperes } = PASSAGES[test.exercice];
  return (
    <Page titre={exercice(test.exercice).nom} sous={`${test.joueur}, ${date(test.cree_le)}`} retour={joueur}>
      {error && <Erreur texte={error} reessayer={reload} />}
      {test.etape === "echec" && (
        <div className="erreur" role="alert">
          <p>
            <strong>{t("Analyse refusée.")}</strong> {test.erreur}
          </p>
          <p>{reperes ? t("Place les repères ci-dessous, ou filme un nouveau passage.") : metres.length ? t("Place les plots ci-dessous, ou filme un nouveau passage.") : t("Filme un nouveau passage.")}</p>
        </div>
      )}
      {test.etape === "plots" && (
        <p className="note">{reperes ? t("Place les 4 coins du but et la marque de tir. Ta position sera reprise pour les vidéos suivantes.") : t("Les plots n'ont pas été reconnus automatiquement. Place-les une fois : ta position sera reprise pour les vidéos suivantes.")}</p>
      )}
      {refus && <Erreur texte={refus} />}
      {(metres.length > 0 || reperes) && (test.etape === "plots" || test.etape === "echec") && (
        <Plots
          image={`/api/tests/${id}/image`}
          metres={metres}
          reperes={reperes}
          occupe={envoi}
          valider={async (plots) => {
            setEnvoi(true);
            setRefus(undefined);
            try {
              await api.analyser(id, plots);
              suivre(id);
              await reload();
              window.scrollTo(0, 0);
            } catch (reason) {
              setRefus(texteErreur(reason));
            }
            setEnvoi(false);
          }}
        />
      )}
      {test.etape === "analyse" && (
        <section className="carte" role="status">
          <h2>{t("Analyse en cours")}</h2>
          <progress />
          <p>{metres.length ? t("Les plots sont repérés automatiquement. Compte environ 30 secondes.") : t("Le ballon est suivi image par image. Compte {0}.", test.exercice === "jonglage" ? t("2 à 3 minutes") : t("environ une minute"))}{t(" Tu peux naviguer dans l'application : un message te préviendra.")}</p>
        </section>
      )}
      {test.etape === "termine" && <Resultat test={test} />}
      {test.etape !== "analyse" && (
        <Supprimer
          libelle={t("Supprimer ce test")}
          confirmation={t("Supprimer ce test et sa vidéo ? C'est définitif.")}
          action={async () => {
            await api.supprimerTest(id);
            location.hash = joueur;
          }}
        />
      )}
    </Page>
  );
}

const CONFIANCE: Record<Confiance, { titre: string; texte: string }> = {
  sur: { titre: t("Sûr."), texte: t("Rien n'a gêné la lecture de la vidéo.") },
  a_verifier: { titre: t("À vérifier."), texte: t("Contrôle le résultat sur la vidéo annotée.") },
  a_refaire: { titre: t("À refaire."), texte: t("Ce résultat n'est pas utilisable : filme un nouveau passage.") },
};

function Resultat({ test }: { test: Test }) {
  const mesures = test.mesures!;
  const familles = [...new Set(mesures.map((mesure) => mesure.famille))];
  const { conseil } = test;
  return (
    <>
      <p className={`confiance ${test.confiance}`}>
        <strong>{CONFIANCE[test.confiance!].titre}</strong> {CONFIANCE[test.confiance!].texte}
      </p>
      {test.alertes!.length > 0 && (
        <aside className="alerte">
          <strong>{test.fiable ? t("À noter") : t("Pourquoi")}</strong>
          <ul>
            {test.alertes!.map((alerte) => (
              <li key={alerte}>{alerte}</li>
            ))}
          </ul>
          {!test.fiable && <p>{t("Ce test ne compte ni dans la progression ni pour le conseil.")}</p>}
        </aside>
      )}
      {test.tirs ? <Tirs tirs={test.tirs} mesures={mesures} /> : <Course mesures={mesures} />}
      {familles.map((famille) => (
        <section className="carte" key={famille}>
          <h2>{famille}</h2>
          <dl>
            {mesures
              .filter((mesure) => mesure.famille === famille)
              .map((mesure) => (
                <Ligne key={mesure.cle} mesure={mesure} />
              ))}
          </dl>
        </section>
      ))}
      <section className="carte">
        <h2>{t("Vidéo annotée")}</h2>
        {test.video === "prete" ? (
          <video src={`/api/tests/${test.id}/video#t=0.1`} controls playsInline muted preload="metadata" />
        ) : (
          <p role="status">{test.video === "preparation" ? t("En préparation. Elle s'affichera ici toute seule.") : t("Elle n'a pas pu être préparée. Le résultat reste valable.")}</p>
        )}
        <p className="note">
          {test.tirs
            ? t("Le cadre blanc doit suivre le but, et chaque trait, un tir. Sinon, supprime ce test et refilme.")
            : !PASSAGES[test.exercice].metres.length
            ? test.exercice === "passes" ? t("Chaque passe comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.") : t("Chaque touche comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.")
            : t("Les traits {0} m doivent tomber sur tes plots. Sinon, supprime ce test et refilme.", enumere(PASSAGES[test.exercice].metres))}
        </p>
      </section>
      {conseil && (
        <section className="carte conseil">
          <h2>{t("Conseil")}</h2>
          <p>{conseil.constat}</p>
          <p className="priorite">{conseil.priorite}</p>
          <ul>
            {conseil.exercices.map((exercice) => (
              <li key={exercice.id}>
                <strong>{exercice.titre}</strong>
                <br />
                {exercice.raison}
              </li>
            ))}
          </ul>
          <p>
            <strong>{t("À observer :")}</strong> {conseil.a_observer}
          </p>
          <p>
            <strong>{t("Prochain test :")}</strong> {conseil.prochain_test}
          </p>
          <p className="note">{t("Proposé par des règles automatiques, à valider par le coach.")}</p>
        </section>
      )}
    </>
  );
}

/** Le but vu par le tireur, avec l'arrivée de chaque tir : 1 m = 40 unités environ. */
function Tirs({ tirs, mesures }: { tirs: Tir[]; mesures: Mesure[] }) {
  const points = mesures.find((mesure) => mesure.cle === "points")?.valeur ?? 0;
  const cadres = tirs.filter((tir) => tir.points > 0).length;
  const vitesse = mesures.find((mesure) => mesure.cle === "vitesse_tir_m_s")?.valeur ?? null;
  return (
    <section className="course">
      <p className="chrono">
        {points}
        <small> / 9</small>
      </p>
      <p>{pl(cadres, "{0} tir cadré", "{0} tirs cadrés")}{vitesse !== null && t(", {0} km/h en moyenne", nombre(vitesse * 3.6, 0))}</p>
      <svg className="but" viewBox="0 0 330 150" role="img" aria-label={t("Arrivée des tirs : {0}", tirs.map((tir) => pl(tir.points, "{0} point", "{0} points")).join(", "))}>
        {[-2 / 3, -1 / 3, 1 / 3, 2 / 3].map((x) => (
          <line key={x} x1={165 + x * 110} x2={165 + x * 110} y1="50" y2="127" className="zone" />
        ))}
        <path d="M55 128V48H275V128" className="poteaux" />
        <line x1="8" x2="322" y1="128" y2="128" className="sol" />
        {tirs.map((tir, i) => (
          <g key={i} transform={`translate(${165 + Math.max(-1.35, Math.min(1.35, tir.x)) * 110} ${Math.max(14, 128 - tir.z * 80)})`}>
            <circle r="12" className={tir.points ? "arrivee" : "arrivee dehors"} />
            <text y="5">{tir.points}</text>
          </g>
        ))}
      </svg>
    </section>
  );
}

/** La course sur sa ligne de plots : le temps de passage à chaque distance. */
function Course({ mesures }: { mesures: Mesure[] }) {
  const valeur = (cle: Mesure["cle"]) => mesures.find((mesure) => mesure.cle === cle)?.valeur ?? null;
  const passes = valeur("passes");
  if (passes !== null)
    return (
      <section className="course">
        <p className="chrono">
          {passes}
          <small> {pl(passes, "passe", "passes")}</small>
        </p>
        <p>{t("En 30 s contre le mur")}</p>
      </section>
    );
  const touches = valeur("touches");
  if (touches !== null)
    return (
      <section className="course">
        <p className="chrono">
          {touches}
          <small> {pl(touches, "touche", "touches")}</small>
        </p>
        <p>{t("En 30 s, plus longue série : {0}", valeur("serie_max"))}</p>
      </section>
    );
  const slalom = valeur("slalom_s");
  if (slalom !== null)
    return (
      <section className="course">
        <p className="chrono">
          {nombre(slalom)}
          <small> s</small>
        </p>
        <p>{t("Slalom, {0}", plotsDeplaces(valeur("plots_deplaces")))}</p>
      </section>
    );
  const total = valeur("temps_total_s");
  if (total !== null) {
    const aller = valeur("temps_10m_s")!;
    const demiTour = valeur("demi_tour_s")!;
    const etapes: [string, number][] = [[t("Départ"), 0], ["10 m", aller], [t("Retour 10 m"), aller + demiTour], [t("Arrivée"), total]];
    return (
      <section className="course">
        <p className="chrono">
          {nombre(total)}
          <small> s</small>
        </p>
        <p>{t("Aller-retour (demi-tour en {0} s)", nombre(demiTour))}</p>
        <ol>
          {etapes.map(([nom, temps]) => (
            <li key={nom}>
              <span className="cone" />
              <strong>{temps ? nombre(temps) : "0"}</strong>
              <small>{nom}</small>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  const depart = valeur("vitesse_depart_m_s");
  const passages = [0, depart ? 5 / depart : null, valeur("temps_10m_s"), valeur("temps_15m_s")];
  return (
    <section className="course">
      <p className="chrono">
        {kmh(valeur("vitesse_max_m_s")!)}
        <small> km/h</small>
      </p>
      <p>{t("Vitesse maximale (15 m en {0} s)", nombre(passages[3]!))}</p>
      <ol>
        {passages.map((temps, i) => (
          <li key={i}>
            <span className="cone" />
            <strong>{temps === null ? "–" : i === 0 ? "0" : nombre(temps)}</strong>
            <small>{i * 5} m</small>
          </li>
        ))}
      </ol>
    </section>
  );
}

const FLECHES = { progrès: t("En progrès"), recul: t("En recul"), stable: t("Stable") };

function Ligne({ mesure }: { mesure: Mesure }) {
  const { valeur, unite, evolution, ecart, meilleur, part_du_meilleur: part } = mesure;
  const digits = unite === "s" ? 2 : unite ? 1 : 0;
  const texte = (value: number, places = digits) => {
    const [shown, unit] = enClair(value, unite);
    return `${nombre(shown, places)} ${unit}`;
  };
  const record = part !== null && part >= 1;
  return (
    <div className="mesure">
      <dt>{mesure.libelle}</dt>
      <dd>
        {valeur === null ? <span className="absente">{t("Non mesurée")}</span> : <>{nombre(enClair(valeur, unite)[0], digits)}<small> {enClair(valeur, unite)[1]}</small></>}
      </dd>
      {part !== null && valeur !== null && (
        <dd className="detail">
          <span className="piste">
            <span className={record ? "barre record" : "barre"} style={{ width: `${part * 100}%` }} />
          </span>
          <span className="legende">
            {evolution && (
              <span className={`evolution ${evolution === "progrès" ? "progres" : evolution}`}>
                {FLECHES[evolution]}
                {evolution !== "stable" && ecart !== null && t(" de {0}", texte(ecart))}
              </span>
            )}
            <span>{record ? t("Meilleur résultat") : t("Record : {0}", texte(meilleur!))}</span>
          </span>
        </dd>
      )}
    </div>
  );
}
