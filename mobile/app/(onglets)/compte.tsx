import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { Avatar } from "../../lib/Avatar";
import { useSession } from "../../lib/session";
import { ChoixLangue, useApi } from "../../vision";
import { envoyerPhoto, supprimerFichier } from "../../vision/envoi";
import { colors, fonts, radii } from "../../vision/theme";
import type { Sauvegarde } from "../../vision/api";
import { Bouton, Carte, Champ, date, Erreur, Lien, Page, Texte, texteErreur, useDonnees } from "../../vision/ui";
import { CONFIDENTIALITE, t } from "../../vision/langue";

const LONGUEUR_MIN = 12;

export default function Compte() {
  const api = useApi();
  const { ouvrir, fermer, photo, setPhoto } = useSession();
  const { donnees: session } = useDonnees(api.session);
  const [renvoi, setRenvoi] = useState(false);
  const [echec, setEchec] = useState<string>();
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [fait, setFait] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string>();

  async function changerPhoto(action: () => Promise<string | null | undefined>) {
    setRefus(undefined);
    setEnvoi(true);
    try {
      const version = await action();
      if (version !== undefined) setPhoto(version);
    } catch (raison) {
      setRefus(texteErreur(raison));
    }
    setEnvoi(false);
  }

  async function choisirPhoto() {
    const { assets } = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!assets?.[0]) return undefined;
    try {
      return await envoyerPhoto(api, assets[0].uri);
    } finally {
      supprimerFichier(assets[0].uri); // copie faite par le sélecteur
    }
  }

  async function changer() {
    if (!actuel || nouveau.length < LONGUEUR_MIN) return setErreur(t("{0} caractères au moins.", LONGUEUR_MIN));
    setErreur(undefined);
    setFait(false);
    setOccupe(true);
    try {
      ouvrir((await api.changerMotDePasse(actuel, nouveau)).jeton);
      setActuel("");
      setNouveau("");
      setFait(true);
    } catch (raison) {
      setErreur(texteErreur(raison));
    }
    setOccupe(false);
  }

  return (
    <Page titre={t("Mon compte")} sous={session?.etat === "connecte" ? session.email : undefined}>
      {session?.etat === "connecte" && session.a_confirmer ? (
        <View accessibilityLiveRegion="polite" style={styles.alerte}>
          <Texte>{renvoi ? t("Un lien vient de partir à {0}.", session.email) : t("Ton adresse e-mail reste à confirmer : {0}.", session.email)}</Texte>
          <Texte note>{t("Ouvre le lien envoyé par EvolyFoot Vision. Regarde aussi dans les courriers indésirables.")}</Texte>
          {echec ? <Texte>{echec}</Texte> : null}
          {renvoi ? null : <Bouton libelle={t("Recevoir un nouveau lien")} onPress={() => api.renvoyerConfirmation().then(() => setRenvoi(true), (raison) => setEchec(texteErreur(raison)))} />}
        </View>
      ) : null}
      <Carte>
        <View style={styles.photo}>
          <Avatar taille={88} />
          <View style={{ flex: 1, gap: 10 }}>
            <Text accessibilityRole="header" style={styles.titre}>
              {t("Ma photo")}
            </Text>
            <View style={styles.rangee}>
              <Bouton style={{ flexGrow: 1 }} libelle={envoi ? t("Envoi…") : photo ? t("Changer") : t("Ajouter une photo")} disabled={envoi} onPress={() => void changerPhoto(choisirPhoto)} />
              {photo ? (
                <Bouton
                  style={{ flexGrow: 1 }}
                  genre="discret"
                  libelle={t("Retirer")}
                  disabled={envoi}
                  onPress={() =>
                    void changerPhoto(async () => {
                      await api.supprimerPhoto();
                      return null;
                    })
                  }
                />
              ) : null}
            </View>
            {refus ? <Erreur texte={refus} /> : null}
          </View>
        </View>
      </Carte>
      {session?.etat === "connecte" && session.admin ? <Bouton libelle={t("Gérer les éducateurs")} onPress={() => void Linking.openURL(`${api.url}/#/educateurs`)} /> : null}
      {session?.etat === "connecte" && session.sauvegarde ? <DerniereCopie sauvegarde={session.sauvegarde} /> : null}
      <Carte espace={16} titre={t("Changer de mot de passe")}>
        <Champ libelle={t("Mot de passe actuel")} autoCapitalize="none" autoComplete="current-password" secureTextEntry onChangeText={setActuel} value={actuel} />
        <Champ
          libelle={t("Nouveau mot de passe")}
          aide={t("{0} caractères au moins.", LONGUEUR_MIN)}
          autoCapitalize="none"
          autoComplete="new-password"
          secureTextEntry
          onChangeText={setNouveau}
          value={nouveau}
        />
        {fait ? <Texte>{t("Mot de passe changé. Tes autres appareils sont déconnectés.")}</Texte> : null}
        {erreur ? <Erreur texte={erreur} /> : null}
        <Bouton genre="principal" libelle={t("Enregistrer")} occupe={occupe} onPress={changer} />
      </Carte>
      <Bouton
        libelle={t("Se déconnecter")}
        onPress={() => {
          // Même sans réseau, ce téléphone oublie le compte.
          api.deconnexion().catch(() => undefined);
          fermer();
        }}
      />
      <ChoixLangue />
      <Lien libelle={t("Politique de confidentialité")} onPress={() => void Linking.openURL(`${api.url}${CONFIDENTIALITE}`)} />
    </Page>
  );
}

/** Pour l'administrateur : date de la dernière copie de nuit, en alerte si elles ne se font plus. */
function DerniereCopie({ sauvegarde: { le, en_retard } }: { sauvegarde: Sauvegarde }) {
  if (en_retard)
    return (
      <View accessibilityLiveRegion="polite" style={styles.alerte}>
        <Texte>{le ? t("Les sauvegardes ne se font plus depuis le {0}.", date(le)) : t("Aucune sauvegarde n'a encore été faite.")}</Texte>
        <Texte note>{t("Préviens la personne qui gère le serveur.")}</Texte>
      </View>
    );
  return le ? <Texte note>{t("Dernière sauvegarde : {0}.", date(le))}</Texte> : null;
}

const styles = StyleSheet.create({
  alerte: { gap: 10, paddingHorizontal: 18, paddingVertical: 14, borderRadius: radii.md, backgroundColor: colors.warnSoft },
  photo: { flexDirection: "row", alignItems: "center", gap: 20 },
  titre: { color: colors.ink, fontFamily: fonts.display, fontSize: 25, lineHeight: 26, textTransform: "uppercase" },
  rangee: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
