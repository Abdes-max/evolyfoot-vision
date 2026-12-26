import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

type Halo = { x: number; rx: number; ry: number; couleur: string; opacite: number };

/** Les dégradés du site, derrière le contenu : `angle` comme en CSS, `halo` pour une lueur accrochée au bord du haut (parts de la largeur et de la hauteur). */
export function Degrade({ angle = 90, couleurs, halo, rayon = 0 }: { angle?: number; couleurs?: [string, string]; halo?: Halo; rayon?: number }) {
  const id = useId().replace(/[^\w]/g, "");
  const [{ l, h }, setTaille] = useState({ l: 0, h: 0 });
  const rad = (angle * Math.PI) / 180;
  const demi = (Math.abs(l * Math.sin(rad)) + Math.abs(h * Math.cos(rad))) / 2;
  const [dx, dy] = [Math.sin(rad) * demi, -Math.cos(rad) * demi];
  return (
    <View
      pointerEvents="none"
      onLayout={({ nativeEvent: { layout } }) => setTaille({ l: layout.width, h: layout.height })}
      style={[StyleSheet.absoluteFill, { borderRadius: rayon, overflow: "hidden" }]}
    >
      {l > 0 && h > 0 ? (
        <Svg width={l} height={h}>
          <Defs>
            {couleurs ? (
              <LinearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1={l / 2 - dx} y1={h / 2 - dy} x2={l / 2 + dx} y2={h / 2 + dy}>
                <Stop offset="0" stopColor={couleurs[0]} />
                <Stop offset="1" stopColor={couleurs[1]} />
              </LinearGradient>
            ) : null}
            {halo ? (
              <RadialGradient id={`${id}h`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={halo.couleur} stopOpacity={halo.opacite} />
                <Stop offset="1" stopColor={halo.couleur} stopOpacity={0} />
              </RadialGradient>
            ) : null}
          </Defs>
          {couleurs ? <Rect width={l} height={h} fill={`url(#${id}l)`} /> : null}
          {halo ? <Ellipse cx={halo.x * l} cy={0} rx={halo.rx * l} ry={halo.ry * h} fill={`url(#${id}h)`} /> : null}
        </Svg>
      ) : null}
    </View>
  );
}
