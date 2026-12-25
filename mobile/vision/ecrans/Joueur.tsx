import { StyleSheet, Text, View } from "react-native";
import { CATEGORIES, type TestResume } from "../api";
import { useApi } from "../contexte";
import { exercice } from "../exercices";
import { colors, spacing } from "../theme";
import { Barre, Bouton, Carte, Chargement, date, dateCourte, Erreur, kmh, nombre, Page, Supprimer, Texte, useDonnees } from "../ui";
import { Ligne } from "./Joueurs";

const ETAPES = { plots: "Plots à placer", analyse: "Analyse en cours", echec: "Analyse refusée", termine: "" };

export function EcranJoueur(props: { id: string; filmer: () => void; ouvrirTest: (id: string) => void; supprime: () => void }) {
  const api = useApi();
  const { donnees: joueur, erreur, recharger } = useDonnees(() => api.joueur(props.id));
  if (!joueur) return <Page titre="Joueur">{erreur ? <Erreur texte={erreur} reessayer={recharger} /> : <Chargement />}</Page>;
  const fiables = joueur.tests.filter((test) => test.fiable && test.temps_15m_s !== null);
  return (
    <Page titre={joueur.surnom} sous={CATEGORIES[joueur.categorie]} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      <Bouton genre="principal" libelle="Filmer un test" onPress={props.filmer} />
      {fiables.length > 1 ? <Progression tests={fiables} /> : null}
      {joueur.tests.length === 0 ? <Texte>Aucun test. Le premier servira de point de départ.</Texte> : null}
      {[...joueur.tests].reverse().map((test) => (
        <Ligne
          key={test.id}
          titre={exercice(test.exercice).nom}
          detail={date(test.cree_le)}
          temps={test.temps_15m_s}
          vitesse={test.vitesse_max_m_s}
          etat={ETAPES[test.etape]}
          douteux={!test.fiable}
          onPress={() => props.ouvrirTest(test.id)}
        />
      ))}
      <Supprimer
        libelle="Supprimer ce joueur"
        confirmation={`Supprimer ${joueur.surnom}, ses tests et ses vidéos ? C'est définitif.`}
        action={async () => {
          await api.supprimerJoueur(props.id);
          props.supprime();
        }}
      />
    </Page>
  );
}

/** Vitesse maximale des derniers tests fiables. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const record = Math.max(...tests.map((test) => test.vitesse_max_m_s!));
  return (
    <Carte titre="Vitesse maximale">
      {recents.map((test) => (
        <View key={test.id} style={styles.rang}>
          <Text style={styles.jour}>{dateCourte(test.cree_le)}</Text>
          <View style={{ flex: 1 }}>
            <Barre part={test.vitesse_max_m_s! / record} record={test.vitesse_max_m_s === record} />
          </View>
          <Text style={styles.temps}>
            {kmh(test.vitesse_max_m_s!)} km/h <Text style={styles.jour}>({nombre(test.temps_15m_s!)} s)</Text>
          </Text>
        </View>
      ))}
      <Texte note>Entre parenthèses, le temps à 15 m. Record : {kmh(record)} km/h.</Texte>
    </Carte>
  );
}

const styles = StyleSheet.create({
  rang: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  jour: { color: colors.muted, fontSize: 13.5, minWidth: 40 },
  temps: { color: colors.ink, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"], minWidth: 56, textAlign: "right" },
});
