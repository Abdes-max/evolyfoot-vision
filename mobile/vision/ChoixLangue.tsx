import { Pressable, StyleSheet, Text, View } from "react-native";
import { changerLangue, LANGUES, type Langue, langue, t } from "./langue";
import { useSuivi } from "./suivi";
import { colors, radii, spacing } from "./theme";
import { Carte, Texte } from "./ui";

/** Changer de langue relance l'application : pas pendant un envoi, la vidéo serait perdue. */
export function ChoixLangue() {
  const { occupe } = useSuivi();
  return (
    <Carte titre={t("Langue")}>
      <View accessibilityRole="radiogroup" style={styles.choix}>
        {(Object.entries(LANGUES) as [Langue, string][]).map(([code, nom]) => {
          const choisie = code === langue;
          return (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityState={{ checked: choisie, disabled: occupe }}
              disabled={occupe || choisie}
              onPress={() => changerLangue(code)}
              style={[styles.langue, choisie && styles.choisie]}
            >
              <Text style={[styles.nom, occupe && !choisie && { color: colors.muted }]}>{nom}</Text>
            </Pressable>
          );
        })}
      </View>
      {occupe ? <Texte note>{t("Attends la fin de l'envoi des vidéos pour changer de langue.")}</Texte> : null}
    </Carte>
  );
}

const styles = StyleSheet.create({
  choix: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  langue: { flexGrow: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.line },
  choisie: { borderColor: colors.primary, backgroundColor: colors.action },
  nom: { color: colors.ink, fontSize: 15, fontWeight: "700" },
});
