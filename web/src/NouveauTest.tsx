import { useEffect, useRef, useState } from "react";
import { api, envoyerVideo } from "./api";
import { enumere, exercice as trouver, PASSAGES } from "./exercices";
import { Erreur, nombre, Page, texteErreur, useData } from "./ui";

export function NouveauTest({ joueurId, exercice }: { joueurId: string; exercice: string }) {
  const { data: joueur, error: chargement } = useData(() => api.joueur(joueurId), joueurId);
  const { consignes, metres, tutoriel, distance = "14 m, face au milieu" } = PASSAGES[exercice];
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
      {tutoriel && (
        <section className="carte">
          <h2>Comment filmer, en 1 minute</h2>
          <video className="tutoriel" src={`/${tutoriel}.mp4`} poster={`/${tutoriel}.jpg`} controls playsInline preload="none" />
        </section>
      )}
      <section className="carte">
        <h2>Avant de filmer</h2>
        {exercice === "passes" ? <TerrainPasses /> : exercice === "jonglage" ? <TerrainJonglage /> : exercice === "slalom" ? <TerrainSlalom /> : <Terrain retour={exercice === "aller-retour"} />}
        <ul className="consignes">
          {metres.length > 0 && <li>
            {metres.length} plots orange ou de couleur vive, alignés, mesurés au mètre ruban : {enumere(metres)} m.
          </li>}
          <li>Téléphone à l'horizontale sur trépied, à {distance}. Il ne bouge plus.</li>
          <li>1080p à 60 images/s.</li>
          {consignes.map((consigne) => (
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

/** Trajectoire : d'un côté puis de l'autre de chaque plot. */
const slalom = (x: (m: number) => number) => `M${x(-1)} 50 Q${x(-0.5)} 34 ${x(0)} 34 ${[2, 4, 6, 8].map((m, i) => `S${x(m - 0.7)} ${i % 2 ? 34 : 66} ${x(m)} ${i % 2 ? 34 : 66}`).join(" ")} L${x(9.6)} 50`;
/** Le slalom vu de dessus : 1 m = 24 unités. Le téléphone est rapproché pour tenir dans le dessin. */
function TerrainSlalom() {
  const x = (m: number) => 69 + m * 24;
  return (
    <svg className="terrain" viewBox="0 0 330 210" role="img" aria-label="5 plots tous les 2 m, départ 1 m avant le premier ; téléphone à 14 m, face au plot du milieu">
      <path d={`M${x(4)} 176 L${x(-2.5)} 24 H${x(10.5)} Z`} className="champ" />
      <path d={slalom(x)} fill="none" className="ligne pointille" />
      {[0, 2, 4, 6, 8].map((m) => (
        <g key={m}>
          <circle cx={x(m)} cy="50" r="6" className="plot" />
          <text x={x(m)} y="18">{m} m</text>
        </g>
      ))}
      <text x={x(-1) - 14} y="80">départ</text>
      <line x1={x(4)} y1="84" x2={x(4)} y2="168" className="cote" />
      <text x={x(4) + 24} y="130">14 m</text>
      <rect x={x(4) - 16} y="174" width="32" height="8" rx="2" className="telephone" />
      <text x={x(4)} y="202">téléphone</text>
    </svg>
  );
}

/** Le jonglage vu de côté : joueur de profil, ballon devant lui, cadre de l'image. */
function TerrainJonglage() {
  return (
    <svg className="terrain" viewBox="0 0 330 200" role="img" aria-label="Joueur de profil au milieu de l'image, 1 m libre au-dessus et de chaque côté ; téléphone à 4 m">
      <rect x="45" y="10" width="240" height="135" rx="6" className="champ" />
      <line x1="45" y1="132" x2="285" y2="132" className="ligne" />
      <circle cx="155" cy="62" r="8" className="telephone" />
      <path d="M155 72v28M155 100l-5 30M155 100l14 8 8 14M155 80l12 12M155 80l-10 13" fill="none" className="ligne" strokeLinecap="round" strokeWidth="5" />
      <circle cx="186" cy="104" r="7" className="plot" />
      <path d="M186 92V66m-5 6 5-6 5 6" fill="none" className="ligne" />
      <line x1="155" y1="16" x2="155" y2="48" className="cote" />
      <text x="176" y="38">1 m</text>
      <text x="165" y="172">téléphone à 4 m,</text>
      <text x="165" y="190">joueur de profil</text>
    </svg>
  );
}

/** Les passes vues de dessus : 1 m = 34 unités. */
function TerrainPasses() {
  return (
    <svg className="terrain" viewBox="0 0 330 270" role="img" aria-label="Ballon sur une ligne à 3 m du mur, joueur derrière ; téléphone de côté, à 6 m, face au milieu">
      <path d="M165 232 L34 20 H296 Z" className="champ" />
      <rect x="104" y="14" width="10" height="70" className="telephone" />
      <text x="82" y="54">mur</text>
      <line x1="216" y1="20" x2="216" y2="80" className="ligne" />
      <path d="M206 44H120m7-5-7 5 7 5M120 58h86m-7-5 7 5-7 5" fill="none" className="ligne pointille" />
      <circle cx="216" cy="50" r="6" className="plot" />
      <circle cx="240" cy="50" r="9" className="telephone" />
      <text x="275" y="54">joueur</text>
      <text x="165" y="100">3 m</text>
      <line x1="165" y1="110" x2="165" y2="222" className="cote" />
      <text x="185" y="170">6 m</text>
      <rect x="149" y="232" width="32" height="8" rx="2" className="telephone" />
      <text x="165" y="260">téléphone</text>
    </svg>
  );
}
