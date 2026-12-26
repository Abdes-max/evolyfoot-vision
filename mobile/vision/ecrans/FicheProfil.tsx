import { Fragment, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from "react-native-svg";
import type { Axe, Profil, TestResume } from "../api";
import { pl, t } from "../langue";
import { contour, COURBE, hauteur, point, signe, surface, TOILE, tracer } from "../profil";
import { colors, fonts, radii, spacing } from "../theme";
import { Barre, Carte, dateCourte, nombre, Texte } from "../ui";

const AVANT = "#c4b5fd";
const Ecart = ({ valeur }: { valeur: number }) => (
  <Text style={[styles.ecart, { color: valeur > 0 ? colors.success : valeur < 0 ? colors.warn : colors.muted }]}>{signe(valeur)}</Text>
);

/** Notes sur 100 du joueur : toile et axe à travailler. La toile reste visible, vide, avant une première mesure. */
export function FicheProfil({ profil, tests, tester }: { profil: Profil; tests: TestResume[]; tester: (exercice: string) => void }) {
  const { axes, note, priorite } = profil;
  const mesures = axes.filter((axe) => axe.note !== null);
  const finis = tests.filter((test) => test.etape === "termine");
  const vide = finis.length > 0 && !finis.some((test) => test.fiable) ? t("Aucune note pour l'instant : les tests de ce joueur sont « à vérifier » ou « à refaire ». Ouvre un test « à vérifier », contrôle sa vidéo, puis valide-le pour qu'il compte.") : t("Les notes apparaîtront ici après un premier test réussi.");
  return (
    <>
      <Carte titre={t("Profil du joueur")}>
        {mesures.length || profil.parcours ? null : <Texte>{vide}</Texte>}
        {note === null ? (
          <Texte>{pl(profil.axes_requis - mesures.length, "Note globale : encore {0} axe à mesurer.", "Note globale : encore {0} axes à mesurer.")}</Texte>
        ) : (
          <View style={styles.globale}>
            <Text style={styles.grande}>{note}</Text>
            <Text style={styles.sur}>/ 100</Text>
            {profil.note_precedente === null ? null : <Ecart valeur={note - profil.note_precedente} />}
          </View>
        )}
        <Toile axes={axes} />
        <View>
          {axes.map((axe, rang) => (
            <View key={axe.id} style={[styles.axe, rang > 0 && styles.separe]}>
              <Text style={styles.nom}>{axe.libelle}</Text>
              {axe.note === null ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t("Tester : {0}", axe.libelle)} onPress={() => tester(axe.exercice)} style={styles.tester}>
                  <Text style={styles.lien}>{t("À tester")}</Text>
                </Pressable>
              ) : (
                <>
                  <View style={{ flex: 1 }}>
                    <Barre part={axe.note / 100} />
                  </View>
                  <Text style={styles.valeur}>{axe.note}</Text>
                  <View style={{ width: 36 }}>{axe.precedente === null ? null : <Ecart valeur={axe.note - axe.precedente} />}</View>
                </>
              )}
            </View>
          ))}
        </View>
        {profil.parcours ? <Texte>{t("Parcours complet : {0} / 100, en {1} s.", profil.parcours.note, nombre(profil.parcours.temps_s))}{profil.parcours.precedente === null ? "" : ` (${signe(profil.parcours.note - profil.parcours.precedente)})`}</Texte> : null}
        {profil.pieds ? <Texte>{t("Tir : {0} du pied fort, {1} du pied faible.", profil.pieds.fort, profil.pieds.faible)}</Texte> : null}
        <Texte note>
          {t("Barème provisoire, par catégorie d'âge. Vitesse et accélération : d'après les tests du programme allemand des jeunes talents. Les autres axes sont estimés, en attendant assez de vrais tests.")}
        </Texte>
      </Carte>
      {priorite ? (
        <Carte titre={t("À travailler en priorité")}>
          <Text style={styles.priorite}>{axes.find((axe) => axe.id === priorite.axe)?.libelle}</Text>
          <Texte>{priorite.conseil}</Texte>
          {priorite.exercices.length ? <Texte note>{t("Exercices : {0}.", priorite.exercices.join(" ; "))}</Texte> : null}
        </Carte>
      ) : null}
    </>
  );
}

/** Courbe des notes et saisons. */
export function EvolutionProfil({ profil }: { profil: Profil }) {
  const saisons = profil.saisons.filter((saison) => saison.note !== null);
  return (
    <>
      <Evolution profil={profil} />
      {saisons.length ? (
        <Carte titre={t("Saisons")}>
          {saisons.map((saison) => (
            <View key={saison.saison} style={styles.saison}>
              <View style={{ flex: 1 }}>
                <Text style={styles.nomSaison}>{saison.saison}</Text>
                <Texte note>{pl(saison.tests, "{0} test", "{0} tests")}</Texte>
              </View>
              <Text style={styles.valeur}>{saison.note}</Text>
              <Text style={styles.sur}>/ 100</Text>
              {saison.ecart === null ? null : <Ecart valeur={saison.ecart} />}
            </View>
          ))}
          <Texte note>{t("Moyenne de tous les tests de la saison, d'août à juillet.")}</Texte>
        </Carte>
      ) : null}
    </>
  );
}

function Toile({ axes }: { axes: Axe[] }) {
  const avant = axes.some((axe) => axe.precedente !== null);
  const resume = axes.map((axe) => `${axe.libelle} ${axe.note ?? t("À tester")}`).join(", ");
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Notes sur 100 : {0}", resume)}>
      <Svg viewBox={`0 0 ${TOILE.largeur} ${TOILE.hauteur}`} style={{ width: "100%", aspectRatio: TOILE.largeur / TOILE.hauteur, maxHeight: 380 }}>
        {[0.25, 0.5, 0.75, 1].map((part) => (
          <Polygon key={part} points={contour(axes, part)} fill="none" stroke={colors.line} />
        ))}
        {axes.map((axe, rang) => {
          const [x, y] = point(rang, axes.length, 1);
          const [lx, ly] = point(rang, axes.length, 1.17);
          return (
            <Fragment key={axe.id}>
              <Line x1={TOILE.x} y1={TOILE.y} x2={x} y2={y} stroke={colors.line} />
              <SvgText
                x={lx}
                y={ly + (ly < TOILE.y - 60 ? -8 : 4)}
                textAnchor={Math.abs(lx - TOILE.x) < 9 ? "middle" : lx > TOILE.x ? "start" : "end"}
                fill={axe.note === null ? colors.muted : colors.ink}
                fontSize={16.5}
                fontWeight="600"
              >
                {axe.libelle}
              </SvgText>
            </Fragment>
          );
        })}
        {avant ? <Polygon points={surface(axes, (axe) => axe.precedente)} fill="none" stroke={AVANT} strokeWidth={2} strokeDasharray="5 4" /> : null}
        {axes.some((axe) => axe.note !== null) ? (
          <Polygon points={surface(axes, (axe) => axe.note)} fill={colors.primary} fillOpacity={0.25} stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />
        ) : null}
        {axes.map((axe, rang) => {
          if (axe.note === null) return null;
          const [x, y] = point(rang, axes.length, axe.note / 100);
          return <Circle key={axe.id} cx={x} cy={y} r={4} fill={colors.primary} />;
        })}
      </Svg>
      {avant ? (
        <View style={styles.legende}>
          <View style={[styles.trait, { borderColor: colors.primary }]} />
          <Texte note>{t("Aujourd'hui")}</Texte>
          <View style={[styles.trait, { borderColor: AVANT, borderStyle: "dashed" }]} />
          <Texte note>{t("Il y a 4 semaines ou plus")}</Texte>
        </View>
      ) : null}
    </View>
  );
}

function Evolution({ profil }: { profil: Profil }) {
  const choix = [{ id: "", libelle: t("Global") }, ...profil.axes].filter(({ id }) => tracer(profil.courbe, id).length > 1);
  const [voulu, setVoulu] = useState("");
  if (!choix.length) return null;
  const actif = choix.find(({ id }) => id === voulu) ?? choix[0];
  const points = tracer(profil.courbe, actif.id);
  const premier = points[0];
  const dernier = points.at(-1)!;
  const texte = { fill: colors.muted, fontSize: 14 };
  return (
    <Carte titre={t("Évolution des notes")}>
      <View style={styles.choix}>
        {choix.map(({ id, libelle }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ selected: id === actif.id }}
            onPress={() => setVoulu(id)}
            style={[styles.puce, id === actif.id && { borderColor: colors.primary }]}
          >
            <Text style={{ color: id === actif.id ? colors.primary : colors.ink, fontSize: 15, fontWeight: "700" }}>{libelle}</Text>
          </Pressable>
        ))}
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={`${actif.libelle} : ${points.map(({ date, note }) => `${dateCourte(date)} ${note}`).join(", ")}`}>
        <Svg viewBox={`0 0 ${COURBE.largeur} ${COURBE.hauteur}`} style={{ width: "100%", aspectRatio: COURBE.largeur / COURBE.hauteur }}>
          {[0, 50, 100].map((note) => (
            <Fragment key={note}>
              <Line x1={COURBE.gauche} x2={COURBE.droite} y1={hauteur(note)} y2={hauteur(note)} stroke={colors.line} />
              <SvgText x={COURBE.gauche - 6} y={hauteur(note) + 4} textAnchor="end" {...texte}>
                {note}
              </SvgText>
            </Fragment>
          ))}
          <Polyline points={points.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none" stroke={colors.primary} strokeWidth={2.5} strokeLinejoin="round" />
          {points.map(({ x, y, date }) => (
            <Circle key={date} cx={x} cy={y} r={4.5} fill={colors.primary} />
          ))}
          {[premier, dernier].map(({ x, y, note, date }) => (
            <SvgText key={date} x={x} y={y < 34 ? y + 20 : y - 10} textAnchor="middle" fill={colors.ink} fontSize={15} fontWeight="800">
              {note}
            </SvgText>
          ))}
          <SvgText x={premier.x - 12} y={COURBE.hauteur - 4} {...texte}>
            {dateCourte(premier.date)}
          </SvgText>
          <SvgText x={dernier.x + 12} y={COURBE.hauteur - 4} textAnchor="end" {...texte}>
            {dateCourte(dernier.date)}
          </SvgText>
        </Svg>
      </View>
    </Carte>
  );
}

const styles = StyleSheet.create({
  globale: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  grande: { color: colors.ink, fontFamily: fonts.display, fontSize: 68, lineHeight: 72 },
  sur: { color: colors.muted, fontSize: 15 },
  ecart: { fontSize: 15, fontWeight: "800" },
  axe: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 46 },
  separe: { borderTopWidth: 1, borderColor: colors.line },
  nom: { width: 122, color: colors.ink, fontSize: 15 },
  valeur: { minWidth: 32, color: colors.ink, fontFamily: fonts.display, fontSize: 24, textAlign: "right" },
  tester: { flex: 1, minHeight: 46, alignItems: "flex-end", justifyContent: "center" },
  lien: { color: colors.primary, fontSize: 15, fontWeight: "800" },
  priorite: { color: colors.ink, fontFamily: fonts.display, fontSize: 24 },
  legende: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  trait: { width: 22, borderTopWidth: 2 },
  choix: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  puce: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.line },
  saison: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  nomSaison: { color: colors.ink, fontSize: 16, fontWeight: "800" },
});
