import { StyleSheet, Text, View } from "react-native";
import { CATEGORIES, type TestResume } from "../api";
import { useApi } from "../contexte";
import { EXERCICES, exercice } from "../exercices";
import { colors, spacing } from "../theme";
import { Barre, Bouton, Carte, Chargement, date, dateCourte, doute, Erreur, kmh, nombre, Page, resume, Supprimer, Texte, useDonnees } from "../ui";
import { FicheProfil } from "./FicheProfil";
import { Ligne } from "./Joueurs";
import { t } from "../langue";

const ETAPES = { plots: t("Plots à placer"), analyse: t("Analyse en cours"), echec: t("Analyse refusée"), termine: "" };

export function EcranJoueur(props: { id: string; filmer: () => void; tester: (exercice: string) => void; ouvrirTest: (id: string) => void; supprime: () => void }) {
  const api = useApi();
  const { donnees: joueur, erreur, recharger } = useDonnees(() => api.joueur(props.id));
  if (!joueur) return <Page titre={t("Joueur")}>{erreur ? <Erreur texte={erreur} reessayer={recharger} /> : <Chargement />}</Page>;
  const fiables = EXERCICES.map(({ id }) => joueur.tests.filter((test) => test.fiable && test.exercice === id));
  return (
    <Page titre={joueur.surnom} sous={CATEGORIES[joueur.categorie]} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      <Bouton genre="principal" libelle={t("Filmer un test")} onPress={props.filmer} />
      {joueur.profil ? <FicheProfil profil={joueur.profil} tests={joueur.tests} tester={props.tester} /> : null}
      {fiables.map((tests) => (tests.length > 1 ? <Progression key={tests[0].exercice} tests={tests} /> : null))}
      {joueur.tests.length === 0 ? <Texte>{t("Aucun test. Le premier servira de point de départ.")}</Texte> : null}
      {[...joueur.tests].reverse().map((test) => (
        <Ligne
          key={test.id}
          titre={exercice(test.exercice).nom}
          detail={date(test.cree_le)}
          resultat={resume(test)}
          etat={ETAPES[test.etape]}
          doute={doute(test.confiance)}
          onPress={() => props.ouvrirTest(test.id)}
        />
      ))}
      <Supprimer
        libelle={t("Supprimer ce joueur")}
        confirmation={t("Supprimer {0}, ses tests et ses vidéos ? C'est définitif.", joueur.surnom)}
        action={async () => {
          await api.supprimerJoueur(props.id);
          props.supprime();
        }}
      />
    </Page>
  );
}

/** Ce que suit la progression de chaque exercice. Une vitesse et un nombre doivent monter, un temps descendre. */
const SUIVIS: Record<string, string> = { sprint: t("Entre parenthèses, le temps à 15 m"), slalom: t("Temps du slalom"), "aller-retour": t("Temps total"), jonglage: t("Touches en 30 s"), passes: t("Passes en 30 s"), "tir-fort": t("Points sur 9"), "tir-faible": t("Points sur 9"), "tir-conduite": t("Points sur 9"), parcours: t("Temps avec pénalités") };

/** Derniers tests fiables d'un exercice. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const sprint = tests[0].exercice === "sprint";
  const monte = sprint || ["jonglage", "passes", "tir-fort", "tir-faible", "tir-conduite"].includes(tests[0].exercice);
  const valeur = (test: TestResume) => (sprint ? test.vitesse_max_m_s! : (test.parcours_s ?? test.temps_total_s ?? test.slalom_s ?? test.touches ?? test.passes ?? test.points)!);
  const record = monte ? Math.max(...tests.map(valeur)) : Math.min(...tests.map(valeur));
  const part = (test: TestResume) => (monte ? (record ? valeur(test) / record : 0) : record / valeur(test));
  return (
    <Carte titre={sprint ? t("Vitesse maximale") : exercice(tests[0].exercice).nom}>
      {recents.map((test) => (
        <View key={test.id} style={styles.rang}>
          <Text style={styles.jour}>{dateCourte(test.cree_le)}</Text>
          <View style={{ flex: 1 }}>
            <Barre part={part(test)} record={part(test) === 1} />
          </View>
          <Text style={styles.temps}>
            {resume(test)!.valeur} {resume(test)!.unite} <Text style={styles.jour}>({resume(test)!.detail})</Text>
          </Text>
        </View>
      ))}
      <Texte note>
        {t("{0}. Record : {1}.", SUIVIS[tests[0].exercice], sprint ? `${kmh(record)} km/h` : monte ? record : `${nombre(record)} s`)}
      </Texte>
    </Carte>
  );
}

const styles = StyleSheet.create({
  rang: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  jour: { color: colors.muted, fontSize: 13.5, minWidth: 40 },
  temps: { color: colors.ink, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"], minWidth: 56, textAlign: "right" },
});
