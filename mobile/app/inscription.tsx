import { router } from "expo-router";
import { useState } from "react";
import { Linking } from "react-native";
import { Bascule } from "../lib/Bascule";
import { useSession } from "../lib/session";
import { ChoixLangue, useApi } from "../vision";
import { Bouton, Carte, Champ, Erreur, Lien, Page, texteErreur } from "../vision/ui";
import { CONFIDENTIALITE, t } from "../vision/langue";

const LONGUEUR_MIN = 12;

export default function Inscription() {
  const api = useApi();
  const { ouvrir } = useSession();
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  async function creer() {
    if (motDePasse.length < LONGUEUR_MIN) return setErreur(t("{0} caractères au moins.", LONGUEUR_MIN));
    setErreur(undefined);
    setOccupe(true);
    try {
      ouvrir((await api.inscrire(code, email, motDePasse)).jeton, true);
    } catch (raison) {
      setErreur(texteErreur(raison));
      setOccupe(false);
    }
  }
  return (
    <Page fond logo titre={t("Créer un compte")} sous={t("Compte éducateur EvolyFoot Vision.")}>
      <Carte espace={16}>
        <Champ libelle={t("E-mail")} autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" onChangeText={setEmail} textContentType="username" value={email} />
        <Champ libelle={t("Mot de passe")} aide={t("{0} caractères au moins.", LONGUEUR_MIN)} autoCapitalize="none" autoComplete="new-password" onChangeText={setMotDePasse} secureTextEntry textContentType="newPassword" value={motDePasse} />
        <Champ libelle={t("Code d'invitation")} aide={t("Donné par l'administrateur.")} autoCapitalize="none" autoComplete="off" autoCorrect={false} onChangeText={setCode} value={code} />
        {erreur ? <Erreur texte={erreur} /> : null}
        <Bouton genre="principal" libelle={t("Créer mon compte")} occupe={occupe} disabled={!email.trim() || !motDePasse || !code.trim()} onPress={creer} />
      </Carte>
      <Bascule question={t("Déjà un compte ?")} action={t("Se connecter")} onPress={() => router.replace("/connexion")} />
      <ChoixLangue />
      <Lien libelle={t("Politique de confidentialité")} onPress={() => void Linking.openURL(`${api.url}${CONFIDENTIALITE}`)} />
    </Page>
  );
}
