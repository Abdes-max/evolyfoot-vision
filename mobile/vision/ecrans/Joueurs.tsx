import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORIES, type Categorie } from "../api";
import { useApi } from "../contexte";
import { colors, fonts } from "../theme";
import { Bouton, Carte, Champ, Chargement, date, Erreur, Ligne, Liste, Page, Resultat, Texte, texteErreur, useDonnees } from "../ui";
import { t } from "../langue";

/** `ajouter` : le formulaire est déjà ouvert ; `ferme` : il vient d'être quitté. */
export function EcranJoueurs({ ajouter = false, ferme, ouvrirJoueur }: { ajouter?: boolean; ferme?: () => void; ouvrirJoueur: (id: string) => void }) {
  const api = useApi();
  const { donnees: joueurs, erreur, recharger } = useDonnees(api.joueurs);
  const [ajout, setAjout] = useState(ajouter);
  function quitter() {
    setAjout(false);
    ferme?.();
  }
  return (
    <Page titre={t("Joueurs")} sous={t("Choisis un joueur pour voir son profil, ses notes et ses tests.")} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      {joueurs?.length === 0 && !ajout ? <Texte vide>{t("Aucun joueur pour l'instant. Ajoute le premier pour commencer.")}</Texte> : null}
      {joueurs?.length ? (
        <Liste>
          {joueurs.map((joueur, rang) => (
            <Ligne
              key={joueur.id}
              premiere={rang === 0}
              titre={joueur.surnom}
              detail={CATEGORIES[joueur.categorie] + (joueur.dernier_test ? t(", testé le {0}", date(joueur.dernier_test.cree_le)) : "")}
              droite={joueur.dernier_test ? <Resultat test={joueur.dernier_test} /> : <Texte note>{t("Pas encore testé")}</Texte>}
              onPress={() => ouvrirJoueur(joueur.id)}
            />
          ))}
        </Liste>
      ) : null}
      {joueurs && ajout ? (
        <NouveauJoueur
          annuler={quitter}
          ajoute={(id) => {
            quitter();
            ouvrirJoueur(id);
          }}
        />
      ) : null}
      {joueurs && !ajout ? <Bouton genre="principal" libelle={t("Ajouter un joueur")} onPress={() => setAjout(true)} /> : null}
    </Page>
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
    <Carte espace={16} titre={t("Nouveau joueur")}>
      <Champ
        libelle={t("Surnom")}
        aide={t("Un surnom suffit, pas de nom de famille. Pour un enfant, il faut l'accord des parents avant de filmer.")}
        autoFocus
        autoComplete="off"
        maxLength={30}
        onChangeText={setSurnom}
        value={surnom}
      />
      <View accessibilityLabel={t("Catégorie")} accessibilityRole="radiogroup">
        <Text style={styles.legende}>{t("Catégorie")}</Text>
        <View style={styles.choix}>
          {(Object.keys(CATEGORIES) as Categorie[]).map((cle) => (
            <Pressable key={cle} accessibilityRole="radio" accessibilityState={{ checked: categorie === cle }} onPress={() => setCategorie(cle)} style={styles.un}>
              <View style={[styles.rond, categorie === cle && { borderColor: colors.primary }]}>{categorie === cle ? <View style={styles.coche} /> : null}</View>
              <Texte>{CATEGORIES[cle]}</Texte>
            </Pressable>
          ))}
        </View>
      </View>
      {erreur ? <Erreur texte={erreur} /> : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Bouton style={{ flex: 1 }} genre="principal" libelle={t("Ajouter")} occupe={occupe} disabled={!surnom.trim()} onPress={ajouter} />
        <Bouton style={{ flex: 1 }} libelle={t("Annuler")} onPress={annuler} />
      </View>
    </Carte>
  );
}

const styles = StyleSheet.create({
  legende: { color: colors.ink, fontFamily: fonts.semi, fontSize: 17, lineHeight: 25 },
  choix: { flexDirection: "row", flexWrap: "wrap", columnGap: 24, rowGap: 4 },
  un: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9 },
  rond: { width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 2, borderColor: colors.muted },
  coche: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
});
