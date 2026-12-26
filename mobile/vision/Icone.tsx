import Svg, { Path } from "react-native-svg";

const TRACES = {
  accueil: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-6h4v6",
  filmer: "M3 7h12v10H3ZM15 10.5 21 7v10l-6-3.5",
  joueurs: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.4a3.5 3.5 0 0 1 0 6.2M18 14.4c2.1 .8 3.5 2.9 3.5 5.6",
  exercices: "M9 4h6v3H9ZM15 5.5h3.5v15h-13v-15H9M9 11.5h6M9 15.5h6",
  compte: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5",
};
export type NomIcone = keyof typeof TRACES;

export const Icone = ({ nom, couleur, taille = 24 }: { nom: NomIcone; couleur: string; taille?: number }) => <Trace trace={TRACES[nom]} boite={24} taille={taille} epaisseur={2} couleur={couleur} />;

export function Trace(props: { trace: string; boite: number; taille: number; epaisseur: number; couleur: string }) {
  return (
    <Svg width={props.taille} height={props.taille} viewBox={`0 0 ${props.boite} ${props.boite}`}>
      <Path d={props.trace} fill="none" stroke={props.couleur} strokeWidth={props.epaisseur} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
