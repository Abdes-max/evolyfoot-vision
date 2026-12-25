import { useEffect, useState } from "react";
import { api, type Mesure, type Test } from "./api";
import { enumere, exercice, PASSAGES } from "./exercices";
import { Plots } from "./Plots";
import { date, enClair, Erreur, kmh, nombre, Page, plotsDeplaces, Supprimer, texteErreur, useData } from "./ui";

export function PageTest({ id }: { id: string }) {
  const { data: test, error, reload } = useData(() => api.test(id), id);
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string>();
  const etape = test?.etape;
  useEffect(() => {
    if (etape !== "analyse") return;
    const timer = setInterval(reload, 1500);
    return () => clearInterval(timer);
  }, [etape, reload]);

  if (!test) return <Page titre="Test" retour="#/">{error && <Erreur texte={error} reessayer={reload} />}</Page>;
  const joueur = `#/joueur/${test.joueur_id}`;
  const { metres } = PASSAGES[test.exercice];
  return (
    <Page titre={exercice(test.exercice).nom} sous={`${test.joueur}, ${date(test.cree_le)}`} retour={joueur}>
      {error && <Erreur texte={error} reessayer={reload} />}
      {test.etape === "echec" && (
        <div className="erreur" role="alert">
          <p>
            <strong>Analyse refusée.</strong> {test.erreur}
          </p>
          <p>{metres.length ? "Place les plots ci-dessous, ou filme un nouveau passage." : "Filme un nouveau passage."}</p>
        </div>
      )}
      {test.etape === "plots" && (
        <p className="note">Les plots n'ont pas été reconnus automatiquement. Place-les une fois : ta position sera reprise pour les vidéos suivantes.</p>
      )}
      {refus && <Erreur texte={refus} />}
      {metres.length > 0 && (test.etape === "plots" || test.etape === "echec") && (
        <Plots
          image={`/api/tests/${id}/image`}
          metres={metres}
          occupe={envoi}
          valider={async (plots) => {
            setEnvoi(true);
            setRefus(undefined);
            try {
              await api.analyser(id, plots);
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
          <h2>Analyse en cours</h2>
          <progress />
          <p>{metres.length ? "Les plots sont repérés automatiquement. Compte environ 30 secondes." : `Le ballon est suivi image par image. Compte ${test.exercice === "jonglage" ? "3 à 5 minutes" : "environ une minute"}.`} Tu peux quitter cette page : le résultat sera dans la liste des tests.</p>
        </section>
      )}
      {test.etape === "termine" && <Resultat test={test} />}
      {test.etape !== "analyse" && (
        <Supprimer
          libelle="Supprimer ce test"
          confirmation="Supprimer ce test et sa vidéo ? C'est définitif."
          action={async () => {
            await api.supprimerTest(id);
            location.hash = joueur;
          }}
        />
      )}
    </Page>
  );
}

function Resultat({ test }: { test: Test }) {
  const mesures = test.mesures!;
  const familles = [...new Set(mesures.map((mesure) => mesure.famille))];
  const { conseil } = test;
  return (
    <>
      {test.alertes!.length > 0 && (
        <aside className="alerte">
          <strong>{test.fiable ? "À noter" : "Résultat à vérifier"}</strong>
          <ul>
            {test.alertes!.map((alerte) => (
              <li key={alerte}>{alerte}</li>
            ))}
          </ul>
          {!test.fiable && <p>Ce test ne compte ni dans la progression ni pour le conseil. Mieux vaut refaire le passage.</p>}
        </aside>
      )}
      <Course mesures={mesures} />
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
        <h2>Vidéo annotée</h2>
        <video src={`/api/tests/${test.id}/video#t=0.1`} controls playsInline muted preload="metadata" />
        <p className="note">
          {!PASSAGES[test.exercice].metres.length
            ? `Chaque ${test.exercice === "passes" ? "passe" : "touche"} comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.`
            : `Les traits ${enumere(PASSAGES[test.exercice].metres)} m doivent tomber sur tes plots. Sinon, supprime ce test et refilme.`}
        </p>
      </section>
      {conseil && (
        <section className="carte conseil">
          <h2>Conseil</h2>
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
            <strong>À observer :</strong> {conseil.a_observer}
          </p>
          <p>
            <strong>Prochain test :</strong> {conseil.prochain_test}
          </p>
          <p className="note">Proposé par des règles automatiques, à valider par le coach.</p>
        </section>
      )}
    </>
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
          <small> passe{passes > 1 && "s"}</small>
        </p>
        <p>En 30 s contre le mur</p>
      </section>
    );
  const touches = valeur("touches");
  if (touches !== null)
    return (
      <section className="course">
        <p className="chrono">
          {touches}
          <small> touche{touches > 1 && "s"}</small>
        </p>
        <p>En 30 s, plus longue série : {valeur("serie_max")}</p>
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
        <p>Slalom, {plotsDeplaces(valeur("plots_deplaces"))}</p>
      </section>
    );
  const total = valeur("temps_total_s");
  if (total !== null) {
    const aller = valeur("temps_10m_s")!;
    const demiTour = valeur("demi_tour_s")!;
    const etapes: [string, number][] = [["Départ", 0], ["10 m", aller], ["Retour 10 m", aller + demiTour], ["Arrivée", total]];
    return (
      <section className="course">
        <p className="chrono">
          {nombre(total)}
          <small> s</small>
        </p>
        <p>Aller-retour (demi-tour en {nombre(demiTour)} s)</p>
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
      <p>Vitesse maximale (15 m en {nombre(passages[3]!)} s)</p>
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

const FLECHES = { progrès: "En progrès", recul: "En recul", stable: "Stable" };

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
        {valeur === null ? <span className="absente">Non mesurée</span> : <>{nombre(enClair(valeur, unite)[0], digits)}<small> {enClair(valeur, unite)[1]}</small></>}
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
                {evolution !== "stable" && ecart !== null && ` de ${texte(ecart)}`}
              </span>
            )}
            <span>{record ? "Meilleur résultat" : `Record : ${texte(meilleur!)}`}</span>
          </span>
        </dd>
      )}
    </div>
  );
}
