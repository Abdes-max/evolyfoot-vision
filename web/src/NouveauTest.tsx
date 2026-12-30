import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { enumere, exercice as trouver, PASSAGES } from "./exercices";
import { useSuivi } from "./suivi";
import { Erreur, Page, useData } from "./ui";
import { langue, LANGUES, t } from "./langue";

export function NouveauTest({ joueurId, exercice }: { joueurId: string; exercice: string }) {
  const { data: joueur, error: chargement } = useData(() => api.joueur(joueurId), joueurId);
  const { envoyer } = useSuivi();

  return (
    <Page titre={trouver(exercice).nom} sous={joueur?.surnom} retour={`#/joueur/${joueurId}/filmer`}>
      {chargement && <Erreur texte={chargement} />}
      <section className="carte">
        <h2>{t("Vidéo du passage")}</h2>
        <p>{t("Passage déjà filmé : choisis la vidéo ici. Sinon, suis d'abord les consignes ci-dessous, avec l'appareil photo du téléphone.")}</p>
        <label className="bouton principal" aria-disabled={!joueur}>
          {t("Choisir la vidéo")}
          <input
            className="cache"
            type="file"
            accept="video/*"
            disabled={!joueur}
            onChange={(event) => {
              const video = event.target.files?.[0];
              if (!video || !joueur) return;
              envoyer({ joueurId, joueur: joueur.surnom, exercice, video });
              location.replace(`#/joueur/${joueurId}/tests`);
            }}
          />
        </label>
        <p className="note">{t("L'envoi et l'analyse continuent pendant que tu navigues. Garde seulement le site ouvert jusqu'à la fin de l'envoi.")}</p>
        <p className="note">{t("La vidéo d'origine est supprimée après l'analyse. Seule la vidéo annotée est gardée.")}</p>
      </section>
      <Preparation exercice={exercice} />
      {!PASSAGES[exercice].reperes && <Bip departs={PASSAGES[exercice].departs} />}
    </Page>
  );
}

/** Tutoriel, schéma et consignes de tournage : ici et dans le détail d'un exercice. */
export function Preparation({ exercice }: { exercice: string }) {
  const { consignes, metres, reperes, tutoriel, sansVideo, distance = t("14 m, face au milieu") } = PASSAGES[exercice];
  return (
    <>
      {tutoriel && (
        <section className="carte">
          <h2>{t("Tutoriel en vidéo")}</h2>
          <Tutoriel nom={tutoriel} />
        </section>
      )}
      <section className="carte">
        <h2>{sansVideo ? t("Avant de commencer") : t("Avant de filmer")}</h2>
        {sansVideo ? <TerrainNavette /> : exercice === "parcours" ? <TerrainParcours /> : reperes ? <TerrainTir /> : exercice === "passes" ? <TerrainPasses /> : exercice === "saut" ? <TerrainSaut /> : exercice === "saut-longueur" ? <TerrainLongueur /> : exercice === "jonglage" ? <TerrainJonglage /> : exercice === "slalom" ? <TerrainSlalom /> : exercice === "sprints" ? <TerrainSprints /> : <Terrain retour={exercice === "aller-retour"} />}
        <ul className="consignes">
          {metres.length > 0 && <li>
            {t("{0} plots orange ou de couleur vive, alignés, mesurés au mètre ruban : {1} m.", metres.length, enumere(metres))}
          </li>}
          {!sansVideo && <li>{t("Téléphone à l'horizontale sur trépied, à {0}. Il ne bouge plus.", distance)}</li>}
          {!sansVideo && <li>{t("1080p à 60 images/s.")}</li>}
          {consignes.map((consigne) => (
            <li key={consigne}>{consigne}</li>
          ))}
          {!sansVideo && <li>{t("Personne d'autre dans l'image.")}</li>}
        </ul>
      </section>
    </>
  );
}

/** Sous-titres sous l'image, pour ne rien cacher des schémas ; dans l'image en plein écran seulement. Ils suivent la langue de
 * l'application, sont coupés au départ en français, et le menu du lecteur permet d'en changer. */
function Tutoriel({ nom }: { nom: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [code, setCode] = useState<string | undefined>(langue === "fr" ? undefined : langue);
  const [texte, setTexte] = useState("");
  const [plein, setPlein] = useState(false);
  useEffect(() => {
    const lecteur = video.current!;
    const entrer = () => setPlein(true);
    const sortir = () => setPlein(false);
    const suivre = () => setPlein(document.fullscreenElement === lecteur);
    document.addEventListener("fullscreenchange", suivre);
    lecteur.addEventListener("webkitbeginfullscreen", entrer);
    lecteur.addEventListener("webkitendfullscreen", sortir);
    return () => {
      document.removeEventListener("fullscreenchange", suivre);
      lecteur.removeEventListener("webkitbeginfullscreen", entrer);
      lecteur.removeEventListener("webkitendfullscreen", sortir);
    };
  }, []);
  useEffect(() => {
    const pistes = video.current!.textTracks;
    for (const piste of pistes) piste.mode = piste.language !== code ? "disabled" : plein ? "showing" : "hidden";
    const piste = [...pistes].find(({ language }) => language === code);
    const lire = () => setTexte([...(piste?.activeCues ?? [])].map((ligne) => (ligne as VTTCue).text).join("\n"));
    const choisir = () => {
      const choisie = [...pistes].find(({ mode, language }) => mode === "showing" && (plein || language !== code)) ?? [...pistes].find(({ mode }) => mode !== "disabled");
      setCode(choisie?.language);
      if (!plein && choisie) choisie.mode = "hidden";
    };
    lire();
    piste?.addEventListener("cuechange", lire);
    pistes.addEventListener("change", choisir);
    return () => {
      piste?.removeEventListener("cuechange", lire);
      pistes.removeEventListener("change", choisir);
    };
  }, [code, plein]);
  return (
    <>
      <video ref={video} className="tutoriel" src={`/${nom}.mp4`} poster={`/${nom}.jpg`} controls playsInline preload="none">
        {Object.entries(LANGUES).map(([cle, libelle]) => (
          <track key={cle} kind="subtitles" srcLang={cle} label={libelle} src={`/${nom.replace("tutoriel-", "tutoriels/")}/${cle}.vtt`} />
        ))}
      </video>
      {code && <p className="sous-titre">{texte}</p>}
      <button onClick={() => setCode(code ? undefined : langue)}>{code ? t("Masquer les sous-titres") : t("Afficher les sous-titres")}</button>
    </>
  );
}

/** Fin du son après l'attente : 0,3 s de bip, puis 1 s de silence (audio.py). */
const APRES_ATTENTE_S = 1.3;
function Bip({ departs = 1 }: { departs?: number }) {
  const [phase, setPhase] = useState<"pret" | "charge" | "joue">("pret");
  const [error, setError] = useState<string>();
  const [tour, setTour] = useState(1);
  const [reste, setReste] = useState(Infinity); // secondes avant le bip
  const son = useRef<HTMLAudioElement>(undefined);
  const suite = useRef<number>(undefined);
  const couper = () => {
    clearInterval(suite.current);
    son.current?.pause();
    son.current = undefined;
  };
  useEffect(() => couper, []);
  useEffect(() => {
    if (phase !== "joue") return setReste(Infinity);
    const suivi = setInterval(() => {
      const audio = son.current;
      if (audio?.duration) setReste(audio.duration - APRES_ATTENTE_S - audio.currentTime);
    }, 50);
    return () => clearInterval(suivi);
  }, [phase]);

  function lancer() {
    if (phase !== "pret") {
      couper();
      return setPhase("pret");
    }
    setError(undefined);
    setPhase("charge");
    const audio = new Audio(`/api/bip.wav?${Date.now()}`);
    son.current = audio;
    let faits = 1;
    setTour(1);
    audio.onended = () => {
      if (faits >= departs) setPhase("pret");
    };
    audio.play().then(
      () => {
        setPhase("joue");
        // Le même son, donc la même attente : les bips tombent à 25 s juste l'un de l'autre.
        if (departs > 1 && son.current === audio)
          suite.current = window.setInterval(() => {
            setTour(++faits);
            if (faits >= departs) clearInterval(suite.current);
            audio.currentTime = 0;
            audio.play().catch(() => {
              couper();
              setPhase("pret");
              setError(t("Le bip n'a pas pu être lancé. Réessaie."));
            });
          }, 25000);
      },
      () => {
        if (son.current !== audio || audio.paused === false) return;
        setPhase("pret");
        setError(t("Le bip n'a pas pu être lancé. Réessaie."));
      },
    );
  }
  return (
    <section className="carte">
      <h2>{t("Bip de départ")}</h2>
      <p>{t("À lancer depuis un autre appareil, posé près du téléphone qui filme. Il sonne après 4 à 6 s.")}{departs > 1 && t(" Puis toutes les 25 s, {0} fois en tout.", departs)}</p>
      {error && <Erreur texte={error} />}
      <button onClick={lancer}>{phase === "pret" ? t("Lancer le bip") : t("Arrêter")}</button>
      <p className={reste <= 3 ? "decompte" : "note"} role="status">
        {phase === "joue" && (reste > 0 && reste <= 3 ? Math.ceil(reste) : departs > 1 ? t("Départ {0} sur {1}", tour, departs) : reste <= 0 ? t("Partez !") : t("À vos marques… Le joueur ne bouge plus."))}
      </p>
    </section>
  );
}

/** Le terrain vu de dessus, à l'échelle : 1 m = 16 unités. */
function Terrain({ retour }: { retour: boolean }) {
  const x = (m: number) => (retour ? 56 : 24) + m * 16;
  return (
    <svg className="terrain" viewBox="0 0 330 292" role="img" aria-label={t("Plots à 0, 5, 10 et 15 m ; téléphone à 14 m, face au milieu")}>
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
      <text x={x(7.5)} y="284">{t("téléphone")}</text>
    </svg>
  );
}

/** Les sprints répétés vus de dessus : 1 m = 14 unités. Le téléphone est rapproché pour tenir dans le dessin. */
function TerrainSprints() {
  const x = (m: number) => 60 + m * 14;
  return (
    <svg className="terrain" viewBox="0 0 330 236" role="img" aria-label={t("Plots à 0, 5, 10 et 15 m, sprint aller puis sprint retour ; téléphone à 16 m, face au milieu")}>
      <path d={`M${x(7.5)} 200 L${x(-3)} 34 H${x(18)} Z`} className="champ" />
      <path d={`M${x(0)} 48 H${x(15)} m-7 -5 l7 5 l-7 5 M${x(15)} 66 H${x(0)} m7 -5 l-7 5 l7 5`} fill="none" className="ligne pointille" />
      {[0, 5, 10, 15].map((m) => (
        <g key={m}>
          <circle cx={x(m)} cy="34" r="6" className="plot" />
          <text x={x(m)} y="18">{m} m</text>
        </g>
      ))}
      <line x1={x(7.5)} y1="82" x2={x(7.5)} y2="192" className="cote" />
      <text x={x(7.5) + 24} y="136">16 m</text>
      <rect x={x(7.5) - 16} y="200" width="32" height="8" rx="2" className="telephone" />
      <text x={x(7.5)} y="228">{t("téléphone")}</text>
    </svg>
  );
}

/** Trajectoire : d'un côté puis de l'autre de chaque plot, à l'aller et au retour. */
const slalom = (x: (m: number) => number) => `M${x(-1)} 50 Q${x(-0.5)} 34 ${x(0)} 34 ${[2, 4, 6, 8].map((m, i) => `S${x(m - 0.7)} ${i % 2 ? 34 : 66} ${x(m)} ${i % 2 ? 34 : 66}`).join(" ")}` +
  ` A16 16 0 0 1 ${x(8)} 66 ${[6, 4, 2, 0].map((m, i) => `S${x(m + 0.7)} ${i % 2 ? 66 : 34} ${x(m)} ${i % 2 ? 66 : 34}`).join(" ")} L${x(-2.3)} 66 m6 -5 l-6 5 l6 5`;
/** Le slalom vu de dessus : 1 m = 24 unités. Le téléphone est rapproché pour tenir dans le dessin. */
function TerrainSlalom() {
  const x = (m: number) => 69 + m * 24;
  return (
    <svg className="terrain" viewBox="0 0 330 210" role="img" aria-label={t("5 plots tous les 2 m, aller-retour, départ 1 m avant le premier ; téléphone à 14 m, face au plot du milieu")}>
      <path d={`M${x(4)} 176 L${x(-3.5)} 24 H${x(11.5)} Z`} className="champ" />
      <path d={slalom(x)} fill="none" className="ligne pointille" />
      {[0, 2, 4, 6, 8].map((m) => (
        <g key={m}>
          <circle cx={x(m)} cy="50" r="6" className="plot" />
          <text x={x(m)} y="18">{m} m</text>
        </g>
      ))}
      <text x={x(-1) - 14} y="90">{t("départ")}</text>
      <line x1={x(4)} y1="84" x2={x(4)} y2="168" className="cote" />
      <text x={x(4) + 24} y="130">14 m</text>
      <rect x={x(4) - 16} y="174" width="32" height="8" rx="2" className="telephone" />
      <text x={x(4)} y="202">{t("téléphone")}</text>
    </svg>
  );
}

/** Le jonglage vu de côté : joueur de profil, ballon devant lui, cadre de l'image. */
function TerrainJonglage() {
  return (
    <svg className="terrain" viewBox="0 0 330 200" role="img" aria-label={t("Joueur de profil au milieu de l'image, 1 m libre au-dessus et de chaque côté ; téléphone à 4 m")}>
      <rect x="45" y="10" width="240" height="135" rx="6" className="champ" />
      <line x1="45" y1="132" x2="285" y2="132" className="ligne" />
      <circle cx="155" cy="62" r="8" className="telephone" />
      <path d="M155 72v28M155 100l-5 30M155 100l14 8 8 14M155 80l12 12M155 80l-10 13" fill="none" className="ligne" strokeLinecap="round" strokeWidth="5" />
      <circle cx="186" cy="104" r="7" className="plot" />
      <path d="M186 92V66m-5 6 5-6 5 6" fill="none" className="ligne" />
      <line x1="155" y1="16" x2="155" y2="48" className="cote" />
      <text x="176" y="38">1 m</text>
      <text x="165" y="172">{t("téléphone à 4 m,")}</text>
      <text x="165" y="190">{t("joueur de profil")}</text>
    </svg>
  );
}

/** Les navettes vues de dessus : le groupe entre deux lignes. */
function TerrainNavette() {
  return (
    <svg className="terrain" viewBox="0 0 330 150" role="img" aria-label={t("Deux lignes à 20 m, le groupe côte à côte sur la première")}>
      <rect x="20" y="10" width="290" height="100" rx="6" className="champ" />
      <path d="M60 16v88M270 16v88" fill="none" className="ligne" strokeWidth="4" />
      {[30, 60, 90].map((y) => (
        <g key={y}>
          <circle cx="60" cy={y} r="8" className="telephone" />
          <path d={`M78 ${y}H252m-8-5 8 5-8 5`} fill="none" className="ligne pointille" />
        </g>
      ))}
      <text x="165" y="136">20 m</text>
    </svg>
  );
}

/** Le saut vu de côté : mains sur les hanches, pieds au-dessus du sol. */
function TerrainSaut() {
  return (
    <svg className="terrain" viewBox="0 0 330 200" role="img" aria-label={t("Joueur de profil au milieu de l'image, mains sur les hanches, pieds visibles ; téléphone à 4 m")}>
      <rect x="45" y="10" width="240" height="135" rx="6" className="champ" />
      <line x1="45" y1="132" x2="285" y2="132" className="ligne" />
      <circle cx="165" cy="40" r="8" className="telephone" />
      <path d="M165 50v30M165 80l-4 28M165 80l5 28M165 56l-13 9 11 11M165 56l13 9-11 11" fill="none" className="ligne" strokeLinecap="round" strokeWidth="5" />
      <path d="M212 130V110m-6 7 6-7 6 7" fill="none" className="ligne" />
      <line x1="140" y1="110" x2="200" y2="110" className="cote" />
      <text x="248" y="124">{t("hauteur")}</text>
      <text x="165" y="172">{t("téléphone à 4 m,")}</text>
      <text x="165" y="190">{t("joueur de profil")}</text>
    </svg>
  );
}

/** Le saut en longueur vu de côté : 1 m = 44 unités. */
function TerrainLongueur() {
  return (
    <svg className="terrain" viewBox="0 0 330 200" role="img" aria-label={t("Joueur de profil entre 4 plots à 0, 1, 4 et 5 m, qui saute vers le plot 4 m ; téléphone à 6 m")}>
      <rect x="25" y="10" width="280" height="115" rx="6" className="champ" />
      <line x1="25" y1="112" x2="305" y2="112" className="ligne" />
      {[0, 1, 4, 5].map((metres) => (
        <g key={metres}>
          <path d={`M${55 + 44 * metres} 100l7 12h-14Z`} className="plot" />
          <text x={55 + 44 * metres} y="143">{metres} m</text>
        </g>
      ))}
      <circle cx="119" cy="42" r="7" className="telephone" />
      <path d="M118 51l-5 24M113 75l9 13-9 20h8M117 56l-13 9M117 56l13 7" fill="none" className="ligne" strokeLinecap="round" strokeWidth="5" />
      <path d="M124 104C145 62 180 62 197 104m-8-5 8 5 3-9" fill="none" className="ligne pointille" />
      <text x="165" y="172">{t("téléphone à 6 m,")}</text>
      <text x="165" y="190">{t("joueur de profil")}</text>
    </svg>
  );
}

/** Les passes vues de dessus : 1 m = 34 unités. */
function TerrainPasses() {
  return (
    <svg className="terrain" viewBox="0 0 330 270" role="img" aria-label={t("Ballon sur une ligne à 3 m du mur, joueur derrière ; téléphone de côté, à 6 m, face au milieu")}>
      <path d="M165 232 L34 20 H296 Z" className="champ" />
      <rect x="104" y="14" width="10" height="70" className="telephone" />
      <text x="82" y="54">{t("mur")}</text>
      <line x1="216" y1="20" x2="216" y2="80" className="ligne" />
      <path d="M206 44H120m7-5-7 5 7 5M120 58h86m-7-5 7 5-7 5" fill="none" className="ligne pointille" />
      <circle cx="216" cy="50" r="6" className="plot" />
      <circle cx="240" cy="50" r="9" className="telephone" />
      <text x="275" y="54">{t("joueur")}</text>
      <text x="165" y="100">3 m</text>
      <line x1="165" y1="110" x2="165" y2="222" className="cote" />
      <text x="185" y="170">6 m</text>
      <rect x="149" y="232" width="32" height="8" rx="2" className="telephone" />
      <text x="165" y="260">{t("téléphone")}</text>
    </svg>
  );
}

/** Le tir vu de dessus : le but en haut, le téléphone derrière la ligne, sur le côté. */
function TerrainParcours() {
  return (
    <svg className="terrain" viewBox="0 0 330 350" role="img" aria-label={t("But en haut, porte de passe à gauche, slalom de 5 plots derrière la marque de tir ; téléphone 12 m derrière la marque et 3 m sur la gauche")}>
      <path d="M133 312 L20 20 H310 Z" className="champ" />
      <path d="M133 14V26H217V14" fill="none" className="ligne" strokeWidth="4" />
      <text x="175" y="20">{t("but")}</text>
      {[[94, 108], [115, 108], [119, 186], [147, 186], [175, 186], [203, 186], [231, 186]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="4" className="plot" />
      ))}
      <path d="M108 194H240m-8-5 8 5-8 5M246 184Q230 168 217 186T189 186T161 186T133 186T110 178M107 172L105 90m-5 9 5-9 6 8M175 156L214 36m-9 6 9-6 2 10" fill="none" className="ligne pointille" />
      <text x="62" y="112">{t("porte")}</text>
      <circle cx="175" cy="160" r="4" className="telephone" />
      <text x="216" y="160">{t("marque")}</text>
      <circle cx="103" cy="194" r="7" className="telephone" />
      <text x="66" y="199">{t("joueur")}</text>
      <line x1="185" y1="206" x2="185" y2="314" className="cote" />
      <text x="206" y="264">12 m</text>
      <rect x="117" y="312" width="32" height="8" rx="2" className="telephone" />
      <text x="133" y="340">{t("téléphone")}</text>
    </svg>
  );
}

function TerrainTir() {
  return (
    <svg className="terrain" viewBox="0 0 330 270" role="img" aria-label={t("But en haut, ligne de tir avec 3 ballons ; téléphone 5 m derrière la ligne et 3 m sur le côté")}>
      <path d="M255 226 L40 20 H262 Z" className="champ" />
      <path d="M90 14V26H240V14" fill="none" className="ligne" strokeWidth="4" />
      <text x="165" y="20">{t("but")}</text>
      <line x1="80" y1="138" x2="250" y2="138" className="ligne pointille" />
      {[145, 165, 185].map((x) => (
        <circle key={x} cx={x} cy="138" r="6" className="plot" />
      ))}
      <path d="M145 126L102 36m-2 9 2-9 8 5M165 126V38m-5 8 5-8 5 8M185 126L228 36m-8 5 8-5 2 9" fill="none" className="ligne pointille" />
      <text x="48" y="142">{t("ligne")}</text>
      <circle cx="165" cy="162" r="9" className="telephone" />
      <text x="120" y="167">{t("joueur")}</text>
      <line x1="255" y1="146" x2="255" y2="218" className="cote" />
      <text x="276" y="188">5 m</text>
      <line x1="172" y1="230" x2="236" y2="230" className="cote" />
      <text x="204" y="222">3 m</text>
      <rect x="239" y="226" width="32" height="8" rx="2" className="telephone" />
      <text x="255" y="254">{t("téléphone")}</text>
    </svg>
  );
}
