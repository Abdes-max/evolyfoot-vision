import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApi } from "./contexte";
import { colors, radii } from "./theme";
import { Bouton, Texte, texteErreur } from "./ui";
import { t } from "./langue";

/** Adresse e-mail encore à confirmer. */
export function AConfirmer({ email }: { email: string }) {
  const api = useApi();
  const [renvoi, setRenvoi] = useState(false);
  const [echec, setEchec] = useState<string>();
  return (
    <View accessibilityLiveRegion="polite" style={styles.alerte}>
      <Texte>{renvoi ? t("Un lien vient de partir à {0}.", email) : t("Ton adresse e-mail reste à confirmer : {0}.", email)}</Texte>
      <Texte note>{t("Ouvre le lien envoyé par EvolyFoot Vision. Regarde aussi dans les courriers indésirables.")}</Texte>
      {echec ? <Texte>{echec}</Texte> : null}
      {renvoi ? null : <Bouton libelle={t("Recevoir un nouveau lien")} onPress={() => api.renvoyerConfirmation().then(() => setRenvoi(true), (raison) => setEchec(texteErreur(raison)))} />}
    </View>
  );
}

const styles = StyleSheet.create({
  alerte: { gap: 10, paddingHorizontal: 18, paddingVertical: 14, borderRadius: radii.md, backgroundColor: colors.warnSoft },
});
