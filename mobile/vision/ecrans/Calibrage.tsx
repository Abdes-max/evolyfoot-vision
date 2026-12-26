import { useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import type { Point } from "../api";
import { colors, fonts } from "../theme";

/** Les plots se suivent d'un côté à l'autre de l'image. */
export function enOrdre(plots: Point[]) {
  const sens = Math.sign(plots.at(-1)![0] - plots[0][0]);
  return plots.every((plot, i) => i === 0 || (plot[0] - plots[i - 1][0]) * sens > 0.02);
}

/** Les croix posées sur les plots, calées sur le cadre 16:9 réellement filmé. `deplacer` : réglage en cours. */
export function Calibrage(props: { plots: Point[]; noms: string[]; deplacer?: (plots: Point[]) => void }) {
  const [zone, setZone] = useState({ width: 0, height: 0 });
  const largeur = Math.min(zone.width, (zone.height * 16) / 9);
  const hauteur = (largeur * 9) / 16;
  const courant = useRef({ ...props, largeur, hauteur });
  courant.current = { ...props, largeur, hauteur };
  const prise = useRef<{ index: number; depart: Point }>(undefined);
  const [actif, setActif] = useState(-1);
  // Le doigt déplace la croix la plus proche sans se poser dessus : le plot reste visible.
  const [gestes] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => courant.current.deplacer !== undefined,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { plots, largeur, hauteur } = courant.current;
        const { locationX, locationY } = e.nativeEvent;
        const ecarts = plots.map(([x, y]) => Math.hypot(x * largeur - locationX, y * hauteur - locationY));
        const index = ecarts.indexOf(Math.min(...ecarts));
        prise.current = { index, depart: plots[index] };
        setActif(index);
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const { plots, deplacer, largeur, hauteur } = courant.current;
        const { index, depart } = prise.current!;
        const borne = (part: number) => Math.min(Math.max(part, 0), 1);
        const place: Point = [borne(depart[0] + dx / largeur), borne(depart[1] + dy / hauteur)];
        deplacer?.(plots.map((plot, i) => (i === index ? place : plot)));
      },
      onPanResponderRelease: () => setActif(-1),
      onPanResponderTerminate: () => setActif(-1),
    }),
  );
  return (
    <View
      pointerEvents={props.deplacer ? "box-none" : "none"}
      style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}
      onLayout={(e) => setZone(e.nativeEvent.layout)}
    >
      <View style={{ width: largeur, height: hauteur }} {...gestes.panHandlers}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {props.plots.map(([x, y], i) => {
            const couleur = i === actif ? colors.primary : colors.orange;
            return (
              <View key={props.noms[i]} style={[styles.croix, { left: `${x * 100}%`, top: `${y * 100}%` }]}>
                <View style={[styles.trait, { left: 21.5, top: 0, width: 1, height: 44, backgroundColor: couleur }]} />
                <View style={[styles.trait, { top: 21.5, left: 0, height: 1, width: 44, backgroundColor: couleur }]} />
                <Text style={[styles.metres, { borderColor: couleur }]}>{props.noms[i]}</Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  croix: { position: "absolute", width: 44, height: 44, marginLeft: -22, marginTop: -22, alignItems: "center" },
  trait: { position: "absolute" },
  metres: {
    position: "absolute",
    bottom: 46,
    width: 92,
    textAlign: "center",
    color: colors.ink,
    fontSize: 14,
    fontFamily: fonts.bold,
    borderRadius: 6,
    borderWidth: 1,
    overflow: "hidden",
    backgroundColor: "rgba(10,14,21,0.75)",
  },
});
