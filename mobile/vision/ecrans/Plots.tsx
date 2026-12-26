import { useRef, useState } from "react";
import { Image, PanResponder, StyleSheet, Text, View } from "react-native";
import type { Point } from "../api";
import { colors, fonts, radii } from "../theme";
import { Bouton, Carte, Erreur, Texte } from "../ui";
import { t } from "../langue";

/** Dernier placement de la session : le téléphone n'a en principe pas bougé d'une vidéo à l'autre. */
let derniers: { cle: string; plots: Point[]; taille: string } | undefined;
/** Bas gauche, haut gauche, haut droit, bas droit, puis la marque de tir devant le but. Parcours : puis la porte et les bouts du slalom, plus près. */
export const butEnOrdre = ([bg, hg, hd, bd, marque, ...parcours]: Point[]) =>
  bg[0] < bd[0] && hg[0] < hd[0] && hg[1] < bg[1] && hd[1] < bd[1] && marque[1] > Math.max(bg[1], bd[1]) && (!parcours.length || parcoursEnOrdre(parcours));
const parcoursEnOrdre = ([gauche, droite, premier, dernier]: Point[]) =>
  gauche[0] < droite[0] && premier[0] < dernier[0] && Math.min(premier[1], dernier[1]) > Math.max(gauche[1], droite[1]);
const ZOOM = 1.5; // points d'écran par pixel de la vidéo, dans la loupe
const LOUPE = 170;

type Source = { uri: string; headers: Record<string, string> };

/** Pointage des plots : un appui sur l'image place le plot, la loupe l'ajuste au pixel près. */
export function Plots(props: { image: Source; taille: Point; metres: number[]; reperes?: string[]; valider: (plots: Point[]) => void; occupe: boolean }) {
  const { image, taille, metres, reperes, occupe } = props;
  const [largeurImage, hauteurImage] = taille;
  const noms = reperes ?? metres.map((distance) => `${distance} m`);
  const cle = String(noms);
  const [plots, setPlots] = useState<(Point | null)[]>(() => 
    derniers?.taille === String(taille) && derniers.cle === cle ? derniers.plots : noms.map(() => null),
  );
  const [actif, setActif] = useState(0);
  const [cassee, setCassee] = useState(false);
  const [cadre, setCadre] = useState(0);
  const places = plots.filter((plot): plot is Point => plot !== null);

  function placer(index: number, x: number, y: number) {
    const point: Point = [Math.min(Math.max(x, 0), largeurImage - 1), Math.min(Math.max(y, 0), hauteurImage - 1)];
    setPlots((avant) => avant.map((plot, i) => (i === index ? point : plot)));
  }
  function surImage(x: number, y: number) {
    if (!cadre) return;
    // Un appui place le prochain plot manquant ; une fois tous posés, il déplace le plot choisi.
    const manquant = plots[actif] ? plots.indexOf(null) : actif;
    const index = manquant === -1 ? actif : manquant;
    setActif(index);
    placer(index, (x / cadre) * largeurImage, (y / cadre) * largeurImage);
  }

  // Même grille que le site : des colonnes de 54 points au moins, qui remplissent la carte.
  const dispo = Math.max(0, cadre - 40);
  const colonnes = Math.min(noms.length, Math.max(1, Math.floor((dispo + 8) / 62.4)));
  const colonne = Math.floor((dispo - 8 * (colonnes - 1)) / colonnes);

  const point = plots[actif];
  const suivant = plots.indexOf(null);
  const sens = places.length === noms.length ? Math.sign(places.at(-1)![0] - places[0][0]) : 0;
  const ordre = places.length < noms.length || (reperes ? butEnOrdre(places) : places.every((plot, i) => i === 0 || (plot[0] - places[i - 1][0]) * sens > 0));

  if (cassee) return <Erreur texte={t("L'image de la vidéo ne s'affiche pas.")} reessayer={() => setCassee(false)} />;
  return (
    <Carte titre={reperes ? (reperes.length > 5 ? t("Place les {0} repères", reperes.length) : t("Place le but et la marque de tir")) : t("Place les {0} plots", metres.length)}>
      <Texte>
        {suivant === -1
          ? reperes ? t("Vérifie chaque repère dans la loupe, puis lance l'analyse.") : t("Vérifie chaque plot dans la loupe, puis lance l'analyse.")
          : reperes ? (suivant < 4 ? t("Touche le coin du but : {0}.", noms[suivant]) : suivant === 4 ? t("Touche la marque de tir, au sol.") : t("Touche la base du repère : {0}.", noms[suivant])) : suivant === 0 ? t("Touche la base du plot 0 m, celui du départ.") : t("Touche la base du plot {0} m, celui d'après.", metres[suivant])}
      </Texte>
      <View
        accessible
        accessibilityLabel={t("Première image de la vidéo")}
        onLayout={(e) => setCadre(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderRelease={(e) => surImage(e.nativeEvent.locationX, e.nativeEvent.locationY)}
        style={{ marginHorizontal: -20, aspectRatio: largeurImage / hauteurImage, backgroundColor: colors.line }}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Image source={image} onError={() => setCassee(true)} style={styles.image} />
          {plots.map((plot, i) =>
            plot ? (
              <View
                key={noms[i]}
                style={[styles.repere, { left: `${(plot[0] / largeurImage) * 100}%`, top: `${(plot[1] / hauteurImage) * 100}%` }]}
              >
                <View style={[styles.rond, i === actif && { backgroundColor: colors.orange }]} />
                <Text style={styles.metres}>{reperes ? i + 1 : metres[i]}</Text>
              </View>
            ) : null,
          )}
        </View>
      </View>
      <View style={styles.onglets}>
        {noms.map((nom, i) => (
          <Bouton key={nom} accessibilityLabel={nom} actif={i === actif} libelle={`${reperes ? i + 1 : nom}${plots[i] ? " ✓" : ""}`} onPress={() => setActif(i)} style={{ minHeight: 46, width: colonne, paddingHorizontal: 0, paddingVertical: 8 }} />
        ))}
      </View>
      {point ? (
        <>
          <Loupe image={image} taille={taille} point={point} deplacer={(x, y) => placer(actif, x, y)} />
          <Texte note>
            {reperes ? t("Loupe : fais glisser l'image pour mettre le repère sous la croix.") : t("Loupe du plot {0} m : fais glisser l'image pour mettre la base du plot sous la croix.", metres[actif])}
          </Texte>
        </>
      ) : null}
      {ordre ? null : <Erreur texte={reperes ? (reperes.length > 5 ? t("Ces repères ne suivent pas le plan du parcours. Corrige celui qui est mal placé.") : t("Ces repères ne forment pas un but avec la marque devant. Corrige celui qui est mal placé.")) : t("Les plots ne se suivent pas dans l'ordre : {0} m. Corrige celui qui est mal placé.", metres.join(", "))} />}
      <Bouton
        genre="principal"
        libelle={t("Lancer l'analyse")}
        occupe={occupe}
        disabled={places.length < noms.length || !ordre}
        onPress={() => {
          derniers = { cle, plots: places, taille: String(taille) };
          props.valider(places);
        }}
      />
    </Carte>
  );
}

function Loupe(props: { image: Source; taille: Point; point: Point; deplacer: (x: number, y: number) => void }) {
  const { image, taille, point } = props;
  const [largeur, setLargeur] = useState(0);
  const courant = useRef(props);
  courant.current = props;
  const depart = useRef(point);
  const [gestes] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false, // la page ne défile pas pendant le réglage
      onPanResponderGrant: () => void (depart.current = courant.current.point),
      onPanResponderMove: (_, { dx, dy }) => courant.current.deplacer(depart.current[0] - dx / ZOOM, depart.current[1] - dy / ZOOM),
    }),
  );
  return (
    <View style={styles.loupe} onLayout={(e) => setLargeur(e.nativeEvent.layout.width)} {...gestes.panHandlers}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image
          source={image}
          resizeMethod="scale"
          style={{
            position: "absolute",
            width: taille[0] * ZOOM,
            height: taille[1] * ZOOM,
            left: largeur / 2 - point[0] * ZOOM,
            top: LOUPE / 2 - point[1] * ZOOM,
          }}
        />
        <View style={[styles.viseur, { left: largeur / 2, top: LOUPE / 2 - 26, width: 1, height: 52 }]} />
        <View style={[styles.viseur, { top: LOUPE / 2, left: largeur / 2 - 26, width: 52, height: 1 }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { width: "100%", height: "100%" },
  repere: { position: "absolute", width: 60, height: 38, marginLeft: -30, marginTop: -7, alignItems: "center" },
  rond: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.ink, boxShadow: "0 0 0 1px #000000" },
  metres: { marginTop: 1, color: colors.ink, fontFamily: fonts.bold, fontSize: 15, lineHeight: 18, textShadowColor: "#000000", textShadowRadius: 4 },
  onglets: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 4 },
  loupe: { height: LOUPE, borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#000" },
  viseur: { position: "absolute", backgroundColor: colors.ink, boxShadow: "0 0 0 1px #000000aa" },
});
