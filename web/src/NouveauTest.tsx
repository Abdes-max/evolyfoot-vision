import { useEffect, useRef, useState } from "react";
import { api, envoyerVideo } from "./api";
import { exercice as trouver, PASSAGES } from "./exercices";
import { Erreur, nombre, Page, texteErreur, useData } from "./ui";

export function NouveauTest({ joueurId, exercice }: { joueurId: string; exercice: string }) {
  const { data: joueur, error: chargement } = useData(() => api.joueur(joueurId), joueurId);
  const [part, setPart] = useState<number>();
  const [error, setError] = useState<string>();
  const envoi = useRef<ReturnType<typeof envoyerVideo>>(undefined);
  useEffect(() => () => envoi.current?.annuler(), []);

  async function envoyer(video: File) {
    setError(undefined);
    setPart(0);
    try {
      envoi.current = envoyerVideo(joueurId, exercice, video, setPart);
      const test = await envoi.current.fini;
      location.replace(`#/test/${test.id}`);
    } catch (reason) {
      setError(texteErreur(reason));
      setPart(undefined);
    }
  }

  return (
    <Page titre={trouver(exercice).nom} sous={joueur?.surnom} retour={`#/joueur/${joueurId}/filmer`}>
      {chargement && <Erreur texte={chargement} />}
      {exercice === "sprint" && (
        <section className="carte">
          <h2>Comment filmer, en 53 s</h2>
          <video className="tutoriel" src="/tutoriel-sprint.mp4" poster="/tutoriel-sprint.jpg" controls playsInline preload="none" />
        </section>
      )}
      <section className="carte">
        <h2>Avant de filmer</h2>
        <Terrain retour={exercice === "aller-retour"} />
        <ul className="consignes">
          <li>4 plots orange ou de couleur vive, alignés, mesurés au mètre ruban : 0, 5, 10 et 15 m.</li>
          <li>Téléphone à l'horizontale sur trépied, à 14 m, face au milieu. Il ne bouge plus.</li>
          <li>1080p à 60 images/s.</li>
          {PASSAGES[exercice].consignes.map((consigne) => (
            <li key={consigne}>{consigne}</li>
          ))}
          <li>Personne d'autre dans l'image.</li>
        </ul>
      </section>
      <Bip />
      <section className="carte">
        <h2>Vidéo du passage</h2>
        <p>Filme avec l'appareil photo du téléphone, puis choisis la vidéo ici.</p>
        {error && <Erreur texte={error} />}
        {part === undefined ? (
          <label className="bouton principal">
            Choisir la vidéo
            <input
              className="cache"
              type="file"
              accept="video/*"
              onChange={(event) => {
                const video = event.target.files?.[0];
                event.target.value = "";
                if (video) void envoyer(video);
              }}
            />
          </label>
        ) : (
          <div role="status">
            <progress value={part} />
            <p className="note">{part < 1 ? `Envoi : ${nombre(part * 100, 0)} %` : "Lecture de la vidéo…"}</p>
          </div>
        )}
        <p className="note">La vidéo d'origine est supprimée après l'analyse. Seule la vidéo annotée est gardée.</p>
      </section>
    </Page>
  );
}

function Bip() {
  const [phase, setPhase] = useState<"pret" | "charge" | "joue">("pret");
  const [error, setError] = useState<string>();
  const son = useRef<HTMLAudioElement>(undefined);
  useEffect(() => () => son.current?.pause(), []);

  function lancer() {
    if (phase !== "pret") {
      son.current?.pause();
      return setPhase("pret");
    }
    setError(undefined);
    setPhase("charge");
    const audio = new Audio(`/api/bip.wav?${Date.now()}`);
    son.current = audio;
    audio.onended = () => setPhase("pret");
    audio.play().then(
      () => setPhase("joue"),
      () => {
        if (son.current !== audio || audio.paused === false) return;
        setPhase("pret");
        setError("Le bip n'a pas pu être lancé. Réessaie.");
      },
    );
  }
  return (
    <section className="carte">
      <h2>Bip de départ</h2>
      <p>À lancer depuis un autre appareil, posé près du téléphone qui filme. Il sonne après 3 à 6 s.</p>
      {error && <Erreur texte={error} />}
      <button onClick={lancer}>{phase === "pret" ? "Lancer le bip" : "Arrêter"}</button>
      <p className="note" role="status">
        {phase === "joue" && "À vos marques… Le joueur ne bouge plus."}
      </p>
    </section>
  );
}

/** Le terrain vu de dessus, à l'échelle : 1 m = 16 unités. */
function Terrain({ retour }: { retour: boolean }) {
  const x = (m: number) => (retour ? 56 : 24) + m * 16;
  return (
    <svg className="terrain" viewBox="0 0 330 292" role="img" aria-label="Plots à 0, 5, 10 et 15 m ; téléphone à 14 m, face au milieu">
      <path d={`M${x(7.5)} 258 L${x(retour ? -3 : -1)} 34 H${x(retour ? 16 : 18)} Z`} className="champ" />
      <line x1={x(0)} y1="34" x2={x(15)} y2="34" className="ligne" />
      {retour ? (
        <path d={`M${x(15)} 34 h8 v16 H${x(-2)} m7 -5 l-7 5 l7 5`} fill="none" className="ligne pointille" />
      ) : (
        <line x1={x(15)} y1="34" x2={x(18)} y2="34" className="ligne pointille" />
      )}
      {[0, 5, 10, 15].map((m) => (
        <g key={m}>
          <circle cx={x(m)} cy="34" r="6" className="plot" />
          <text x={x(m)} y="18">{m} m</text>
        </g>
      ))}
      <line x1={x(7.5)} y1="58" x2={x(7.5)} y2="248" className="cote" />
      <text x={x(7.5) + 24} y="152">14 m</text>
      <rect x={x(7.5) - 16} y="256" width="32" height="8" rx="2" className="telephone" />
      <text x={x(7.5)} y="284">téléphone</text>
    </svg>
  );
}
