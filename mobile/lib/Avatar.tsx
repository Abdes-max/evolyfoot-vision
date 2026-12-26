import { Image, View } from "react-native";
import { useApi } from "../vision";
import { Icone } from "../vision/Icone";
import { colors } from "../vision/theme";
import { useSession } from "./session";

/** Photo de l'éducateur, ou une silhouette s'il n'en a pas. `actif` : cerclé dans le menu. */
export function Avatar({ taille, actif }: { taille: number; actif?: boolean }) {
  const api = useApi();
  const { photo } = useSession();
  return (
    <View style={{ width: taille, height: taille, alignItems: "center", justifyContent: "center", borderRadius: taille, backgroundColor: colors.line }}>
      {photo ? (
        <Image accessibilityIgnoresInvertColors source={api.photo(photo)} style={{ width: taille, height: taille, borderRadius: taille }} />
      ) : (
        <Icone nom="compte" couleur={colors.ink} taille={taille * 0.7} />
      )}
      {actif ? <View style={{ position: "absolute", top: -3, bottom: -3, left: -3, right: -3, borderRadius: taille, borderWidth: 2, borderColor: colors.primary }} /> : null}
    </View>
  );
}
