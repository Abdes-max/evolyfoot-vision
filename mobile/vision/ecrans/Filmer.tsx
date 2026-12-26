import { Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORIES } from "../api";
import { useApi } from "../contexte";
import { EXERCICES, exercice } from "../exercices";
import { Trace } from "../Icone";
import { colors, fonts, radii, spacing } from "../theme";
import { Bientot, Bouton, Carte, Chargement, Erreur, Page, Texte, useDonnees } from "../ui";
import { Ligne } from "./Joueurs";
import { Preparation, useTutoriel } from "./Passage";
import { t } from "../langue";

const MATCH = { nom: t("Filmer un match"), mesures: t("Toute l'équipe, sans plots"), icone: "M4 10h40v28H4ZM24 10v28M24 30a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM4 18h6v12H4M44 18h-6v12h6" };

/** Onglet « Exercices » : la liste, puis le détail de chacun. */
export function EcranExercices({ ouvrir }: { ouvrir: (exercice: string) => void }) {
  return (
    <Page titre={t("Exercices")} sous={t("Choisis un exercice pour voir comment il se passe.")}>
      {EXERCICES.map((un) => (
        <Choix key={un.id} {...un} onPress={un.pret ? () => ouvrir(un.id) : undefined} />
      ))}
    </Page>
  );
}

export function EcranExercice(props: { exercice: string; tester: () => void }) {
  const { nom, objectif, mesures } = exercice(props.exercice);
  const tutoriel = useTutoriel(props.exercice);
  return (
    <Page titre={nom}>
      <Carte titre={t("Ce que l'exercice montre")}>
        <Texte>{objectif}</Texte>
        <Texte note>{t("Mesuré : {0}.", mesures)}</Texte>
      </Carte>
      <Bouton
        genre="principal"
        libelle={t("Tester un joueur")}
        onPress={() => {
          tutoriel.pause();
          props.tester();
        }}
      />
      <Preparation exercice={props.exercice} tutoriel={tutoriel} />
    </Page>
  );
}

/** Choix de l'exercice. `match` : montre aussi le match, qui ne concerne pas un seul joueur. */
export function EcranFilmer({ choisir, match }: { choisir: (exercice: string) => void; match?: boolean }) {
  return (
    <Page titre={t("Filmer un test")} sous={t("Choisis l'exercice.")}>
      {EXERCICES.map((un) => (
        <Choix key={un.id} {...un} onPress={un.pret ? () => choisir(un.id) : undefined} />
      ))}
      {match ? (
        <>
          <Text accessibilityRole="header" style={styles.section}>{t("Match")}</Text>
          <Choix {...MATCH} />
        </>
      ) : null}
    </Page>
  );
}

function Choix({ nom, mesures, icone, onPress }: { nom: string; mesures: string; icone: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.choix, onPress && styles.pret, pressed && { opacity: 0.6 }]}
    >
      <Trace trace={icone} boite={48} taille={44} epaisseur={3} couleur={onPress ? colors.primary : colors.muted} />
      <View style={{ flex: 1 }}>
        <Text style={styles.nom}>{nom}</Text>
        <Texte note>{mesures}</Texte>
      </View>
      {onPress ? null : <Bientot />}
    </Pressable>
  );
}

export function EcranChoixJoueur(props: { exercice: string; choisir: (joueur: string) => void; ajouter: () => void }) {
  const api = useApi();
  const { donnees: joueurs, erreur, recharger } = useDonnees(api.joueurs);
  return (
    <Page titre={exercice(props.exercice).nom} sous={t("Quel joueur passe ?")} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      {joueurs?.map((joueur) => (
        <Ligne key={joueur.id} titre={joueur.surnom} detail={CATEGORIES[joueur.categorie]} onPress={() => props.choisir(joueur.id)} />
      ))}
      {joueurs ? <Bouton libelle={t("Ajouter un joueur")} onPress={props.ajouter} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, textTransform: "uppercase", marginTop: spacing.sm },
  choix: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 92, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  pret: { borderColor: colors.primary, backgroundColor: colors.highlight },
  nom: { color: colors.ink, fontFamily: fonts.display, fontSize: 22, lineHeight: 26, textTransform: "uppercase" },
});
