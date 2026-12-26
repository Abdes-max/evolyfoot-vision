import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Evolution, JoueurListe } from "../api";
import { useApi } from "../contexte";
import { EXERCICES, exercice } from "../exercices";
import { colors, fonts, radii, spacing } from "../theme";
import { Barre, Bientot, Bouton, Carte, Chargement, dateCourte, doute, Erreur, kmh, Page, resume, Texte, useDonnees } from "../ui";
import { pl, t } from "../langue";

const SEMAINES = 6; // délai conseillé entre deux tests
const TENDANCES: { cle: Evolution; nom: string; couleur: string }[] = [
  { cle: "progrès", nom: t("En progrès"), couleur: colors.success },
  { cle: "stable", nom: t("Stables"), couleur: colors.violet },
  { cle: "recul", nom: t("En recul, à confirmer"), couleur: colors.warn },
];
type Liens = { filmer: () => void; voirJoueurs: () => void; ouvrirJoueur: (id: string) => void; ouvrirTest: (id: string) => void };

export function EcranAccueil(liens: Liens) {
  const api = useApi();
  const { donnees: joueurs, erreur, recharger } = useDonnees(api.joueurs);
  return (
    <Page titre={t("Tableau de bord")} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      {joueurs ? <Cartes joueurs={joueurs} {...liens} /> : null}
    </Page>
  );
}

function Cartes({ joueurs, filmer, voirJoueurs, ouvrirJoueur, ouvrirTest }: { joueurs: JoueurListe[] } & Liens) {
  const tests = joueurs
    .flatMap((joueur) => joueur.tests.filter((test) => test.etape === "termine").map((test) => ({ joueur, test })))
    .sort((a, b) => (a.test.cree_le < b.test.cree_le ? 1 : -1));
  const limite = new Date(Date.now() - SEMAINES * 7 * 86400_000).toISOString();
  const aTester = joueurs.filter((joueur) => !joueur.dernier_test || joueur.dernier_test.cree_le < limite);
  const records = joueurs
    .map((joueur) => ({ joueur, vitesse: Math.max(0, ...joueur.tests.filter((test) => test.fiable && test.exercice === "sprint").map((test) => test.vitesse_max_m_s!)) }))
    .filter(({ vitesse }) => vitesse > 0)
    .sort((a, b) => b.vitesse - a.vitesse);
  const suivis = joueurs.filter((joueur) => joueur.evolution);
  return (
    <>
      <View style={styles.vedette}>
        <View style={styles.rang}>
          <Chiffre nom={t("Joueurs")} valeur={String(joueurs.length)} />
          <Chiffre nom={t("Tests")} valeur={String(tests.length)} />
          <Chiffre nom={t("Record km/h")} valeur={records[0] ? kmh(records[0].vitesse) : "–"} />
        </View>
        <Bouton genre="principal" libelle={joueurs.length ? t("Filmer un test") : t("Ajouter un premier joueur")} onPress={joueurs.length ? filmer : voirJoueurs} />
      </View>

      {joueurs.length > 0 ? (
        <Carte titre={t("Joueurs testés")}>
          <Text style={styles.fort}>
            {t("{0} / {1} depuis moins de {2} semaines", joueurs.length - aTester.length, joueurs.length, SEMAINES)}
          </Text>
          <Barre part={1 - aTester.length / joueurs.length} record />
          {aTester.length > 0 ? (
            <View style={styles.puces}>
              <Texte note>{t("À tester :")}</Texte>
              {aTester.slice(0, 6).map((joueur) => (
                <Pressable key={joueur.id} accessibilityRole="button" onPress={() => ouvrirJoueur(joueur.id)} style={styles.puce}>
                  <Text style={styles.nom}>{joueur.surnom}</Text>
                </Pressable>
              ))}
              {aTester.length > 6 ? <Texte note>+ {aTester.length - 6}</Texte> : null}
            </View>
          ) : null}
        </Carte>
      ) : null}

      <Carte titre={t("Progression")} detail={t("Sprint 15 m")}>
        {suivis.length === 0 ? <Texte note>{t("Il faut deux sprints fiables par joueur pour voir une évolution.")}</Texte> : null}
        {suivis.length > 0
          ? TENDANCES.map(({ cle, nom, couleur }) => {
              const groupe = suivis.filter((joueur) => joueur.evolution === cle);
              return (
                <View key={cle} style={styles.rang}>
                  <View style={[styles.point, { backgroundColor: couleur }]} />
                  <View style={{ flex: 1 }}>
                    <Texte>{nom}</Texte>
                    {groupe.length > 0 ? <Texte note>{groupe.map((joueur) => joueur.surnom).join(", ")}</Texte> : null}
                  </View>
                  <Text style={styles.valeur}>{groupe.length}</Text>
                </View>
              );
            })
          : null}
      </Carte>

      <Carte titre={t("Meilleures vitesses")} detail={t("Sprint 15 m")}>
        {records.length === 0 ? <Texte note>{t("Le premier sprint fiable apparaîtra ici.")}</Texte> : null}
        {records.slice(0, 5).map(({ joueur, vitesse }) => (
          <Rang key={joueur.id} onPress={() => ouvrirJoueur(joueur.id)}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <View style={styles.rang}>
                <Text style={[styles.nom, { flex: 1 }]}>{joueur.surnom}</Text>
                <Text style={styles.valeur}>
                  {kmh(vitesse)} <Text style={styles.unite}>km/h</Text>
                </Text>
              </View>
              <Barre part={vitesse / records[0].vitesse} />
            </View>
          </Rang>
        ))}
      </Carte>

      <Carte titre={t("Derniers tests")}>
        {tests.length === 0 ? <Texte note>{t("Aucun test pour l'instant.")}</Texte> : null}
        {tests.slice(0, 5).map(({ joueur, test }) => (
          <Rang key={test.id} onPress={() => ouvrirTest(test.id)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.nom}>{joueur.surnom}</Text>
              <Text style={styles.unite}>
                <Text style={{ color: colors.primary }}>{exercice(test.exercice).nom}</Text> {dateCourte(test.cree_le)}
                {doute(test.confiance) ? <Text style={{ color: colors.warn }}> {doute(test.confiance)}</Text> : null}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={styles.valeur}>
                {resume(test)?.valeur} <Text style={styles.unite}>{resume(test)?.unite}</Text>
              </Text>
              <Text style={styles.unite}>({resume(test)?.detail})</Text>
            </View>
          </Rang>
        ))}
      </Carte>

      <Carte titre={t("Exercices")}>
        {EXERCICES.map(({ id, nom, pret }) => {
          const faits = tests.filter(({ test }) => test.exercice === id).length;
          return (
            <View key={id} style={styles.rang}>
              <View style={{ flex: 1 }}>
                <Texte>{nom}</Texte>
              </View>
              {pret ? <Texte note>{pl(faits, "{0} test", "{0} tests")}</Texte> : <Bientot />}
            </View>
          );
        })}
      </Carte>
    </>
  );
}

const Rang = ({ onPress, children }: { onPress: () => void; children: ReactNode }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.rang, { minHeight: 48 }, pressed && { opacity: 0.6 }]}>
    {children}
  </Pressable>
);

const Chiffre = ({ nom, valeur }: { nom: string; valeur: string }) => (
  <View accessible style={{ flex: 1, alignItems: "center" }}>
    <Text style={styles.unite}>{nom}</Text>
    <Text style={styles.chiffre}>{valeur}</Text>
  </View>
);

const styles = StyleSheet.create({
  vedette: { gap: spacing.md, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.highlight },
  rang: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  chiffre: { color: colors.ink, fontFamily: fonts.display, fontSize: 38, lineHeight: 44 },
  fort: { color: colors.ink, fontSize: 16, fontWeight: "800" },
  nom: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  valeur: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 28 },
  unite: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  point: { width: 10, height: 10, borderRadius: 5 },
  puces: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  puce: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.md, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.line },
});
