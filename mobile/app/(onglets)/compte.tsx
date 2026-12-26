import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, View } from "react-native";
import { Avatar } from "../../lib/Avatar";
import { useSession } from "../../lib/session";
import { ChoixLangue, useApi } from "../../vision";
import { envoyerPhoto, supprimerFichier } from "../../vision/envoi";
import { spacing } from "../../vision/theme";
import { Bouton, Carte, Champ, Erreur, Page, Texte, texteErreur, useDonnees } from "../../vision/ui";
import { CONFIDENTIALITE, t } from "../../vision/langue";

const LONGUEUR_MIN = 12;

export default function Compte() {
  const api = useApi();
  const { ouvrir, fermer, photo, setPhoto } = useSession();
  const { donnees: session } = useDonnees(api.session);
  const [renvoi, setRenvoi] = useState<string>();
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
        <Carte titre={t("Adresse à confirmer")}>
          <Texte>{renvoi ?? t("Ouvre le lien reçu par e-mail pour confirmer ton adresse.")}</Texte>
          <Bouton
            libelle={t("Renvoyer le lien")}
            disabled={renvoi !== undefined}
            onPress={() =>
              api.renvoyerConfirmation().then(
                () => setRenvoi(t("Un lien vient de partir. Il est valable 48 heures.")),
                (raison) => setErreur(texteErreur(raison)),
              )
            }
          />
        </Carte>
      ) : null}
      <Carte titre={t("Ma photo")}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Avatar taille={80} />
          <View style={{ flex: 1, gap: spacing.sm }}>
            <Bouton libelle={photo ? t("Changer") : t("Ajouter une photo")} occupe={envoi} onPress={() => void changerPhoto(choisirPhoto)} />
            {photo ? (
              <Bouton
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
        </View>
        {refus ? <Erreur texte={refus} /> : null}
      </Carte>
      <Carte titre={t("Changer le mot de passe")}>
        <Champ libelle={t("Mot de passe actuel")} autoCapitalize="none" autoComplete="current-password" secureTextEntry onChangeText={setActuel} value={actuel} />
        <Champ
          libelle={t("Nouveau mot de passe")}
          aide={t("{0} caractères au moins. Tes autres appareils seront déconnectés.", LONGUEUR_MIN)}
          autoCapitalize="none"
          autoComplete="new-password"
          secureTextEntry
          onChangeText={setNouveau}
          value={nouveau}
        />
        {erreur ? <Erreur texte={erreur} /> : null}
        {fait ? <Texte>{t("Mot de passe changé.")}</Texte> : null}
        <Bouton genre="principal" libelle={t("Changer")} occupe={occupe} disabled={!actuel || nouveau.length < LONGUEUR_MIN} onPress={changer} />
      </Carte>
      {session?.etat === "connecte" && session.admin ? <Texte note>{t("Les comptes des éducateurs se gèrent sur le site.")}</Texte> : null}
      <Bouton
        libelle={t("Se déconnecter")}
        onPress={() => {
          // Même sans réseau, ce téléphone oublie le compte.
          api.deconnexion().catch(() => undefined);
          fermer();
        }}
      />
      <ChoixLangue />
      <Bouton genre="discret" libelle={t("Politique de confidentialité")} onPress={() => void Linking.openURL(`${api.url}${CONFIDENTIALITE}`)} />
    </Page>
  );
}
