import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { changerLangue, LANGUES, type Langue, langue, t } from "./langue";
import { useSuivi } from "./suivi";
import { colors, fonts, radii } from "./theme";
import { Bouton, Texte } from "./ui";

/** Changer de langue relance l'application : pas pendant un envoi, la vidéo serait perdue. */
export function ChoixLangue() {
  const { occupe } = useSuivi();
  const [ouvert, setOuvert] = useState(false);
  return (
    <View style={{ gap: 10, marginVertical: 16 }}>
      <View style={styles.langue}>
        <Text style={styles.nom}>{t("Langue")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t("Langue")} : ${LANGUES[langue]}`} accessibilityState={{ disabled: occupe, expanded: ouvert }} disabled={occupe} onPress={() => setOuvert(true)} style={[styles.choix, occupe && { opacity: 0.45 }]}>
          <Text style={styles.nom}>{LANGUES[langue]}</Text>
          <Svg width={12} height={12} viewBox="0 0 12 12">
            <Path d="M2 4l4 4 4-4" fill="none" stroke={colors.ink} strokeWidth={1.8} />
          </Svg>
        </Pressable>
      </View>
      {occupe ? <Texte note>{t("Attends la fin de l'envoi des vidéos pour changer de langue.")}</Texte> : null}
      <Modal transparent animationType="fade" visible={ouvert} onRequestClose={() => setOuvert(false)}>
        <Pressable accessibilityLabel={t("Annuler")} onPress={() => setOuvert(false)} style={styles.voile}>
          <View style={styles.liste}>
            {(Object.entries(LANGUES) as [Langue, string][]).map(([code, nom]) => (
              <Bouton key={code} plein actif={code === langue} libelle={nom} onPress={() => (code === langue ? setOuvert(false) : changerLangue(code))} />
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  langue: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  nom: { color: colors.ink, fontFamily: fonts.semi, fontSize: 17, lineHeight: 25 },
  choix: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  voile: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#000000a0" },
  liste: { width: "100%", maxWidth: 360, alignSelf: "center", gap: 10, padding: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
});
