import { router } from "expo-router";
import { useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, type TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Bascule } from "../lib/Bascule";
import { useSession } from "../lib/session";
import { ChoixLangue, useApi } from "../vision";
import { colors } from "../vision/theme";
import { Bouton, Carte, Champ, Erreur, Lien, Page, Texte, texteErreur, useDonnees } from "../vision/ui";
import { CONFIDENTIALITE, t } from "../vision/langue";

export default function Connexion() {
  const api = useApi();
  const { ouvrir } = useSession();
  const { donnees: session } = useDonnees(api.session);
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const [rester, setRester] = useState(true);
  const champEmail = useRef<TextInput>(null);
  const champMotDePasse = useRef<TextInput>(null);
  const emails = session?.etat !== "deconnecte" || session.emails;

  async function connecter() {
    if (!email.trim()) return champEmail.current?.focus();
    if (!motDePasse) return champMotDePasse.current?.focus();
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
    <Page fond logo titre={t("Connexion")} sous={t("Compte éducateur EvolyFoot Vision.")}>
      <Carte espace={16}>
        <Champ
          ref={champEmail}
          libelle={t("E-mail")}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          keyboardType="email-address"
          onChangeText={setEmail}
          textContentType="username"
          value={email}
        />
        <Champ
          ref={champMotDePasse}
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
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: rester }} onPress={() => setRester(!rester)} style={styles.rester}>
          <View style={[styles.case, rester && styles.cochee]}>
            {rester ? (
              <Svg width={14} height={14} viewBox="0 0 14 14">
                <Path d="M2 7.5 5.5 11 12 3" fill="none" stroke={colors.paper} strokeWidth={2.5} />
              </Svg>
            ) : null}
          </View>
          <Texte>{t("Rester connecté")}</Texte>
        </Pressable>
        {erreur ? <Erreur texte={erreur} /> : null}
        <Bouton genre="principal" libelle={t("Se connecter")} occupe={occupe} onPress={connecter} />
      </Carte>
      {emails ? <Bouton genre="lien" libelle={t("Mot de passe oublié ?")} onPress={() => router.push("/mot-de-passe-oublie")} /> : null}
      {session?.etat === "deconnecte" && session.inscription ? (
        <Bascule question={t("Pas encore de compte ?")} action={t("Créer un compte")} onPress={() => router.replace("/inscription")} />
      ) : (
        <View style={{ marginTop: 10 }}>
          <Texte note>{emails ? t("Pas encore de compte : demande à l'administrateur.") : t("Pas de compte, ou mot de passe oublié : demande à l'administrateur.")}</Texte>
        </View>
      )}
      <ChoixLangue />
      <Lien libelle={t("Politique de confidentialité")} onPress={() => void Linking.openURL(`${api.url}${CONFIDENTIALITE}`)} />
    </Page>
  );
}

const styles = StyleSheet.create({
  rester: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 4 },
  case: { width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 3, borderWidth: 1.5, borderColor: colors.muted },
  cochee: { borderColor: colors.primary, backgroundColor: colors.primary },
});
