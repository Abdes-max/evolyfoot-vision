import { type Href, usePathname } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icone, type NomIcone } from "../vision/Icone";
import { t } from "../vision/langue";
import { colors, fonts } from "../vision/theme";
import { allerOnglet } from "./aller";
import { Avatar } from "./Avatar";

const ENTREES: { lien: Href; nom: string; icone: NomIcone; pages: RegExp }[] = [
  { lien: "/", nom: t("Accueil"), icone: "accueil", pages: /^\/$/ },
  { lien: "/exercices", nom: t("Exercices"), icone: "exercices", pages: /^\/(exercices$|exercice\/|filmer\/|endurance)/ },
  { lien: "/joueurs", nom: t("Joueurs"), icone: "joueurs", pages: /^\/(joueurs$|equipes|joueur\/|exercices\/|passage\/|test\/)/ },
  { lien: "/compte", nom: t("Compte"), icone: "compte", pages: /^\/compte$/ },
];

/** En bas de tous les écrans, comme sur le site. */
export function Menu() {
  const chemin = usePathname();
  return (
    <View accessibilityLabel={t("Menu principal")} accessibilityRole="tablist" style={[styles.menu, { paddingBottom: 6 + useSafeAreaInsets().bottom }]}>
      {ENTREES.map(({ lien, nom, icone, pages }) => {
        const actif = pages.test(chemin);
        const couleur = actif ? colors.primary : colors.muted;
        return (
          <Pressable key={icone} accessibilityRole="tab" accessibilityState={{ selected: actif }} onPress={() => allerOnglet(lien)} style={({ pressed }) => [styles.entree, pressed && { opacity: 0.6 }]}>
            {icone === "compte" ? <Avatar taille={28} actif={actif} /> : <Icone nom={icone} couleur={couleur} />}
            <Text style={[styles.nom, { color: couleur }]}>{nom}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { flexDirection: "row", justifyContent: "space-around", paddingTop: 6, paddingHorizontal: 8, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.bar },
  entree: { flex: 1, maxWidth: 96, minHeight: 55, alignItems: "center", gap: 2, paddingVertical: 6 },
  nom: { fontFamily: fonts.semi, fontSize: 13, lineHeight: 19 },
});
