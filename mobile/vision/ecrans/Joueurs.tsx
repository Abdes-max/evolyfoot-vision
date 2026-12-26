import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORIES, type Categorie } from "../api";
import { useApi } from "../contexte";
import { colors, fonts, radii, spacing } from "../theme";
import { Bouton, Carte, Champ, Chargement, date, doute, Erreur, Page, type Resume, resume, Texte, texteErreur, useDonnees } from "../ui";
import { t } from "../langue";

export function EcranJoueurs({ ouvrirJoueur }: { ouvrirJoueur: (id: string) => void }) {
  const api = useApi();
  const { donnees: joueurs, erreur, recharger } = useDonnees(api.joueurs);
  const [ajout, setAjout] = useState(false);
  return (
    <Page titre={t("Joueurs")} sous={t("Choisis un joueur pour voir son profil, ses notes et ses tests.")} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      {joueurs?.length === 0 && !ajout ? <Texte>{t("Aucun joueur pour l'instant. Ajoute le premier pour commencer.")}</Texte> : null}
      {joueurs?.map((joueur) => (
        <Ligne
          key={joueur.id}
          titre={joueur.surnom}
          detail={CATEGORIES[joueur.categorie] + (joueur.dernier_test ? t(", testé le {0}", date(joueur.dernier_test.cree_le)) : "")}
          resultat={joueur.dernier_test && resume(joueur.dernier_test)}
          etat={joueur.dernier_test ? doute(joueur.dernier_test.confiance) : t("Pas encore testé")}
          onPress={() => ouvrirJoueur(joueur.id)}
        />
      ))}
      {joueurs && ajout ? (
        <NouveauJoueur
          annuler={() => setAjout(false)}
          ajoute={(id) => {
            setAjout(false);
            ouvrirJoueur(id);
          }}
        />
      ) : null}
      {joueurs && !ajout ? <Bouton genre="principal" libelle={t("Ajouter un joueur")} onPress={() => setAjout(true)} /> : null}
    </Page>
  );
}

export function Ligne(props: { titre: string; detail: string; resultat: Resume | null; etat: string; doute?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} style={({ pressed }) => [styles.ligne, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.nom}>{props.titre}</Text>
        <Text style={styles.detail}>{props.detail}</Text>
      </View>
      {!props.resultat ? (
        <Text style={styles.detail}>{props.etat}</Text>
      ) : (
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.temps}>{props.resultat.valeur} {props.resultat.unite}</Text>
          <Text style={styles.detail}>({props.resultat.detail})</Text>
          {props.doute ? <Text style={{ color: colors.warn, fontSize: 13 }}>{props.doute}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

function NouveauJoueur({ annuler, ajoute }: { annuler: () => void; ajoute: (id: string) => void }) {
  const api = useApi();
  const [surnom, setSurnom] = useState("");
  const [categorie, setCategorie] = useState<Categorie>("u10");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  async function ajouter() {
    setOccupe(true);
    try {
      ajoute((await api.ajouterJoueur(surnom, categorie)).id);
    } catch (raison) {
      setErreur(texteErreur(raison));
      setOccupe(false);
    }
  }
  return (
    <Carte titre={t("Nouveau joueur")}>
      <Champ
        libelle={t("Surnom")}
        aide={t("Un surnom suffit, pas de nom de famille. Pour un enfant, il faut l'accord des parents avant de filmer.")}
        autoFocus
        autoComplete="off"
        maxLength={30}
        onChangeText={setSurnom}
        value={surnom}
      />
      <View accessibilityLabel={t("Catégorie")} accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
        <Text style={styles.detail}>{t("Catégorie")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {(Object.keys(CATEGORIES) as Categorie[]).map((cle) => (
            <Pressable
              key={cle}
              accessibilityRole="radio"
              accessibilityState={{ checked: categorie === cle }}
              onPress={() => setCategorie(cle)}
              style={[styles.choix, categorie === cle && styles.choisi]}
            >
              <Text style={[styles.nom, categorie === cle && { color: colors.primary }]}>{CATEGORIES[cle]}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {erreur ? <Erreur texte={erreur} /> : null}
      <Bouton genre="principal" libelle={t("Ajouter")} occupe={occupe} disabled={!surnom.trim()} onPress={ajouter} />
      <Bouton libelle={t("Annuler")} onPress={annuler} />
    </Carte>
  );
}

const styles = StyleSheet.create({
  ligne: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  nom: { color: colors.ink, fontSize: 16, fontWeight: "800" },
  detail: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  temps: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 28 },
  choix: { flexGrow: 1, flexBasis: "40%", minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line },
  choisi: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
});
