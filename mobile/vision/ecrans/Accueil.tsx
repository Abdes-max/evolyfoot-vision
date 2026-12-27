import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import type { Evolution, JoueurListe } from "../api";
import { AConfirmer } from "../AConfirmer";
import { useApi } from "../contexte";
import { Degrade } from "../Degrade";
import { EXERCICES, exercice } from "../exercices";
import { colors, fonts, radii, spacing } from "../theme";
import { Barre, Bientot, Bouton, Carte, Chargement, dateCourte, Erreur, kmh, Logo, nombre, Page, Resultat, Texte, useDonnees } from "../ui";
import { pl, t } from "../langue";
import { ChoixEquipe, useGroupe } from "./Equipes";

const SEMAINES = 6; // délai conseillé entre deux tests
const TENDANCES: { cle: Evolution; nom: string; couleur: string }[] = [
  { cle: "progrès", nom: t("En progrès"), couleur: colors.success },
  { cle: "stable", nom: t("Stables"), couleur: colors.violet },
  { cle: "recul", nom: t("En recul, à confirmer"), couleur: colors.warn },
];
type Liens = { filmer: () => void; voirJoueurs: () => void; ajouter: () => void; ouvrirJoueur: (id: string) => void; ouvrirTest: (id: string) => void };

export function EcranAccueil(liens: Liens) {
  const api = useApi();
  const { donnees: session } = useDonnees(api.session);
  const { equipes, effectif: joueurs, equipe, erreur, recharger, tous, ...filtre } = useGroupe();
  return (
    <Page titre={t("Tableau de bord")} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      {session?.etat === "connecte" && session.a_confirmer ? <AConfirmer email={session.email} /> : null}
      <ChoixEquipe equipes={equipes} {...filtre} />
      {joueurs ? <Cartes joueurs={joueurs} equipe={equipe?.nom} {...liens} /> : null}
    </Page>
  );
}

function Cartes({ joueurs, equipe, filmer, voirJoueurs, ajouter, ouvrirJoueur, ouvrirTest }: { joueurs: JoueurListe[]; equipe?: string } & Liens) {
  const tests = joueurs
    .flatMap((joueur) => joueur.tests.filter((test) => test.etape === "termine").map((test) => ({ joueur, test })))
    .sort((a, b) => (a.test.cree_le < b.test.cree_le ? 1 : -1));
  const limite = new Date(Date.now() - SEMAINES * 7 * 86400_000).toISOString();
  const recents = joueurs.filter((joueur) => joueur.dernier_test && joueur.dernier_test.cree_le >= limite);
  const aTester = joueurs.filter((joueur) => !recents.includes(joueur));
  const records = joueurs
    .map((joueur) => ({ joueur, vitesse: Math.max(0, ...joueur.tests.filter((test) => test.fiable && test.exercice === "sprint").map((test) => test.vitesse_max_m_s!)) }))
    .filter(({ vitesse }) => vitesse > 0)
    .sort((a, b) => b.vitesse - a.vitesse);
  const suivis = joueurs.filter((joueur) => joueur.evolution);
  const large = useWindowDimensions().width > 480;
  return (
    <>
      <View style={[styles.affiche, large && { alignItems: "center", gap: 24 }]}>
        <Degrade rayon={17} angle={120} couleurs={["#150a33", "#3a1470"]} halo={{ x: 1, rx: 0.48, ry: 0.84, couleur: "#b26bff", opacite: 0.4 }} />
        <View style={[styles.logo, { borderRadius: large ? 24 : 15 }]}>
          <Logo taille={large ? 104 : 60} rayon={large ? 24 : 15} />
        </View>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={[styles.slogan, large && { fontSize: 34, lineHeight: 36 }]}>
            {t("Filme. Mesure. Fais progresser.")}
          </Text>
          <Texte>{t("Un téléphone, quelques plots : des mesures pour chaque joueur, et quoi travailler ensuite.")}</Texte>
          <Bouton
            genre="principal"
            style={{ alignSelf: "flex-start", paddingHorizontal: 28, marginTop: 14 }}
            libelle={joueurs.length ? t("Filmer un test") : t("Ajouter un premier joueur")}
            onPress={joueurs.length ? filmer : ajouter}
          />
        </View>
      </View>

      <View style={styles.vedette}>
        <Degrade rayon={17} angle={140} couleurs={["#2a0a35", "#4a0a45"]} />
        <Text accessibilityRole="header" style={styles.titre}>
          {equipe ?? t("Résumé du groupe")}
        </Text>
        <View style={styles.chiffres}>
          <Chiffre nom={t("Joueurs")} valeur={String(joueurs.length)} />
          <Chiffre nom={t("Tests")} valeur={String(tests.length)} />
          <Chiffre nom={t("Record km/h")} valeur={records[0] ? kmh(records[0].vitesse) : "–"} />
        </View>
        <Pressable accessibilityRole="button" onPress={ajouter} style={({ pressed }) => [styles.ajouter, pressed && { opacity: 0.6 }]}>
          <View style={styles.plus}>
            <Text style={styles.signe}>+</Text>
          </View>
          <Text style={styles.signe}>{t("Ajouter un joueur")}</Text>
        </Pressable>
      </View>

      <Carte espace={14} titre={t("Joueurs testés")}>
        <View style={styles.suivi}>
          <Anneau part={joueurs.length ? recents.length / joueurs.length : 0} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.fort}>
              {recents.length} / {pl(joueurs.length, "{0} joueur", "{0} joueurs")}
            </Text>
            <Texte note>{t("Testés depuis moins de {0} semaines.", SEMAINES)}</Texte>
          </View>
        </View>
        {aTester.length > 0 ? (
          <View style={styles.puces}>
            <Texte note>{t("À tester :")}</Texte>
            {aTester.slice(0, 6).map((joueur) => (
              <Puce key={joueur.id} texte={joueur.surnom} onPress={() => ouvrirJoueur(joueur.id)} />
            ))}
            {aTester.length > 6 ? <Puce texte={`+ ${aTester.length - 6}`} onPress={voirJoueurs} /> : null}
          </View>
        ) : null}
      </Carte>

      <Carte espace={14} titre={t("Exercices")} lien={filmer}>
        <View>
          {EXERCICES.map(({ id, nom, pret }, rang) => {
            const faits = tests.filter(({ test }) => test.exercice === id).length;
            return (
              <View key={id} style={[styles.atelier, rang > 0 && styles.separe]}>
                <View style={{ flex: 1 }}>
                  <Texte>{nom}</Texte>
                </View>
                {pret ? <Texte note>{pl(faits, "{0} test", "{0} tests")}</Texte> : <Bientot />}
              </View>
            );
          })}
        </View>
      </Carte>

      <Carte espace={14} titre={t("Progression")} detail={t("Sprint 15 m")}>
        {suivis.length === 0 ? (
          <Vide>{t("Il faut deux sprints fiables par joueur pour voir une évolution.")}</Vide>
        ) : (
          <View>
            <View accessible={false} style={styles.reparti}>
              {TENDANCES.map(({ cle, couleur }) => {
                const part = suivis.filter((joueur) => joueur.evolution === cle).length;
                return part > 0 ? <View key={cle} style={{ flex: part, borderRadius: 6, backgroundColor: couleur }} /> : null;
              })}
            </View>
            <View style={{ gap: 10 }}>
              {TENDANCES.map(({ cle, nom, couleur }) => {
                const groupe = suivis.filter((joueur) => joueur.evolution === cle);
                return (
                  <View key={cle} style={styles.tendance}>
                    <Text style={styles.nombre}>{groupe.length}</Text>
                    <View style={[styles.point, { backgroundColor: couleur }]} />
                    <View style={{ flex: 1 }}>
                      <Texte>{nom}</Texte>
                      {groupe.length > 0 ? <Texte note>{groupe.map((joueur) => joueur.surnom).join(", ")}</Texte> : null}
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={{ marginTop: 10 }}>
              <Texte note>{t("Vitesse maximale, entre les deux derniers sprints fiables.")}</Texte>
            </View>
          </View>
        )}
      </Carte>

      <Carte espace={14} titre={t("Meilleures vitesses")} detail={t("Sprint 15 m")}>
        {records.length === 0 ? (
          <Vide>{t("Le premier sprint fiable apparaîtra ici.")}</Vide>
        ) : (
          <View>
            {records.slice(0, 5).map(({ joueur, vitesse }) => (
              <Pressable key={joueur.id} accessibilityRole="button" onPress={() => ouvrirJoueur(joueur.id)} style={({ pressed }) => [styles.record, pressed && { opacity: 0.6 }]}>
                <View style={styles.rang}>
                  <Text style={[styles.nom, { flex: 1, fontFamily: fonts.semi }]}>{joueur.surnom}</Text>
                  <Text style={styles.valeur}>
                    {kmh(vitesse)}
                    <Text style={styles.unite}> km/h</Text>
                  </Text>
                </View>
                <Barre part={vitesse / records[0].vitesse} />
              </Pressable>
            ))}
          </View>
        )}
      </Carte>

      <Carte espace={14} titre={t("Derniers tests")} lien={tests.length > 0 ? voirJoueurs : undefined}>
        {tests.length === 0 ? (
          <Vide>{t("Aucun test pour l'instant.")}</Vide>
        ) : (
          <View>
            {tests.slice(0, 5).map(({ joueur, test }, rang) => (
              <Pressable key={test.id} accessibilityRole="button" onPress={() => ouvrirTest(test.id)} style={({ pressed }) => [styles.fil, rang > 0 && styles.separe, pressed && { opacity: 0.6 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nom}>{joueur.surnom}</Text>
                  <Texte note>
                    <Text style={styles.categorie}>{exercice(test.exercice).nom}</Text> {dateCourte(test.cree_le)}
                  </Texte>
                </View>
                <Resultat test={test} />
              </Pressable>
            ))}
          </View>
        )}
      </Carte>
    </>
  );
}

const Vide = ({ children }: { children: ReactNode }) => <Text style={styles.vide}>{children}</Text>;

const Puce = ({ texte, onPress }: { texte: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={styles.puce}>
    <Text style={[styles.unite, { color: colors.ink }]}>{texte}</Text>
  </Pressable>
);

const Chiffre = ({ nom, valeur }: { nom: string; valeur: string }) => (
  <View accessible style={{ flex: 1, alignItems: "center" }}>
    <Text style={styles.nomChiffre}>{nom}</Text>
    <Text style={styles.chiffre}>{valeur}</Text>
  </View>
);

function Anneau({ part }: { part: number }) {
  const tour = 2 * Math.PI * 52;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("{0} % des joueurs testés", nombre(part * 100, 0))}>
      <Svg width={120} height={120} viewBox="0 0 120 120">
        <Circle cx={60} cy={60} r={52} fill="none" stroke={colors.line} strokeWidth={8} />
        {part > 0 ? <Circle cx={60} cy={60} r={52} fill="none" stroke={colors.success} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${part * tour} ${tour}`} transform="rotate(-90 60 60)" /> : null}
        <SvgText x={60} y={70} fill={colors.ink} fontFamily={fonts.display} fontSize={30} textAnchor="middle">{`${nombre(part * 100, 0)}%`}</SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  affiche: { flexDirection: "row", alignItems: "flex-start", gap: 16, padding: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: "#5b3a9a" },
  logo: { boxShadow: "0 0 34px #ff2e9366" },
  slogan: { marginBottom: 8, color: colors.ink, fontFamily: fonts.display, fontSize: 28, lineHeight: 29, textTransform: "uppercase" },
  vedette: { padding: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.primary, boxShadow: "0 0 22px #ff2e9340" },
  titre: { marginBottom: 14, color: colors.ink, fontFamily: fonts.display, fontSize: 25, lineHeight: 26, textTransform: "uppercase" },
  chiffres: { flexDirection: "row", gap: 8, marginBottom: 16 },
  nomChiffre: { color: "#dccfee", fontFamily: fonts.text, fontSize: 14, lineHeight: 20, textAlign: "center" },
  chiffre: { color: colors.ink, fontFamily: fonts.display, fontSize: 40, lineHeight: 42 },
  ajouter: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: radii.pill, borderWidth: 1.5, borderColor: "#ffffff80", backgroundColor: colors.veil },
  plus: { width: 24, height: 24, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.action },
  signe: { color: colors.ink, fontFamily: fonts.semi, fontSize: 17, lineHeight: 24 },
  suivi: { flexDirection: "row", alignItems: "center", gap: 20 },
  fort: { color: colors.ink, fontFamily: fonts.bold, fontSize: 20, lineHeight: 29 },
  puces: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  puce: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.line },
  atelier: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 12 },
  separe: { borderTopWidth: 1, borderColor: colors.line },
  vide: { paddingVertical: 8, color: colors.muted, fontFamily: fonts.text, fontSize: 17, lineHeight: 25 },
  reparti: { flexDirection: "row", gap: 3, height: 12, marginBottom: 16 },
  tendance: { flexDirection: "row", gap: 10 },
  nombre: { width: 28, color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 26 },
  point: { width: 10, height: 10, marginTop: 9, borderRadius: 5 },
  record: { minHeight: 44, gap: 4, paddingVertical: 6 },
  rang: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  nom: { color: colors.ink, fontFamily: fonts.bold, fontSize: 17, lineHeight: 25 },
  valeur: { color: colors.ink, fontFamily: fonts.display, fontSize: 28, lineHeight: 30 },
  unite: { color: colors.muted, fontFamily: fonts.text, fontSize: 15, lineHeight: 20 },
  fil: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 },
  categorie: { color: colors.primary, fontFamily: fonts.semi },
});
