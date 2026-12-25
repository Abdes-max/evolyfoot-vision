import { Image, View } from "react-native";
import { useApi } from "../vision";
import { Icone } from "../vision/Icone";
import { colors } from "../vision/theme";
import { useSession } from "./session";

/** Photo de l'éducateur, ou une silhouette s'il n'en a pas. */
export function Avatar({ taille, couleur = colors.ink }: { taille: number; couleur?: string }) {
  const api = useApi();
  const { photo } = useSession();
  if (!photo) return <Icone nom="compte" couleur={couleur} taille={taille} />;
  return (
    <View style={{ borderRadius: taille, borderWidth: 2, borderColor: couleur }}>
      <Image accessibilityIgnoresInvertColors source={api.photo(photo)} style={{ width: taille, height: taille, borderRadius: taille }} />
    </View>
  );
}
