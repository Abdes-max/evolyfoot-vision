import { useState } from "react";
import { Image, Linking, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "../lib/session";
import { ChoixLangue, useApi } from "../vision";
import { colors, fonts, spacing } from "../vision/theme";
import { Bouton, Champ, Erreur, Page, texteErreur } from "../vision/ui";
import { CONFIDENTIALITE, t } from "../vision/langue";

export default function Connexion() {
  const api = useApi();
  const { ouvrir } = useSession();
  const haut = useSafeAreaInsets().top;
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const [rester, setRester] = useState(true);
  const [info, setInfo] = useState<string>();

  async function oublie() {
    setErreur(undefined);
    setInfo(undefined);
    if (!email.trim()) return setErreur(t("Écris d'abord ton adresse e-mail ci-dessus."));
    try {
      await api.motDePasseOublie(email);
      setInfo(t("Si un compte existe pour cette adresse, un lien vient de partir. Il est valable 1 heure."));
    } catch (raison) {
      setErreur(texteErreur(raison));
    }
  }

  async function connecter() {
    setErreur(undefined);
    setOccupe(true);
    try {
      ouvrir((await api.connexion(email, motDePasse, rester)).jeton, rester);
    } catch (raison) {
      const session = await api.session().catch(() => null);
      setErreur(
        session?.etat === "installation"
          ? t("Aucun compte n'existe encore. Crée d'abord le compte administrateur sur le site d'EvolyFoot Vision.")
          : texteErreur(raison),
      );
      setOccupe(false);
    }
  }

  return (
    <View style={{ flex: 1, paddingTop: haut + spacing.xl, backgroundColor: colors.paper }}>
      <View style={styles.marque}>
        <Image source={require("../assets/auth-logo.png")} style={styles.logo} />
        <Text style={styles.nom}>EvolyFoot Vision</Text>
      </View>
      <Page titre={t("Connexion")} sous={t("Filme tes joueurs, mesure et suis leurs progrès.")}>
        <Champ
          libelle={t("Adresse e-mail")}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          keyboardType="email-address"
          onChangeText={setEmail}
          textContentType="username"
          value={email}
        />
        <Champ
          libelle={t("Mot de passe")}
          autoCapitalize="none"
          autoComplete="current-password"
          onChangeText={setMotDePasse}
          onSubmitEditing={connecter}
          returnKeyType="go"
          secureTextEntry
          textContentType="password"
          value={motDePasse}
        />
        <View style={styles.rester}>
          <Text style={styles.libelle}>{t("Rester connecté")}</Text>
          <Switch
            accessibilityLabel={t("Rester connecté")}
            onValueChange={setRester}
            thumbColor={colors.ink}
            trackColor={{ true: colors.action, false: colors.line }}
            value={rester}
          />
        </View>
        {info ? (
          <Text accessibilityLiveRegion="polite" style={styles.libelle}>
            {info}
          </Text>
        ) : null}
        {erreur ? <Erreur texte={erreur} /> : null}
        <Bouton genre="principal" libelle={t("Se connecter")} occupe={occupe} disabled={!email.trim() || !motDePasse} onPress={connecter} />
        <Bouton genre="discret" libelle={t("Mot de passe oublié ?")} onPress={oublie} />
        <Text style={styles.aide}>{t("Ton compte est créé par l'administrateur.")}</Text>
        <ChoixLangue />
        <Bouton genre="discret" libelle={t("Politique de confidentialité")} onPress={() => void Linking.openURL(`${api.url}${CONFIDENTIALITE}`)} />
      </Page>
    </View>
  );
}

const styles = StyleSheet.create({
  marque: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, marginBottom: spacing.md },
  logo: { width: 48, height: 48, borderRadius: 12 },
  nom: { color: colors.ink, fontFamily: fonts.display, fontSize: 24 },
  rester: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  libelle: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  aide: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
});
