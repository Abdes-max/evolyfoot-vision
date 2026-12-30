import { createContext } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { colors } from "./theme";

/** Vrai sur les pages à photo : cartes et champs y sont transparents, le texte discret plus clair. */
export const SurPhoto = createContext(false);

const VOILE = [[0, 0.4], [0.3, 0], [0.6, 0.25], [1, 0.9]];

/** Photo plein écran sous un voile violet (`.sur-photo` du site). Taille de la fenêtre : le clavier ne la déplace pas. */
export function FondPhoto() {
  const { width, height } = useWindowDimensions();
  const l = Math.max(width, height * 1.5);
  const h = l / 1.5;
  const [x, y] = width < 700 ? [0.45, 0] : [0.5, 0.2];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Image accessible={false} fadeDuration={0} source={require("./fond.jpg")} style={{ position: "absolute", width: l, height: h, left: (width - l) * x, top: (height - h) * y }} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="voile" x1="0" y1="0" x2="0" y2="1">
            {VOILE.map(([place, opacite]) => <Stop key={place} offset={place} stopColor={colors.paper} stopOpacity={opacite} />)}
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#voile)" />
      </Svg>
    </View>
  );
}
