import { Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORIES } from "../api";
import { useApi } from "../contexte";
import { EXERCICES, exercice } from "../exercices";
import { Degrade } from "../Degrade";
import { Trace } from "../Icone";
import { colors, fonts, radii } from "../theme";
import { Bientot, Bouton, Carte, Chargement, Erreur, Ligne, Liste, Page, Texte, useDonnees } from "../ui";
import { Preparation, useTutoriel } from "./Passage";
import { t } from "../langue";
import { ChoixEquipe, useGroupe } from "./Equipes";

const MATCH = { nom: t("Filmer un match"), mesures: t("Toute l'équipe, sans plots"), icone: "M4 10h40v28H4ZM24 10v28M24 30a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM4 18h6v12H4M44 18h-6v12h6" };

/** Onglet « Exercices » : la liste, puis le détail de chacun. */
export function EcranExercices({ ouvrir }: { ouvrir: (exercice: string) => void }) {
  return (
    <Page titre={t("Exercices")} sous={t("Choisis un exercice pour voir comment il se passe.")}>
      {EXERCICES.map((un) => (
        <Choix key={un.id} {...un} onPress={un.pret ? () => ouvrir(un.id) : undefined} />
      ))}
      <Text accessibilityRole="header" style={styles.section}>{t("Match")}</Text>
      <Choix {...MATCH} />
    </Page>
  );
}

export function EcranExercice(props: { exercice: string; tester: () => void }) {
  const { nom, objectif, mesures } = exercice(props.exercice);
  const tutoriel = useTutoriel(props.exercice);
  return (
    <Page titre={nom} retour>
      <Carte titre={t("Ce que l'exercice montre")}>
        <Texte>{objectif}</Texte>
        <Texte note>{t("Mesuré : {0}.", mesures)}</Texte>
      </Carte>
      <Bouton
        genre="principal"
        libelle={props.exercice === "endurance" ? t("Choisir le groupe") : t("Tester un joueur")}
        onPress={() => {
          tutoriel.pause();
          props.tester();
        }}
      />
      <Preparation exercice={props.exercice} tutoriel={tutoriel} />
    </Page>
  );
}

/** Depuis la fiche d'un joueur : il ne reste que l'exercice à choisir. */
export function EcranFilmer({ choisir }: { choisir: (exercice: string) => void }) {
  return (
    <Page titre={t("Filmer un test")} sous={t("Choisis l'exercice.")} retour>
      {EXERCICES.map((un) => (
        <Choix key={un.id} {...un} onPress={un.pret ? () => choisir(un.id) : undefined} />
      ))}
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
      {onPress ? <Degrade rayon={17} angle={140} couleurs={["#2a0a35", "#4a0a45"]} /> : null}
      <View>
        <Trace trace={icone} boite={48} taille={48} epaisseur={3} couleur={onPress ? colors.primary : colors.muted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.nom}>{nom}</Text>
        <Text style={styles.mesures}>{mesures}</Text>
      </View>
      {onPress ? null : <Bientot />}
    </Pressable>
  );
}

export function EcranChoixJoueur(props: { exercice: string; choisir: (joueur: string) => void; ajouter: () => void }) {
  const { equipes, effectif: joueurs, equipe, erreur, recharger, tous, ...filtre } = useGroupe();
  return (
    <Page titre={exercice(props.exercice).nom} sous={t("Quel joueur passe ?")} retour recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      <ChoixEquipe equipes={equipes} {...filtre} />
      {joueurs?.length ? (
        <Liste>
          {joueurs.map((joueur, rang) => (
            <Ligne key={joueur.id} premiere={rang === 0} titre={joueur.surnom} droite={<Texte note>{CATEGORIES[joueur.categorie]}</Texte>} onPress={() => props.choisir(joueur.id)} />
          ))}
        </Liste>
      ) : null}
      {joueurs ? <Bouton libelle={t("Ajouter un joueur")} onPress={props.ajouter} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 12, color: colors.ink, fontFamily: fonts.display, fontSize: 25, lineHeight: 26, textTransform: "uppercase" },
  choix: { flexDirection: "row", alignItems: "center", gap: 16, padding: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  pret: { borderColor: colors.primary },
  nom: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 29, textTransform: "uppercase" },
  mesures: { marginTop: 4, color: colors.muted, fontFamily: fonts.text, fontSize: 15, lineHeight: 22 },
});
