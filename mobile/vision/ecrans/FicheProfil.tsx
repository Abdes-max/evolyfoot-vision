import { Fragment, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Line, Polygon, Polyline, Text as SvgText } from "react-native-svg";
import type { Axe, Profil, TestResume } from "../api";
import { pl, t } from "../langue";
import { contour, COURBE, hauteur, point, signe, surface, TOILE, tracer } from "../profil";
import { colors, fonts } from "../theme";
import { Barre, Bouton, Carte, dateCourte, nombre, Texte } from "../ui";

const AVANT = "#c4b5fd";
const Ecart = ({ valeur, leger }: { valeur: number; leger?: boolean }) => (
  <Text style={[styles.ecart, leger && { fontFamily: fonts.text }, { color: valeur > 0 ? colors.success : valeur < 0 ? colors.warn : colors.muted }]}>{signe(valeur)}</Text>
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
        <View style={{ marginVertical: -2 }}>
          <Toile axes={axes} />
        </View>
        <View style={{ marginBottom: -10 }}>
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
                  <View style={{ width: 34 }}>{axe.precedente === null ? null : <Ecart valeur={axe.note - axe.precedente} />}</View>
                </>
              )}
            </View>
          ))}
        </View>
        {profil.parcours ? <Texte>{t("Parcours complet : {0} / 100, en {1} s.", profil.parcours.note, nombre(profil.parcours.temps_s))} {profil.parcours.precedente === null ? null : <Ecart leger valeur={profil.parcours.note - profil.parcours.precedente} />}</Texte> : null}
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
          <View>
            {saisons.map((saison, rang) => (
              <View key={saison.saison} style={[styles.saison, rang > 0 && styles.separe]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nomSaison}>{saison.saison}</Text>
                  <Texte note>{pl(saison.tests, "{0} test", "{0} tests")}</Texte>
                </View>
                <Text style={styles.noteSaison}>
                  {saison.note}
                  <Text style={[styles.sur, { fontSize: 15, lineHeight: 20 }]}> / 100 </Text>
                  {saison.ecart === null ? null : <Ecart leger valeur={saison.ecart} />}
                </Text>
              </View>
            ))}
          </View>
          <Texte note>{t("Moyenne de tous les tests de la saison, d'août à juillet.")}</Texte>
        </Carte>
      ) : null}
    </>
  );
}

function Toile({ axes }: { axes: Axe[] }) {
  const avant = axes.some((axe) => axe.precedente !== null);
  const petit = useWindowDimensions().width <= 480; // sur téléphone, la toile est réduite : ses textes grossissent
  const resume = axes.map((axe) => `${axe.libelle} ${axe.note ?? t("À tester")}`).join(", ");
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Notes sur 100 : {0}", resume)}>
      <Svg viewBox={`0 0 ${TOILE.largeur} ${TOILE.hauteur}`} style={{ width: "100%", maxWidth: 480, alignSelf: "center", aspectRatio: TOILE.largeur / TOILE.hauteur, overflow: "visible" }}>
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
                fontFamily={fonts.semi}
                fontSize={petit ? 18 : 14}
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
          return <Circle key={axe.id} cx={x} cy={y} r={4} fill={colors.primary} stroke={colors.surface} strokeWidth={1.5} />;
        })}
      </Svg>
      {avant ? (
        <View style={styles.legende}>
          <View style={[styles.trait, { borderColor: colors.primary }]} />
          <Text style={styles.epoque}>{t("Aujourd'hui")}</Text>
          <Svg width={22} height={2} style={{ marginLeft: 10 }}>
            <Line x1={0} x2={22} y1={1} y2={1} stroke={AVANT} strokeWidth={2} strokeDasharray="4 4" />
          </Svg>
          <Text style={styles.epoque}>{t("Il y a 4 semaines ou plus")}</Text>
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
  const texte = { fill: colors.muted, fontFamily: fonts.semi, fontSize: 14 };
  return (
    <Carte titre={t("Évolution des notes")}>
      <View style={styles.choix}>
        {choix.map(({ id, libelle }) => (
          <Bouton key={id} actif={id === actif.id} libelle={libelle} petit onPress={() => setVoulu(id)} />
        ))}
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={`${actif.libelle} : ${points.map(({ date, note }) => `${dateCourte(date)} ${note}`).join(", ")}`}>
        <Svg viewBox={`0 0 ${COURBE.largeur} ${COURBE.hauteur}`} style={{ width: "100%", maxWidth: 480, alignSelf: "center", aspectRatio: COURBE.largeur / COURBE.hauteur, marginBottom: 8 }}>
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
            <Circle key={date} cx={x} cy={y} r={4.5} fill={colors.primary} stroke={colors.surface} strokeWidth={1.5} />
          ))}
          {[premier, dernier].map(({ x, y, note, date }) => (
            <SvgText key={date} x={x} y={y < 34 ? y + 20 : y - 10} textAnchor="middle" fill={colors.ink} fontFamily={fonts.display} fontSize={17}>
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
  globale: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  grande: { marginVertical: -4, color: colors.ink, fontFamily: fonts.display, fontSize: 72, lineHeight: 73 },
  sur: { color: colors.muted, fontFamily: fonts.text, fontSize: 17 },
  ecart: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  axe: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  separe: { borderTopWidth: 1, borderColor: colors.line },
  nom: { minWidth: 124, color: colors.ink, fontFamily: fonts.text, fontSize: 17, lineHeight: 25 },
  valeur: { width: 34, color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 26, textAlign: "right" },
  tester: { flex: 1, minHeight: 44, alignItems: "flex-end", justifyContent: "center" },
  lien: { color: colors.primary, fontFamily: fonts.semi, fontSize: 17 },
  priorite: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 28 },
  legende: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: 8, rowGap: 4, marginTop: 8, marginBottom: 4 },
  epoque: { color: colors.muted, fontFamily: fonts.text, fontSize: 14, lineHeight: 20 },
  trait: { width: 22, borderTopWidth: 3 },
  choix: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: -2 },
  saison: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  nomSaison: { color: colors.ink, fontFamily: fonts.bold, fontSize: 17, lineHeight: 25 },
  noteSaison: { color: colors.ink, fontFamily: fonts.display, fontSize: 28, lineHeight: 30 },
});
