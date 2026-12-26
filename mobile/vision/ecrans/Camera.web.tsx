import { Bouton, Page, Texte } from "../ui";
import { t } from "../langue";

/** Le navigateur ne permet pas de fixer la cadence : la caméra guidée n'existe que sur téléphone. */
export function EcranCamera({ fermer }: { joueurId: string; exercice: string; fermer: () => void; ouvrirTest: (id: string) => void }) {
  return (
    <Page titre={t("Caméra")}>
      <Texte>{t("La caméra guidée est disponible dans l'application iPhone et Android.")}</Texte>
      <Bouton libelle={t("Fermer")} onPress={fermer} />
    </Page>
  );
}
