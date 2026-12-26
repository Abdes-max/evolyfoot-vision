import { type Href, router } from "expo-router";

/** Ouvre un onglet depuis n'importe quel écran : `dismissTo` ferme les écrans mais ne change pas d'onglet. */
export function allerOnglet(lien: Href) {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(lien);
}
