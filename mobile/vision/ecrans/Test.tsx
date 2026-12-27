import { useVideoPlayer, VideoView } from "expo-video";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";
import type { Confiance, Conseil, Mesure, Test, Tir } from "../api";
import { useApi } from "../contexte";
import { Degrade } from "../Degrade";
import { enumere, exercice, PASSAGES } from "../exercices";
import { palierFini } from "../navette";
import { useSuivi } from "../suivi";
import { colors, fonts, radii } from "../theme";
import { Barre, Bouton, Carte, Chargement, date, enClair, Erreur, Gras, kmh, nombre, Page, plotsDeplaces, Puces, Supprimer, Texte, texteErreur, useDonnees } from "../ui";
import { Plots } from "./Plots";
import { pl, t } from "../langue";

export function EcranTest({ id, refilmer, supprime }: { id: string; refilmer: (joueurId: string, exercice: string) => void; supprime: () => void }) {
  const api = useApi();
  const { donnees: test, erreur, recharger } = useDonnees(() => api.test(id));
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string>();
  const image = useMemo(() => api.fichier(id, "image"), [api, id]);
  const { suivre } = useSuivi();
  const attente = test?.etape === "analyse" ? 1500 : test?.video === "preparation" ? 4000 : 0;
  useEffect(() => {
    if (!attente) return;
    const minuteur = setInterval(recharger, attente);
    return () => clearInterval(minuteur);
  }, [attente, recharger]);

  if (!test) return <Page titre={t("Test")} retour>{erreur ? <Erreur texte={erreur} reessayer={recharger} /> : <Chargement />}</Page>;
  const { metres, reperes } = PASSAGES[test.exercice];
  return (
    <Page titre={exercice(test.exercice).nom} sous={`${test.joueur}, ${date(test.cree_le)}`} retour>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {test.etape === "echec" ? (
        <Erreur
          titre={t("Analyse refusée.")}
          texte={test.erreur ?? ""}
          suite={reperes ? t("Place les repères ci-dessous, ou filme un nouveau passage.") : metres.length ? t("Place les plots ci-dessous, ou filme un nouveau passage.") : t("Filme un nouveau passage.")}
        />
      ) : null}
      {test.etape === "plots" ? (
        <Texte note>{reperes && reperes.length > 5 ? t("Place le but, la marque de tir, la porte et les bouts du slalom. Ta position sera reprise pour les vidéos suivantes.") : reperes ? t("Place les 4 coins du but et la marque de tir. Ta position sera reprise pour les vidéos suivantes.") : t("Les plots n'ont pas été reconnus automatiquement. Place-les une fois : ta position sera reprise pour les vidéos suivantes.")}</Texte>
      ) : null}
      {refus ? <Erreur texte={refus} /> : null}
      {test.taille_image ? (
        <Plots
          image={image}
          taille={test.taille_image}
          metres={metres}
          reperes={reperes}
          occupe={envoi}
          valider={async (plots) => {
            setEnvoi(true);
            setRefus(undefined);
            try {
              await api.analyser(id, plots);
              suivre(id);
              await recharger();
            } catch (raison) {
              setRefus(texteErreur(raison));
            }
            setEnvoi(false);
          }}
        />
      ) : null}
      {test.etape === "analyse" ? (
        <Carte titre={t("Analyse en cours")}>
          <Attente />
          <Texte>
            {test.exercice.startsWith("saut") ? t("Les pieds sont suivis image par image. Compte {0}.", t("1 à 2 minutes")) : test.exercice === "sprints" ? t("Chaque sprint est chronométré. Compte {0}.", t("3 à 5 minutes")) : metres.length ? t("Les plots sont repérés automatiquement. Compte environ 30 secondes.") : t("Le ballon est suivi image par image. Compte {0}.", ["jonglage", "parcours"].includes(test.exercice) ? t("2 à 3 minutes") : t("environ une minute"))}
            {t(" Tu peux naviguer dans l'application : un message te préviendra.")}
          </Texte>
        </Carte>
      ) : null}
      {test.etape === "termine" ? <Resultat test={test} refilmer={() => refilmer(test.joueur_id, test.exercice)} recharger={recharger} /> : null}
      {test.etape === "analyse" ? null : (
        <Supprimer
          libelle={t("Supprimer ce test")}
          confirmation={test && PASSAGES[test.exercice].sansVideo ? t("Supprimer ce test ? C'est définitif.") : t("Supprimer ce test et sa vidéo ? C'est définitif.")}
          action={async () => {
            await api.supprimerTest(id);
            supprime();
          }}
        />
      )}
    </Page>
  );
}

const CONFIANCE: Record<Confiance, { titre: string; texte: string; couleur: string }> = {
  sur: { titre: t("Sûr."), texte: t("Rien n'a gêné la lecture de la vidéo."), couleur: colors.success },
  a_verifier: { titre: t("À vérifier."), texte: t("Contrôle le résultat sur la vidéo annotée."), couleur: colors.warn },
  a_refaire: { titre: t("À refaire."), texte: t("Ce résultat n'est pas utilisable : filme un nouveau passage."), couleur: colors.danger },
};
const SANS_VIDEO = { titre: t("À vérifier."), texte: t("Mais sans vidéo annotée, ce test ne peut pas être contrôlé et ne comptera pas : filme un nouveau passage."), couleur: colors.warn };
const VALIDE = { titre: t("Validé par l'éducateur."), texte: t("Vidéo contrôlée : ce test compte dans les notes et la progression."), couleur: colors.success };

/** Sous la vidéo annotée : l'éducateur la contrôle, puis décide si un test « à vérifier » compte. */
function Validation({ test, recharger }: { test: Test; recharger: () => unknown }) {
  const api = useApi();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string>();
  if (!test.valide && !test.validable) return null;
  async function changer() {
    setOccupe(true);
    setRefus(undefined);
    try {
      await api.valider(test.id, !test.valide);
      await recharger();
    } catch (raison) {
      setRefus(texteErreur(raison));
    }
    setOccupe(false);
  }
  return (
    <>
      {test.valide ? null : <Texte>{t("Si le départ, les repères et le résultat sont justes sur la vidéo, tu peux compter ce test malgré l'avertissement.")}</Texte>}
      {refus ? <Erreur texte={refus} /> : null}
      <Bouton
        genre={test.valide ? "secondaire" : "principal"}
        libelle={test.valide ? t("Ne plus compter ce test") : t("J'ai vérifié, compter ce test")}
        occupe={occupe}
        onPress={changer}
      />
    </>
  );
}

function Resultat({ test, refilmer, recharger }: { test: Test; refilmer: () => void; recharger: () => unknown }) {
  const mesures = test.mesures!;
  const familles = [...new Set(mesures.map((mesure) => mesure.famille))];
  const sansVideo = !test.fiable && test.video === "absente"; // rien à contrôler : le test ne pourra pas compter
  const niveau = test.valide ? VALIDE : sansVideo && test.confiance === "a_verifier" ? SANS_VIDEO : CONFIANCE[test.confiance!];
  return (
    <>
      {PASSAGES[test.exercice].sansVideo ? null : <View style={[styles.confiance, { borderColor: niveau.couleur }]}>
        <Texte>
          <Gras couleur={niveau.couleur}>{niveau.titre}</Gras> {niveau.texte}
        </Texte>
      </View>}
      {sansVideo || test.confiance === "a_refaire" ? <Bouton libelle={t("Filmer un nouveau passage")} onPress={refilmer} /> : null}
      {test.alertes!.length > 0 ? (
        <View style={styles.alerte}>
          <Text style={styles.fort}>{test.fiable ? t("À noter") : t("Pourquoi")}</Text>
          <Puces espace={0} textes={test.alertes!} />
          {test.fiable ? null : (
            <View style={{ marginTop: 8 }}>
              <Texte>{t("Ce test ne compte ni dans la progression ni pour le conseil.")}</Texte>
            </View>
          )}
        </View>
      ) : null}
      {test.exercice === "parcours" ? <Parcours test={test} /> : test.tirs ? <Tirs tirs={test.tirs} mesures={mesures} /> : <Course mesures={mesures} sprints={test.sprints} sauts={test.longueurs ?? test.sauts?.map((saut) => saut.hauteur_cm)} />}
      {familles.map((famille) => (
        <Carte key={famille} titre={famille}>
          <View style={{ marginBottom: -12 }}>
            {mesures
              .filter((mesure) => mesure.famille === famille)
              .map((mesure, rang) => (
                <LigneMesure key={mesure.cle} mesure={mesure} premiere={rang === 0} />
              ))}
          </View>
        </Carte>
      ))}
      {PASSAGES[test.exercice].sansVideo ? null : <VideoAnnotee longueur={Boolean(test.longueurs)} fiable={test.fiable} id={test.id} etat={test.video} metres={PASSAGES[test.exercice].metres} passes={test.exercice === "passes"} tirs={test.tirs !== undefined} parcours={test.exercice === "parcours"} saut={test.exercice === "saut"}>
        <Validation test={test} recharger={recharger} />
      </VideoAnnotee>}
      {test.conseil ? <CarteConseil conseil={test.conseil} /> : null}
    </>
  );
}

function VideoAnnotee({ fiable, id, etat, metres, passes, tirs, parcours, saut, longueur, children }: { longueur?: boolean; children: ReactNode; fiable?: boolean; id: string; etat: Test["video"]; metres: number[]; passes: boolean; tirs: boolean; parcours: boolean; saut: boolean }) {
  const api = useApi();
  const lecteur = useVideoPlayer(useMemo(() => (etat === "prete" ? api.fichier(id, "video") : null), [api, etat, id]), (l) => {
    l.muted = true;
  });
  return (
    <Carte titre={t("Vidéo annotée")}>
      {etat === "prete" ? (
        <VideoView player={lecteur} style={styles.video} contentFit="contain" nativeControls />
      ) : (
        <Texte>{etat === "preparation" ? t("En préparation. Elle s'affichera ici toute seule.") : fiable ? t("Elle n'a pas pu être préparée. Le résultat reste valable.") : t("Elle n'a pas pu être préparée.")}</Texte>
      )}
      {etat === "prete" ? <Texte note>
        {parcours
          ? t("Le cadre blanc doit suivre le but, et les traits blancs, les 5 plots du slalom. Sinon, supprime ce test et refilme.")
          : tirs
          ? t("Le cadre blanc doit suivre le but, et chaque trait, un tir. Sinon, supprime ce test et refilme.")
          : longueur
          ? t("Le trait orange doit être à la pointe des pieds au départ, le vert au talon à la réception. Sinon, supprime ce test et refilme.")
          : metres.length
          ? t("Les traits {0} m doivent tomber sur tes plots. Sinon, supprime ce test et refilme.", enumere(metres))
          : passes
            ? t("Chaque passe comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.")
            : saut ? t("Le trait suit la montée des pieds. Si la hauteur dessinée est fausse, supprime ce test et refilme.") : t("Chaque touche comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.")}
      </Texte> : null}
      {children}
    </Carte>
  );
}

/** La carte du résultat : le chiffre principal, ce qu'il mesure, puis le détail. */
export const Affiche = ({ valeur, unite, texte, children }: { valeur: string; unite: string; texte: string; children?: ReactNode }) => (
  <View style={styles.course}>
    <Degrade rayon={13} angle={135} couleurs={["#4c1d95", "#8a1064"]} />
    <Text style={styles.chrono}>
      {valeur}
      <Text style={styles.unite}> {unite}</Text>
    </Text>
    <Texte>{texte}</Texte>
    {children}
  </View>
);

/** Les temps de passage sur la ligne de plots. */
const Etapes = ({ etapes }: { etapes: [string, number | null][] }) => (
  <View style={styles.ligne}>
    <View style={styles.trait} />
    {etapes.map(([nom, temps], rang) => (
      <View key={nom} style={styles.etape}>
        <View style={styles.cone} />
        <Text style={styles.temps}>{temps === null ? "–" : temps === 0 && rang === 0 ? "0" : nombre(temps)}</Text>
        <Text style={styles.nomEtape}>{nom}</Text>
      </View>
    ))}
  </View>
);

/** Temps avec pénalités, étapes, passe et tir du parcours complet. */
function Parcours({ test }: { test: Test }) {
  const valeur = (cle: Mesure["cle"]) => test.mesures!.find((mesure) => mesure.cle === cle)?.valeur ?? null;
  const total = valeur("parcours_s");
  return (
    <Affiche
      valeur={total === null ? "–" : nombre(total)}
      unite="s"
      texte={total === null ? t("Temps incomplet : la passe ou le tir n'a pas été reconnu.") : t("Chrono {0} s, pénalités {1} s", nombre(valeur("chrono_s")!), nombre(valeur("penalites_s")!, 0))}
    >
      <Etapes etapes={[[t("Sprint"), valeur("etape_sprint_s")], [t("Slalom"), valeur("etape_slalom_s")], [t("Passe"), valeur("etape_passe_s")], [t("Tir"), valeur("etape_tir_s")]]} />
      {test.passe_reussie === undefined ? null : (
        <View style={{ marginBottom: 10 }}>
          <Texte>{test.passe_reussie ? t("Passe réussie, dans la porte") : t("Passe à côté de la porte")}</Texte>
        </View>
      )}
      {test.tirs ? (
        <>
          <Texte>{pl(test.tirs[0].points, "Tir : {0} point sur 3", "Tir : {0} points sur 3")}{t(", {0} km/h en moyenne", nombre(test.tirs[0].vitesse_m_s * 3.6, 0))}</Texte>
          <But tirs={test.tirs} />
        </>
      ) : null}
    </Affiche>
  );
}

function Tirs({ tirs, mesures }: { tirs: Tir[]; mesures: Mesure[] }) {
  const points = mesures.find((mesure) => mesure.cle === "points")?.valeur ?? 0;
  const cadres = tirs.filter((tir) => tir.points > 0).length;
  const vitesse = mesures.find((mesure) => mesure.cle === "vitesse_tir_m_s")?.valeur ?? null;
  return (
    <Affiche valeur={String(points)} unite="/ 9" texte={pl(cadres, "{0} tir cadré", "{0} tirs cadrés") + (vitesse === null ? "" : t(", {0} km/h en moyenne", nombre(vitesse * 3.6, 0)))}>
      <But tirs={tirs} />
    </Affiche>
  );
}

/** Le but et l'arrivée de chaque tir, avec ses points. */
function But({ tirs }: { tirs: Tir[] }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t("Arrivée des tirs : {0}", tirs.map((tir) => pl(tir.points, "{0} point", "{0} points")).join(", "))}>
      <Svg viewBox="0 0 330 150" style={{ width: "100%", maxWidth: 420, alignSelf: "center", aspectRatio: 330 / 150, marginTop: 14 }}>
        {[-2 / 3, -1 / 3, 1 / 3, 2 / 3].map((x) => (
          <Line key={x} x1={165 + x * 110} x2={165 + x * 110} y1={50} y2={127} stroke={colors.ink} strokeOpacity={0.35} strokeDasharray="4 4" />
        ))}
        <Path d="M55 128V48H275V128" fill="none" stroke={colors.ink} strokeWidth={5} />
        <Line x1={8} x2={322} y1={128} y2={128} stroke={colors.ink} strokeOpacity={0.5} />
        {tirs.map((tir, i) => (
          <G key={i} x={165 + Math.max(-1.35, Math.min(1.35, tir.x)) * 110} y={Math.max(14, 128 - tir.z * 80)}>
            <Circle r={12} fill={tir.points ? "#7ee2a8" : "#ffb86b"} />
            <SvgText y={5} fill="#1a0b2e" fontFamily={fonts.bold} fontSize={14} textAnchor="middle">
              {tir.points}
            </SvgText>
          </G>
        ))}
      </Svg>
    </View>
  );
}

function CarteConseil({ conseil }: { conseil: Conseil }) {
  return (
    <Carte titre={t("Conseil")}>
      <Texte>{conseil.constat}</Texte>
      <Text style={styles.priorite}>{conseil.priorite}</Text>
      <View style={{ gap: 10, marginVertical: 4 }}>
        {conseil.exercices.map((exercice) => (
          <View key={exercice.id}>
            <Text style={styles.fort}>{exercice.titre}</Text>
            <Texte>{exercice.raison}</Texte>
          </View>
        ))}
      </View>
      <Texte>
        <Gras>{t("À observer :")}</Gras> {conseil.a_observer}
      </Texte>
      <Texte>
        <Gras>{t("Prochain test :")}</Gras> {conseil.prochain_test}
      </Texte>
      <Texte note>{t("Proposé par des règles automatiques, à valider par le coach.")}</Texte>
    </Carte>
  );
}

function Course({ mesures, sauts, sprints }: { mesures: Mesure[]; sauts?: number[]; sprints?: number[] }) {
  const valeur = (cle: Mesure["cle"]) => mesures.find((mesure) => mesure.cle === cle)?.valeur ?? null;
  const passes = valeur("passes");
  if (passes !== null) return <Affiche valeur={String(passes)} unite={pl(passes, "passe", "passes")} texte={t("En 30 s contre le mur")} />;
  const navettes = valeur("navettes");
  if (navettes !== null) return <Affiche valeur={String(navettes)} unite={pl(navettes, "navette", "navettes")} texte={t("{0} m, dernier palier terminé : {1}", valeur("distance_m"), palierFini(navettes) || "–")} />;
  const hauteur = valeur("hauteur_cm") ?? valeur("longueur_cm");
  if (hauteur !== null) return <Affiche valeur={nombre(hauteur, 0)} unite="cm" texte={t("Meilleur saut. Les sauts : {0} cm", (sauts ?? []).map((saut) => nombre(saut, 0)).join(" · "))} />;
  const touches = valeur("touches");
  if (touches !== null) return <Affiche valeur={String(touches)} unite={pl(touches, "touche", "touches")} texte={t("En 30 s, plus longue série : {0}", valeur("serie_max"))} />;
  const moyen = valeur("sprint_moyen_s");
  if (moyen !== null) return <Affiche valeur={nombre(moyen)} unite="s" texte={t("Temps moyen sur 15 m. Les sprints : {0} s", (sprints ?? []).map((temps) => nombre(temps)).join(" · "))} />;
  const slalom = valeur("slalom_s");
  if (slalom !== null) return <Affiche valeur={nombre(slalom)} unite="s" texte={t("Slalom, {0}", plotsDeplaces(valeur("plots_deplaces")))} />;
  const dix = valeur("temps_10m_s");
  const tour = valeur("temps_total_s");
  if (tour !== null) {
    const demiTour = valeur("demi_tour_s") ?? 0;
    return (
      <Affiche valeur={nombre(tour)} unite="s" texte={t("Aller-retour (demi-tour en {0} s)", nombre(demiTour))}>
        <Etapes etapes={[[t("Départ"), 0], ["10 m", dix], [t("Retour 10 m"), (dix ?? 0) + demiTour], [t("Arrivée"), tour]]} />
      </Affiche>
    );
  }
  const depart = valeur("vitesse_depart_m_s");
  const total = valeur("temps_15m_s");
  const vitesse = valeur("vitesse_max_m_s");
  return (
    <Affiche valeur={vitesse === null ? "–" : kmh(vitesse)} unite="km/h" texte={total === null ? t("Vitesse maximale") : t("Vitesse maximale (15 m en {0} s)", nombre(total))}>
      <Etapes etapes={[["0 m", 0], ["5 m", depart ? 5 / depart : null], ["10 m", dix], ["15 m", total]]} />
    </Affiche>
  );
}

const EVOLUTIONS = {
  progrès: { texte: t("En progrès"), couleur: colors.success },
  recul: { texte: t("En recul"), couleur: colors.warn },
  stable: { texte: t("Stable"), couleur: colors.muted },
};

function LigneMesure({ mesure, premiere }: { mesure: Mesure; premiere: boolean }) {
  const { valeur, unite, evolution, ecart, meilleur, part_du_meilleur: part } = mesure;
  const decimales = unite === "s" ? 2 : unite && unite !== "cm" && unite !== "m" ? 1 : 0;
  const texte = (nombreBrut: number) => {
    const [montre, enUnite] = enClair(nombreBrut, unite);
    return `${nombre(montre, decimales)} ${enUnite}`;
  };
  const record = part !== null && part >= 1;
  return (
    <View style={[styles.mesure, !premiere && { borderTopWidth: 1 }]}>
      <View style={styles.rang}>
        <View style={{ flex: 1 }}>
          <Texte>{mesure.libelle}</Texte>
        </View>
        {valeur === null ? (
          <Text style={styles.absente}>{t("Non mesurée")}</Text>
        ) : (
          <Text style={styles.valeur}>
            {nombre(enClair(valeur, unite)[0], decimales)}
            <Text style={styles.petite}> {enClair(valeur, unite)[1]}</Text>
          </Text>
        )}
      </View>
      {part !== null && valeur !== null ? (
        <>
          <Barre part={part} record={record} />
          <View style={styles.legende}>
            {evolution ? (
              <Text style={{ color: EVOLUTIONS[evolution].couleur, fontFamily: fonts.semi, fontSize: 15, lineHeight: 21 }}>
                {EVOLUTIONS[evolution].texte}
                {evolution !== "stable" && ecart !== null ? t(" de {0}", texte(ecart)) : ""}
              </Text>
            ) : null}
            <Text style={[styles.petite, { lineHeight: 21 }]}>{record ? t("Meilleur résultat") : t("Record : {0}", texte(meilleur!))}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Barre qui défile tant que la durée n'est pas connue. */
function Attente() {
  const [largeur, setLargeur] = useState(0);
  const [place] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const boucle = Animated.loop(Animated.timing(place, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    boucle.start();
    return () => boucle.stop();
  }, [place]);
  return (
    <View accessibilityLabel={t("Chargement")} accessibilityRole="progressbar" onLayout={(e) => setLargeur(e.nativeEvent.layout.width)} style={styles.attente}>
      <Animated.View style={[styles.avance, { transform: [{ translateX: place.interpolate({ inputRange: [0, 1], outputRange: [-0.3 * largeur, largeur] }) }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  confiance: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: radii.md, borderWidth: 1, backgroundColor: colors.surface },
  alerte: { paddingHorizontal: 18, paddingVertical: 14, borderRadius: radii.md, backgroundColor: colors.warnSoft },
  fort: { color: colors.ink, fontFamily: fonts.bold, fontSize: 17, lineHeight: 25 },
  course: { paddingTop: 22, paddingHorizontal: 20, paddingBottom: 18, borderRadius: radii.md, borderWidth: 1, borderColor: colors.primary },
  chrono: { marginTop: -8, marginBottom: 0, color: colors.ink, fontFamily: fonts.display, fontSize: 92, lineHeight: 92 },
  unite: { fontSize: 34, lineHeight: 40 },
  ligne: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
  trait: { position: "absolute", left: 22, right: 22, top: 13, height: 2, backgroundColor: colors.ink },
  etape: { width: 48, alignItems: "center" },
  cone: { width: 0, height: 0, marginBottom: 5, borderLeftWidth: 8, borderRightWidth: 8, borderBottomWidth: 14, borderLeftColor: "transparent", borderRightColor: "transparent", borderBottomColor: colors.orange },
  temps: { width: 72, color: colors.ink, fontFamily: fonts.display, fontSize: 23, lineHeight: 30, textAlign: "center" },
  nomEtape: { width: 96, color: colors.ink, fontFamily: fonts.text, fontSize: 15, lineHeight: 22, textAlign: "center" },
  priorite: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 28 },
  mesure: { gap: 4, paddingVertical: 12, borderColor: colors.line },
  rang: { flexDirection: "row", alignItems: "baseline", gap: 16 },
  valeur: { color: colors.ink, fontFamily: fonts.display, fontSize: 28, lineHeight: 30 },
  petite: { color: colors.muted, fontFamily: fonts.text, fontSize: 15, lineHeight: 20 },
  absente: { color: colors.muted, fontFamily: fonts.text, fontSize: 16 },
  legende: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 16 },
  video: { width: "100%", aspectRatio: 16 / 9, borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#000" },
  attente: { height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: colors.line },
  avance: { width: "30%", height: 10, borderRadius: 5, backgroundColor: colors.primary },
});
