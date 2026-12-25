import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { useApi } from "../contexte";
import { supprimerFichier } from "../envoi";
import { colors, radii, spacing } from "../theme";
import { Avancement, Bouton, Carte, Erreur, Page, Texte } from "../ui";
import { useEnvoi } from "../useEnvoi";

const CONSIGNES = [
  "4 plots orange ou de couleur vive, alignés, mesurés au mètre ruban : 0, 5, 10 et 15 m.",
  "Téléphone à l'horizontale sur trépied, à 14 m, face au milieu. Il ne bouge plus.",
  "Le joueur reste immobile, part au bip, court le long des plots et freine après 15 m.",
  "Personne d'autre dans l'image.",
];

export function EcranSprint(props: { joueurId: string; ouvrirCamera: () => void; ouvrirTest: (id: string) => void }) {
  const { url } = useApi();
  const tutoriel = useVideoPlayer(`${url}/tutoriel-sprint.mp4`);
  const { part, erreur, envoyer } = useEnvoi(props.joueurId, props.ouvrirTest);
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
    <Page titre="Sprint 15 m">
      <Carte titre="Comment filmer, en 53 s">
        <VideoView player={tutoriel} style={styles.video} contentFit="contain" nativeControls />
      </Carte>
      <Carte titre="Avant de filmer">
        <Terrain />
        {CONSIGNES.map((consigne) => (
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
function Terrain() {
  const x = (m: number) => 24 + m * 16;
  const texte = { fill: colors.ink, fontSize: 12, textAnchor: "middle" as const };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Plots à 0, 5, 10 et 15 m ; téléphone à 14 m, face au milieu">
      <Svg viewBox="0 0 330 292" style={{ width: "100%", aspectRatio: 330 / 292, maxHeight: 300 }}>
        <Path d={`M${x(7.5)} 258 L${x(-1)} 34 H${x(18)} Z`} fill={colors.primarySoft} />
        <Line x1={x(0)} y1={34} x2={x(15)} y2={34} stroke={colors.muted} strokeWidth={2} />
        <Line x1={x(15)} y1={34} x2={x(18)} y2={34} stroke={colors.muted} strokeWidth={2} strokeDasharray="4 4" />
        {[0, 5, 10, 15].map((m) => (
          <G key={m}>
            <Circle cx={x(m)} cy={34} r={6} fill={colors.orange} />
            <SvgText x={x(m)} y={18} {...texte}>{`${m} m`}</SvgText>
          </G>
        ))}
        <Line x1={x(7.5)} y1={46} x2={x(7.5)} y2={248} stroke={colors.primary} strokeDasharray="4 4" />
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

const styles = StyleSheet.create({
  video: { width: "100%", aspectRatio: 16 / 9, borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#000", marginBottom: spacing.xs },
});
