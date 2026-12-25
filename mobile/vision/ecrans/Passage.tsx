import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { useApi } from "../contexte";
import { supprimerFichier } from "../envoi";
import { enumere, exercice as trouver, PASSAGES } from "../exercices";
import { colors, radii, spacing } from "../theme";
import { Avancement, Bouton, Carte, Erreur, Page, Texte } from "../ui";
import { useEnvoi } from "../useEnvoi";

const consignesCommunes = (distance: string) => [
  `Téléphone à l'horizontale sur trépied, à ${distance}. Il ne bouge plus.`,
  "Personne d'autre dans l'image.",
];

export function EcranPassage(props: { joueurId: string; exercice: string; ouvrirCamera: () => void; ouvrirTest: (id: string) => void }) {
  const { url } = useApi();
  const { metres, consignes, tutoriel: fichier, distance = "14 m, face au milieu" } = PASSAGES[props.exercice];
  const tutoriel = useVideoPlayer(fichier ? `${url}/${fichier}.mp4` : null);
  const { part, erreur, envoyer } = useEnvoi({ joueurId: props.joueurId, exercice: props.exercice }, props.ouvrirTest);
  const [choisie, setChoisie] = useState<string>();
  const [refus, setRefus] = useState<string>();
  // Le sélecteur de vidéos en fait une copie : elle ne reste pas sur le téléphone une fois l'écran quitté ou la vidéo changée.
  useEffect(() => {
    if (choisie) return () => supprimerFichier(choisie);
  }, [choisie]);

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
      setChoisie(assets[0].uri);
      void envoyer(assets[0].uri);
    } catch {
      setRefus("Cette vidéo n'a pas pu être ouverte. Choisis-en une autre.");
    }
  }

  return (
    <Page titre={trouver(props.exercice).nom}>
      {fichier ? (
        <Carte titre="Comment filmer, en 1 minute">
          <VideoView player={tutoriel} style={styles.video} contentFit="contain" nativeControls />
        </Carte>
      ) : null}
      <Carte titre="Avant de filmer">
        {props.exercice === "passes" ? <TerrainPasses /> : props.exercice === "jonglage" ? <TerrainJonglage /> : props.exercice === "slalom" ? <TerrainSlalom /> : <Terrain retour={props.exercice === "aller-retour"} />}
        {metres.length ? <Texte>{`• ${metres.length} plots orange ou de couleur vive, alignés, mesurés au mètre ruban : ${enumere(metres)} m.`}</Texte> : null}
        {[...consignesCommunes(distance), ...consignes].map((consigne) => (
          <Texte key={consigne}>• {consigne}</Texte>
        ))}
      </Carte>
      {erreur || refus ? (
        <Erreur texte={(erreur ?? refus)!} reessayer={erreur && choisie ? () => void envoyer(choisie) : undefined} />
      ) : null}
      {part === undefined ? (
        <>
          <Bouton
            genre="principal"
            libelle="Ouvrir la caméra"
            onPress={() => {
              tutoriel.pause();
              props.ouvrirCamera();
            }}
          />
          <Bouton libelle="Choisir une vidéo déjà filmée" onPress={choisir} />
        </>
      ) : (
        <Avancement part={part} />
      )}
      <Texte note>{"La vidéo d'origine est supprimée après l'analyse. Seule la vidéo annotée est gardée."}</Texte>
    </Page>
  );
}

/** Le terrain vu de dessus, à l'échelle : 1 m = 16 unités. */
function Terrain({ retour }: { retour: boolean }) {
  const x = (m: number) => (retour ? 56 : 24) + m * 16;
  const texte = { fill: colors.ink, fontSize: 12, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Plots à 0, 5, 10 et 15 m ; téléphone à 14 m, face au milieu">
      <Svg viewBox="0 0 330 292" style={{ width: "100%", aspectRatio: 330 / 292, maxHeight: 300 }}>
        <Path d={`M${x(7.5)} 258 L${x(retour ? -3 : -1)} 34 H${x(retour ? 16 : 18)} Z`} fill={colors.primarySoft} />
        <Line x1={x(0)} y1={34} x2={x(15)} y2={34} stroke={colors.muted} strokeWidth={2} />
        <Path
          d={retour ? `M${x(15)} 34 h8 v16 H${x(-2)} m7 -5 l-7 5 l7 5` : `M${x(15)} 34 H${x(18)}`}
          stroke={colors.muted}
          strokeWidth={2}
          strokeDasharray="4 4"
          fill="none"
        />
        {[0, 5, 10, 15].map((m) => (
          <G key={m}>
            <Circle cx={x(m)} cy={34} r={6} fill={colors.orange} />
            <SvgText x={x(m)} y={18} {...texte}>{`${m} m`}</SvgText>
          </G>
        ))}
        <Line x1={x(7.5)} y1={58} x2={x(7.5)} y2={248} stroke={colors.primary} strokeDasharray="4 4" />
        <SvgText x={x(7.5) + 24} y={152} {...texte}>
          14 m
        </SvgText>
        <Rect x={x(7.5) - 16} y={256} width={32} height={8} rx={2} fill={colors.primary} />
        <SvgText x={x(7.5)} y={284} {...texte}>
          téléphone
        </SvgText>
      </Svg>
    </View>
  );
}

/** Trajectoire : d'un côté puis de l'autre de chaque plot. */
const slalom = (x: (m: number) => number) =>
  `M${x(-1)} 50 Q${x(-0.5)} 34 ${x(0)} 34 ${[2, 4, 6, 8].map((m, i) => `S${x(m - 0.7)} ${i % 2 ? 34 : 66} ${x(m)} ${i % 2 ? 34 : 66}`).join(" ")} L${x(9.6)} 50`;

/** Le slalom vu de dessus : 1 m = 24 unités. Le téléphone est rapproché pour tenir dans le dessin. */
function TerrainSlalom() {
  const x = (m: number) => 69 + m * 24;
  const texte = { fill: colors.ink, fontSize: 12, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="5 plots tous les 2 m, départ 1 m avant le premier ; téléphone à 14 m, face au plot du milieu">
      <Svg viewBox="0 0 330 210" style={{ width: "100%", aspectRatio: 330 / 210, maxHeight: 300 }}>
        <Path d={`M${x(4)} 176 L${x(-2.5)} 24 H${x(10.5)} Z`} fill={colors.primarySoft} />
        <Path d={slalom(x)} stroke={colors.muted} strokeWidth={2} strokeDasharray="4 4" fill="none" />
        {[0, 2, 4, 6, 8].map((m) => (
          <G key={m}>
            <Circle cx={x(m)} cy={50} r={6} fill={colors.orange} />
            <SvgText x={x(m)} y={18} {...texte}>{`${m} m`}</SvgText>
          </G>
        ))}
        <SvgText x={x(-1) - 14} y={80} {...texte}>
          départ
        </SvgText>
        <Line x1={x(4)} y1={84} x2={x(4)} y2={168} stroke={colors.primary} strokeDasharray="4 4" />
        <SvgText x={x(4) + 24} y={130} {...texte}>
          14 m
        </SvgText>
        <Rect x={x(4) - 16} y={174} width={32} height={8} rx={2} fill={colors.primary} />
        <SvgText x={x(4)} y={202} {...texte}>
          téléphone
        </SvgText>
      </Svg>
    </View>
  );
}

/** Le jonglage vu de côté : joueur de profil, ballon devant lui, cadre de l'image. */
function TerrainJonglage() {
  const texte = { fill: colors.ink, fontSize: 12, textAnchor: "middle" as const };
  const trait = { stroke: colors.muted, strokeWidth: 2, fill: "none" };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Joueur de profil au milieu de l'image, 1 m libre au-dessus et de chaque côté ; téléphone à 4 m">
      <Svg viewBox="0 0 330 200" style={{ width: "100%", aspectRatio: 330 / 200, maxHeight: 300 }}>
        <Rect x={45} y={10} width={240} height={135} rx={6} fill={colors.primarySoft} />
        <Line x1={45} y1={132} x2={285} y2={132} stroke={colors.muted} strokeWidth={2} />
        <Circle cx={155} cy={62} r={8} fill={colors.primary} />
        <Path d="M155 72v28M155 100l-5 30M155 100l14 8 8 14M155 80l12 12M155 80l-10 13" {...trait} strokeLinecap="round" strokeWidth={5} />
        <Circle cx={186} cy={104} r={7} fill={colors.orange} />
        <Path d="M186 92V66m-5 6 5-6 5 6" {...trait} />
        <Line x1={155} y1={16} x2={155} y2={48} stroke={colors.primary} strokeDasharray="4 4" />
        <SvgText x={176} y={38} {...texte}>
          1 m
        </SvgText>
        <SvgText x={165} y={172} {...texte}>
          téléphone à 4 m,
        </SvgText>
        <SvgText x={165} y={190} {...texte}>
          joueur de profil
        </SvgText>
      </Svg>
    </View>
  );
}

/** Les passes vues de dessus : 1 m = 34 unités. */
function TerrainPasses() {
  const texte = { fill: colors.ink, fontSize: 12, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Ballon sur une ligne à 3 m du mur, joueur derrière ; téléphone de côté, à 6 m, face au milieu">
      <Svg viewBox="0 0 330 270" style={{ width: "100%", aspectRatio: 330 / 270, maxHeight: 300 }}>
        <Path d="M165 232 L34 20 H296 Z" fill={colors.primarySoft} />
        <Rect x={104} y={14} width={10} height={70} fill={colors.ink} />
        <SvgText x={82} y={54} {...texte}>
          mur
        </SvgText>
        <Line x1={216} y1={20} x2={216} y2={80} stroke={colors.muted} strokeWidth={2} />
        <Path d="M206 44H120m7-5-7 5 7 5M120 58h86m-7-5 7 5-7 5" stroke={colors.muted} strokeWidth={2} strokeDasharray="4 4" fill="none" />
        <Circle cx={216} cy={50} r={6} fill={colors.orange} />
        <Circle cx={240} cy={50} r={9} fill={colors.primary} />
        <SvgText x={275} y={54} {...texte}>
          joueur
        </SvgText>
        <SvgText x={165} y={100} {...texte}>
          3 m
        </SvgText>
        <Line x1={165} y1={110} x2={165} y2={222} stroke={colors.primary} strokeDasharray="4 4" />
        <SvgText x={185} y={170} {...texte}>
          6 m
        </SvgText>
        <Rect x={149} y={232} width={32} height={8} rx={2} fill={colors.primary} />
        <SvgText x={165} y={260} {...texte}>
          téléphone
        </SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  video: { width: "100%", aspectRatio: 16 / 9, borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#000", marginBottom: spacing.xs },
});
