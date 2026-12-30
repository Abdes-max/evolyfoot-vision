import { useEventListener } from "expo";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, type VideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { useApi } from "../contexte";
import { enumere, exercice as trouver, PASSAGES } from "../exercices";
import { colors, fonts, radii } from "../theme";
import { useSuivi } from "../suivi";
import { Bouton, Carte, Erreur, Page, Puces, Texte, useDonnees } from "../ui";
import { langue, t } from "../langue";

export function useTutoriel(exercice: string) {
  const { url } = useApi();
  const { tutoriel } = PASSAGES[exercice];
  // Version avec sous-titres ; la vidéo simple prend le relais si elle ne se lit pas.
  const lecteur = useVideoPlayer(tutoriel ? `${url}/${tutoriel.replace("tutoriel-", "tutoriels/")}/master.m3u8` : null);
  const secours = useRef(false);
  // Le téléphone peut activer seul des sous-titres dans l'image : ils s'affichent dessous.
  useEventListener(lecteur, "sourceLoad", () => {
    lecteur.subtitleTrack = null;
  });
  useEventListener(lecteur, "statusChange", ({ status }) => {
    if (status !== "error" || !tutoriel || secours.current) return;
    secours.current = true;
    lecteur.replaceAsync(`${url}/${tutoriel}.mp4`).catch(() => undefined);
  });
  return lecteur;
}

type Ligne = { debut: number; fin: number; texte: string };
const secondes = (heure: string) => heure.split(":").reduce((total, part) => total * 60 + Number(part), 0);
/** Sous-titres au format WebVTT, écrits par nous : une heure de début, une de fin, puis une ou deux lignes. */
const lignes = (vtt: string): Ligne[] =>
  [...vtt.matchAll(/([\d:.]+) --> ([\d:.]+)\n([^]*?)(?:\n\n|\n?$)/g)].map(([, debut, fin, texte]) => ({ debut: secondes(debut), fin: secondes(fin), texte }));

/** Sous-titres sous l'image, pour ne rien cacher des schémas ; dans l'image en plein écran seulement. Ils suivent la langue de
 * l'application et sont coupés au départ en français. */
function Tutoriel({ nom, lecteur }: { nom: string; lecteur: VideoPlayer }) {
  const { url } = useApi();
  const [affiches, setAffiches] = useState(langue !== "fr");
  const [textes, setTextes] = useState<Ligne[]>([]);
  const [texte, setTexte] = useState("");
  useEffect(() => {
    if (!affiches) return;
    let actif = true;
    fetch(`${url}/${nom.replace("tutoriel-", "tutoriels/")}/${langue}.vtt`)
      .then((reponse) => (reponse.ok ? reponse.text() : ""))
      .then((vtt) => actif && setTextes(lignes(vtt)))
      .catch(() => undefined);
    return () => void (actif = false);
  }, [affiches, nom, url]);
  useEffect(() => {
    lecteur.timeUpdateEventInterval = 0.2;
  }, [lecteur]);
  useEventListener(lecteur, "timeUpdate", ({ currentTime }) => setTexte(textes.find(({ debut, fin }) => debut <= currentTime && currentTime < fin)?.texte ?? ""));
  const integrer = (oui: boolean) => {
    lecteur.subtitleTrack = (oui && affiches && lecteur.availableSubtitleTracks.find(({ language }) => language.startsWith(langue))) || null;
  };
  return (
    <>
      <VideoView player={lecteur} style={styles.video} contentFit="contain" nativeControls onFullscreenEnter={() => integrer(true)} onFullscreenExit={() => integrer(false)} />
      {affiches ? <Text style={styles.sousTitre}>{texte}</Text> : null}
      <Bouton libelle={affiches ? t("Masquer les sous-titres") : t("Afficher les sous-titres")} onPress={() => setAffiches(!affiches)} />
    </>
  );
}

/** Tutoriel, schéma et consignes de tournage : ici et dans le détail d'un exercice. */
export function Preparation({ exercice, tutoriel }: { exercice: string; tutoriel: VideoPlayer }) {
  const { metres, reperes, consignes, sansVideo, distance = t("14 m, face au milieu") } = PASSAGES[exercice];
  return (
    <>
      {PASSAGES[exercice].tutoriel ? (
        <Carte titre={t("Tutoriel en vidéo")}>
          <Tutoriel nom={PASSAGES[exercice].tutoriel!} lecteur={tutoriel} />
        </Carte>
      ) : null}
      <Carte titre={sansVideo ? t("Avant de commencer") : t("Avant de filmer")}>
        {sansVideo ? <TerrainNavette /> : exercice === "parcours" ? <TerrainParcours /> : reperes ? <TerrainTir /> : exercice === "passes" ? <TerrainPasses /> : exercice === "saut" ? <TerrainSaut /> : exercice === "saut-longueur" ? <TerrainLongueur /> : exercice === "jonglage" ? <TerrainJonglage /> : exercice === "slalom" ? <TerrainSlalom /> : exercice === "sprints" ? <TerrainSprints /> : <Terrain retour={exercice === "aller-retour"} />}
        <Puces
          textes={[
            ...(metres.length ? [t("{0} plots orange ou de couleur vive, alignés, mesurés au mètre ruban : {1} m.", metres.length, enumere(metres))] : []),
            ...(sansVideo ? [] : [t("Téléphone à l'horizontale sur trépied, à {0}. Il ne bouge plus.", distance), t("1080p à 60 images/s.")]),
            ...consignes,
            ...(sansVideo ? [] : [t("Personne d'autre dans l'image.")]),
          ]}
        />
      </Carte>
    </>
  );
}

export function EcranPassage(props: { joueurId: string; exercice: string; ouvrirCamera: () => void; envoye: () => void }) {
  const tutoriel = useTutoriel(props.exercice);
  const { envoyer } = useSuivi();
  const api = useApi();
  const { donnees: joueur, erreur } = useDonnees(() => api.joueur(props.joueurId));
  const [refus, setRefus] = useState<string>();

  async function choisir() {
    setRefus(undefined);
    try {
      const { assets } = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        // Le fichier d'origine : une conversion réduirait la cadence ou la définition.
        videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
      });
      if (!assets?.[0]) return;
      // Le sélecteur en fait une copie, que le suivi efface une fois envoyée.
      envoyer({ joueurId: props.joueurId, exercice: props.exercice }, assets[0].uri, joueur?.surnom);
      props.envoye();
    } catch {
      setRefus(t("Cette vidéo n'a pas pu être ouverte. Choisis-en une autre."));
    }
  }

  return (
    <Page titre={trouver(props.exercice).nom} sous={joueur?.surnom} retour>
      {(refus ?? erreur) ? <Erreur texte={(refus ?? erreur)!} /> : null}
      <Carte titre={t("Vidéo du passage")}>
        <Bouton
          genre="principal"
          libelle={t("Ouvrir la caméra")}
          onPress={() => {
            tutoriel.pause();
            props.ouvrirCamera();
          }}
        />
        <Bouton libelle={t("Choisir la vidéo")} onPress={choisir} />
        <Texte note>{t("L'envoi et l'analyse continuent pendant que tu navigues. Garde l'application ouverte jusqu'à la fin de l'envoi.")}</Texte>
        <Texte note>{t("La vidéo d'origine est supprimée après l'analyse. Seule la vidéo annotée est gardée.")}</Texte>
      </Carte>
      <Preparation exercice={props.exercice} tutoriel={tutoriel} />
    </Page>
  );
}

const terrain = (hauteur: number) => ({ width: "100%", maxWidth: 330, alignSelf: "center", aspectRatio: 330 / hauteur, marginBottom: 4 }) as const;

/** Le terrain vu de dessus, à l'échelle : 1 m = 16 unités. */
function Terrain({ retour }: { retour: boolean }) {
  const x = (m: number) => (retour ? 56 : 24) + m * 16;
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Plots à 0, 5, 10 et 15 m ; téléphone à 14 m, face au milieu")}>
      <Svg viewBox="0 0 330 292" style={terrain(292)}>
        <Path d={`M${x(7.5)} 258 L${x(retour ? -3 : -1)} 34 H${x(retour ? 16 : 18)} Z`} fill={colors.grass} />
        <Line x1={x(0)} y1={34} x2={x(15)} y2={34} stroke={colors.ink} strokeWidth={1.5} />
        <Path
          d={retour ? `M${x(15)} 34 h8 v16 H${x(-2)} m7 -5 l-7 5 l7 5` : `M${x(15)} 34 H${x(18)}`}
          stroke={colors.ink}
          strokeWidth={1.5}
          strokeDasharray="4 4"
          fill="none"
        />
        {[0, 5, 10, 15].map((m) => (
          <G key={m}>
            <Circle cx={x(m)} cy={34} r={6} fill={colors.orange} />
            <SvgText x={x(m)} y={18} {...texte}>{`${m} m`}</SvgText>
          </G>
        ))}
        <Line x1={x(7.5)} y1={58} x2={x(7.5)} y2={248} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" />
        <SvgText x={x(7.5) + 24} y={152} {...texte}>
          14 m
        </SvgText>
        <Rect x={x(7.5) - 16} y={256} width={32} height={8} rx={2} fill={colors.ink} />
        <SvgText x={x(7.5)} y={284} {...texte}>
          {t("téléphone")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Les sprints répétés vus de dessus : 1 m = 14 unités. Le téléphone est rapproché pour tenir dans le dessin. */
function TerrainSprints() {
  const x = (m: number) => 60 + m * 14;
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  const trait = { stroke: colors.ink, strokeWidth: 1.5, strokeDasharray: "4 4", fill: "none" };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Plots à 0, 5, 10 et 15 m, sprint aller puis sprint retour ; téléphone à 16 m, face au milieu")}>
      <Svg viewBox="0 0 330 236" style={terrain(236)}>
        <Path d={`M${x(7.5)} 200 L${x(-3)} 34 H${x(18)} Z`} fill={colors.grass} />
        <Path d={`M${x(0)} 48 H${x(15)} m-7 -5 l7 5 l-7 5 M${x(15)} 66 H${x(0)} m7 -5 l-7 5 l7 5`} {...trait} />
        {[0, 5, 10, 15].map((m) => (
          <G key={m}>
            <Circle cx={x(m)} cy={34} r={6} fill={colors.orange} />
            <SvgText x={x(m)} y={18} {...texte}>{`${m} m`}</SvgText>
          </G>
        ))}
        <Line x1={x(7.5)} y1={82} x2={x(7.5)} y2={192} {...trait} />
        <SvgText x={x(7.5) + 24} y={136} {...texte}>
          16 m
        </SvgText>
        <Rect x={x(7.5) - 16} y={200} width={32} height={8} rx={2} fill={colors.ink} />
        <SvgText x={x(7.5)} y={228} {...texte}>
          {t("téléphone")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Trajectoire : d'un côté puis de l'autre de chaque plot, à l'aller et au retour. */
const slalom = (x: (m: number) => number) =>
  `M${x(-1)} 50 Q${x(-0.5)} 34 ${x(0)} 34 ${[2, 4, 6, 8].map((m, i) => `S${x(m - 0.7)} ${i % 2 ? 34 : 66} ${x(m)} ${i % 2 ? 34 : 66}`).join(" ")}` +
  ` A16 16 0 0 1 ${x(8)} 66 ${[6, 4, 2, 0].map((m, i) => `S${x(m + 0.7)} ${i % 2 ? 66 : 34} ${x(m)} ${i % 2 ? 66 : 34}`).join(" ")} L${x(-2.3)} 66 m6 -5 l-6 5 l6 5`;

/** Le slalom vu de dessus : 1 m = 24 unités. Le téléphone est rapproché pour tenir dans le dessin. */
function TerrainSlalom() {
  const x = (m: number) => 69 + m * 24;
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("5 plots tous les 2 m, aller-retour, départ 1 m avant le premier ; téléphone à 14 m, face au plot du milieu")}>
      <Svg viewBox="0 0 330 210" style={terrain(210)}>
        <Path d={`M${x(4)} 176 L${x(-3.5)} 24 H${x(11.5)} Z`} fill={colors.grass} />
        <Path d={slalom(x)} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
        {[0, 2, 4, 6, 8].map((m) => (
          <G key={m}>
            <Circle cx={x(m)} cy={50} r={6} fill={colors.orange} />
            <SvgText x={x(m)} y={18} {...texte}>{`${m} m`}</SvgText>
          </G>
        ))}
        <SvgText x={x(-1) - 14} y={90} {...texte}>
          {t("départ")}
        </SvgText>
        <Line x1={x(4)} y1={84} x2={x(4)} y2={168} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" />
        <SvgText x={x(4) + 24} y={130} {...texte}>
          14 m
        </SvgText>
        <Rect x={x(4) - 16} y={174} width={32} height={8} rx={2} fill={colors.ink} />
        <SvgText x={x(4)} y={202} {...texte}>
          {t("téléphone")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Le jonglage vu de côté : joueur de profil, ballon devant lui, cadre de l'image. */
function TerrainJonglage() {
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  const trait = { stroke: colors.ink, strokeWidth: 1.5, fill: "none" };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Joueur de profil au milieu de l'image, 1 m libre au-dessus et de chaque côté ; téléphone à 4 m")}>
      <Svg viewBox="0 0 330 200" style={terrain(200)}>
        <Rect x={45} y={10} width={240} height={135} rx={6} fill={colors.grass} />
        <Line x1={45} y1={132} x2={285} y2={132} stroke={colors.ink} strokeWidth={1.5} />
        <Circle cx={155} cy={62} r={8} fill={colors.ink} />
        <Path d="M155 72v28M155 100l-5 30M155 100l14 8 8 14M155 80l12 12M155 80l-10 13" {...trait} strokeLinecap="round" strokeWidth={1.5} />
        <Circle cx={186} cy={104} r={7} fill={colors.orange} />
        <Path d="M186 92V66m-5 6 5-6 5 6" {...trait} />
        <Line x1={155} y1={16} x2={155} y2={48} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" />
        <SvgText x={176} y={38} {...texte}>
          1 m
        </SvgText>
        <SvgText x={165} y={172} {...texte}>
          {t("téléphone à 4 m,")}
        </SvgText>
        <SvgText x={165} y={190} {...texte}>
          {t("joueur de profil")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Les navettes vues de dessus : le groupe entre deux lignes. */
function TerrainNavette() {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Deux lignes à 20 m, le groupe côte à côte sur la première")}>
      <Svg viewBox="0 0 330 150" style={terrain(150)}>
        <Rect x={20} y={10} width={290} height={100} rx={6} fill={colors.grass} />
        <Path d="M60 16v88M270 16v88" fill="none" stroke={colors.ink} strokeWidth={1.5} />
        {[30, 60, 90].map((y) => (
          <G key={y}>
            <Circle cx={60} cy={y} r={8} fill={colors.ink} />
            <Path d={`M78 ${y}H252m-8-5 8 5-8 5`} fill="none" stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" />
          </G>
        ))}
        <SvgText x={165} y={136} fill={colors.ink} fontFamily={fonts.semi} fontSize={14.5} textAnchor="middle">
          20 m
        </SvgText>
      </Svg>
    </View>
  );
}

/** Le saut vu de côté : mains sur les hanches, pieds au-dessus du sol. */
function TerrainSaut() {
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  const trait = { stroke: colors.ink, strokeWidth: 1.5, fill: "none" };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Joueur de profil au milieu de l'image, mains sur les hanches, pieds visibles ; téléphone à 4 m")}>
      <Svg viewBox="0 0 330 200" style={terrain(200)}>
        <Rect x={45} y={10} width={240} height={135} rx={6} fill={colors.grass} />
        <Line x1={45} y1={132} x2={285} y2={132} stroke={colors.ink} strokeWidth={1.5} />
        <Circle cx={165} cy={40} r={8} fill={colors.ink} />
        <Path d="M165 50v30M165 80l-4 28M165 80l5 28M165 56l-13 9 11 11M165 56l13 9-11 11" {...trait} strokeLinecap="round" />
        <Path d="M212 130V110m-6 7 6-7 6 7" {...trait} />
        <Line x1={140} y1={110} x2={200} y2={110} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" />
        <SvgText x={248} y={124} {...texte}>
          {t("hauteur")}
        </SvgText>
        <SvgText x={165} y={172} {...texte}>
          {t("téléphone à 4 m,")}
        </SvgText>
        <SvgText x={165} y={190} {...texte}>
          {t("joueur de profil")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Le saut en longueur vu de côté : 1 m = 44 unités. */
function TerrainLongueur() {
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  const trait = { stroke: colors.ink, strokeWidth: 1.5, fill: "none" };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Joueur de profil entre 4 plots à 0, 1, 4 et 5 m, qui saute vers le plot 4 m ; téléphone à 6 m")}>
      <Svg viewBox="0 0 330 200" style={terrain(200)}>
        <Rect x={25} y={10} width={280} height={115} rx={6} fill={colors.grass} />
        <Line x1={25} y1={112} x2={305} y2={112} stroke={colors.ink} strokeWidth={1.5} />
        {[0, 1, 4, 5].map((metres) => (
          <G key={metres}>
            <Path d={`M${55 + 44 * metres} 100l7 12h-14Z`} fill={colors.orange} />
            <SvgText x={55 + 44 * metres} y={143} {...texte}>
              {`${metres} m`}
            </SvgText>
          </G>
        ))}
        <Circle cx={119} cy={42} r={7} fill={colors.ink} />
        <Path d="M118 51l-5 24M113 75l9 13-9 20h8M117 56l-13 9M117 56l13 7" {...trait} strokeLinecap="round" />
        <Path d="M124 104C145 62 180 62 197 104m-8-5 8 5 3-9" {...trait} strokeDasharray="4 4" />
        <SvgText x={165} y={172} {...texte}>
          {t("téléphone à 6 m,")}
        </SvgText>
        <SvgText x={165} y={190} {...texte}>
          {t("joueur de profil")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Les passes vues de dessus : 1 m = 34 unités. */
function TerrainPasses() {
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Ballon sur une ligne à 3 m du mur, joueur derrière ; téléphone de côté, à 6 m, face au milieu")}>
      <Svg viewBox="0 0 330 270" style={terrain(270)}>
        <Path d="M165 232 L34 20 H296 Z" fill={colors.grass} />
        <Rect x={104} y={14} width={10} height={70} fill={colors.ink} />
        <SvgText x={82} y={54} {...texte}>
          {t("mur")}
        </SvgText>
        <Line x1={216} y1={20} x2={216} y2={80} stroke={colors.ink} strokeWidth={1.5} />
        <Path d="M206 44H120m7-5-7 5 7 5M120 58h86m-7-5 7 5-7 5" stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
        <Circle cx={216} cy={50} r={6} fill={colors.orange} />
        <Circle cx={240} cy={50} r={9} fill={colors.ink} />
        <SvgText x={275} y={54} {...texte}>
          {t("joueur")}
        </SvgText>
        <SvgText x={165} y={100} {...texte}>
          3 m
        </SvgText>
        <Line x1={165} y1={110} x2={165} y2={222} stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" />
        <SvgText x={185} y={170} {...texte}>
          6 m
        </SvgText>
        <Rect x={149} y={232} width={32} height={8} rx={2} fill={colors.ink} />
        <SvgText x={165} y={260} {...texte}>
          {t("téléphone")}
        </SvgText>
      </Svg>
    </View>
  );
}

/** Le parcours complet vu de dessus. */
function TerrainParcours() {
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("But en haut, porte de passe à gauche, slalom de 5 plots derrière la marque de tir ; téléphone 12 m derrière la marque et 3 m sur la gauche")}>
      <Svg viewBox="0 0 330 350" style={terrain(350)}>
        <Path d="M133 312 L20 20 H310 Z" fill={colors.grass} />
        <Path d="M133 14V26H217V14" fill="none" stroke={colors.ink} strokeWidth={1.5} />
        <SvgText x={175} y={20} {...texte}>
          {t("but")}
        </SvgText>
        {[[94, 108], [115, 108], [119, 186], [147, 186], [175, 186], [203, 186], [231, 186]].map(([x, y]) => (
          <Circle key={`${x}-${y}`} cx={x} cy={y} r={4} fill={colors.orange} />
        ))}
        <Path d="M108 194H240m-8-5 8 5-8 5M246 184Q230 168 217 186T189 186T161 186T133 186T110 178M107 172L105 90m-5 9 5-9 6 8M175 156L214 36m-9 6 9-6 2 10" stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
        <SvgText x={62} y={112} {...texte}>
          {t("porte")}
        </SvgText>
        <Circle cx={175} cy={160} r={4} fill={colors.ink} />
        <SvgText x={216} y={160} {...texte}>
          {t("marque")}
        </SvgText>
        <Circle cx={103} cy={194} r={7} fill={colors.ink} />
        <SvgText x={66} y={199} {...texte}>
          {t("joueur")}
        </SvgText>
        <Path d="M185 206V314" stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
        <SvgText x={206} y={264} {...texte}>
          12 m
        </SvgText>
        <Rect x={117} y={312} width={32} height={8} rx={2} fill={colors.ink} />
        <SvgText x={133} y={340} {...texte}>
          {t("téléphone")}
        </SvgText>
      </Svg>
    </View>
  );
}

function TerrainTir() {
  const texte = { fill: colors.ink, fontFamily: fonts.semi, fontSize: 14.5, textAnchor: "middle" as const };
  const pointille = { stroke: colors.ink, strokeWidth: 1.5, strokeDasharray: "4 4", fill: "none" };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("But en haut, ligne de tir avec 3 ballons ; téléphone 5 m derrière la ligne et 3 m sur le côté")}>
      <Svg viewBox="0 0 330 270" style={terrain(270)}>
        <Path d="M255 226 L40 20 H262 Z" fill={colors.grass} />
        <Path d="M90 14V26H240V14" fill="none" stroke={colors.ink} strokeWidth={1.5} />
        <SvgText x={165} y={20} {...texte}>
          {t("but")}
        </SvgText>
        <Path d="M80 138H250" {...pointille} />
        {[145, 165, 185].map((x) => (
          <Circle key={x} cx={x} cy={138} r={6} fill={colors.orange} />
        ))}
        <Path d="M145 126L102 36m-2 9 2-9 8 5M165 126V38m-5 8 5-8 5 8M185 126L228 36m-8 5 8-5 2 9" {...pointille} />
        <SvgText x={48} y={142} {...texte}>
          {t("ligne")}
        </SvgText>
        <Circle cx={165} cy={162} r={9} fill={colors.ink} />
        <SvgText x={120} y={167} {...texte}>
          {t("joueur")}
        </SvgText>
        <Path d="M255 146V218M172 230H236" stroke={colors.ink} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
        <SvgText x={276} y={188} {...texte}>
          5 m
        </SvgText>
        <SvgText x={204} y={222} {...texte}>
          3 m
        </SvgText>
        <Rect x={239} y={226} width={32} height={8} rx={2} fill={colors.ink} />
        <SvgText x={255} y={254} {...texte}>
          {t("téléphone")}
        </SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  video: { width: "100%", aspectRatio: 16 / 9, borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#000" },
  sousTitre: { minHeight: 63, marginVertical: 10, color: colors.ink, fontFamily: fonts.text, fontSize: 16, lineHeight: 21, textAlign: "center" },
});
