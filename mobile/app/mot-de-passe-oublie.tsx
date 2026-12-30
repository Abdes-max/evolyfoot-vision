import { useState } from "react";
import { useApi } from "../vision";
import { t } from "../vision/langue";
import { Bouton, Carte, Champ, Erreur, Page, Texte, texteErreur } from "../vision/ui";

export default function MotDePasseOublie() {
  const api = useApi();
  const [email, setEmail] = useState("");
  const [envoye, setEnvoye] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string>();
  async function envoyer() {
    setErreur(undefined);
    setOccupe(true);
    try {
      await api.motDePasseOublie(email);
      setEnvoye(true);
    } catch (raison) {
      setErreur(texteErreur(raison));
    }
    setOccupe(false);
  }
  return (
    <Page fond titre={t("Mot de passe oublié")} retour>
      {envoye ? (
        <Carte titre={t("Regarde tes e-mails")}>
          <Texte>{t("Si un compte existe pour {0}, un lien vient de partir. Il est valable 1 heure.", email)}</Texte>
          <Texte note>{t("Rien reçu ? Vérifie les courriers indésirables. Trois demandes par heure au plus.")}</Texte>
        </Carte>
      ) : (
        <Carte espace={16}>
          <Champ libelle={t("E-mail")} autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" onChangeText={setEmail} value={email} />
          {erreur ? <Erreur texte={erreur} /> : null}
          <Bouton genre="principal" libelle={t("Recevoir un lien")} occupe={occupe} disabled={!email.trim()} onPress={envoyer} />
        </Carte>
      )}
    </Page>
  );
}
