import { StyleSheet, Text, View } from "react-native";
import { CATEGORIES, type TestResume } from "../api";
import { useApi } from "../contexte";
import { colors, spacing } from "../theme";
import { Barre, Bouton, Carte, Chargement, date, dateCourte, Erreur, nombre, Page, Supprimer, Texte, useDonnees } from "../ui";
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
      <Bouton genre="principal" libelle="Filmer un sprint" onPress={props.filmer} />
      {fiables.length > 1 ? <Progression tests={fiables} /> : null}
      {joueur.tests.length === 0 ? <Texte>Aucun test. Le premier sprint servira de point de départ.</Texte> : null}
      {[...joueur.tests].reverse().map((test) => (
        <Ligne
          key={test.id}
          titre="Sprint 15 m"
          detail={date(test.cree_le)}
          temps={test.temps_15m_s}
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

/** Temps à 15 m des derniers tests fiables. Plus la barre est courte, plus le joueur est rapide. */
function Progression({ tests }: { tests: TestResume[] }) {
  const recents = tests.slice(-6);
  const lent = Math.max(...recents.map((test) => test.temps_15m_s!));
  const record = Math.min(...tests.map((test) => test.temps_15m_s!));
  return (
    <Carte titre="Temps à 15 m">
      {recents.map((test) => (
        <View key={test.id} style={styles.rang}>
          <Text style={styles.jour}>{dateCourte(test.cree_le)}</Text>
          <View style={{ flex: 1 }}>
            <Barre part={test.temps_15m_s! / lent} record={test.temps_15m_s === record} />
          </View>
          <Text style={styles.temps}>{nombre(test.temps_15m_s!)} s</Text>
        </View>
      ))}
      <Texte note>Barre plus courte : course plus rapide. Record : {nombre(record)} s.</Texte>
    </Carte>
  );
}

const styles = StyleSheet.create({
  rang: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  jour: { color: colors.muted, fontSize: 13.5, minWidth: 40 },
  temps: { color: colors.ink, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"], minWidth: 56, textAlign: "right" },
});
