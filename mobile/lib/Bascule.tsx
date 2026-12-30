import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fonts } from "../vision/theme";

/** Passage entre la connexion et la création de compte, sous le formulaire. */
export const Bascule = ({ question, action, onPress }: { question: string; action: string; onPress: () => void }) => (
  <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.lien, pressed && { opacity: 0.6 }]}>
    <Text style={styles.question}>
      {question} <Text style={styles.action}>{action}</Text>
    </Text>
  </Pressable>
);

const styles = StyleSheet.create({
  lien: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  question: { color: colors.mutedOnPhoto, fontFamily: fonts.text, fontSize: 17, lineHeight: 25, textAlign: "center" },
  action: { color: colors.primary, fontFamily: fonts.bold },
});
