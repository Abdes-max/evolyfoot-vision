import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { Confiance, Conseil, Mesure, Test } from "../api";
import { useApi } from "../contexte";
import { enumere, exercice, PASSAGES } from "../exercices";
import { useSuivi } from "../suivi";
import { colors, fonts, radii, spacing } from "../theme";
import { Barre, Carte, Chargement, date, enClair, Erreur, kmh, nombre, Page, plotsDeplaces, Supprimer, Texte, texteErreur, useDonnees } from "../ui";
import { Plots } from "./Plots";
import { pl, t } from "../langue";

export function EcranTest({ id, supprime }: { id: string; supprime: () => void }) {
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

  if (!test) return <Page titre={t("Test")}>{erreur ? <Erreur texte={erreur} reessayer={recharger} /> : <Chargement />}</Page>;
  const { metres } = PASSAGES[test.exercice];
  return (
    <Page titre={exercice(test.exercice).nom} sous={`${test.joueur}, ${date(test.cree_le)}`}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {test.etape === "echec" ? (
        <Erreur texte={`${t("Analyse refusée.")} ${test.erreur}\n\n${metres.length ? t("Place les plots ci-dessous, ou filme un nouveau passage.") : t("Filme un nouveau passage.")}`} />
      ) : null}
      {test.etape === "plots" ? (
        <Texte note>{t("Les plots n'ont pas été reconnus automatiquement. Place-les une fois : ta position sera reprise pour les vidéos suivantes.")}</Texte>
      ) : null}
      {refus ? <Erreur texte={refus} /> : null}
      {test.taille_image ? (
        <Plots
          image={image}
          taille={test.taille_image}
          metres={metres}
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
          <ActivityIndicator color={colors.primary} />
          <Texte>
            {metres.length ? t("Les plots sont repérés automatiquement. Compte environ 30 secondes.") : t("Le ballon est suivi image par image. Compte {0}.", test.exercice === "jonglage" ? t("2 à 3 minutes") : t("environ une minute"))}
            {t(" Tu peux naviguer dans l'application : un message te préviendra.")}
          </Texte>
        </Carte>
      ) : null}
      {test.etape === "termine" ? <Resultat test={test} /> : null}
      {test.etape === "analyse" ? null : (
        <Supprimer
          libelle={t("Supprimer ce test")}
          confirmation={t("Supprimer ce test et sa vidéo ? C'est définitif.")}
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
  sur: { titre: t("Sûr"), texte: t("Rien n'a gêné la lecture de la vidéo."), couleur: colors.success },
  a_verifier: { titre: t("À vérifier"), texte: t("Contrôle le résultat sur la vidéo annotée."), couleur: colors.warn },
  a_refaire: { titre: t("À refaire"), texte: t("Ce résultat n'est pas utilisable : filme un nouveau passage."), couleur: colors.danger },
};

function Resultat({ test }: { test: Test }) {
  const mesures = test.mesures!;
  const familles = [...new Set(mesures.map((mesure) => mesure.famille))];
  return (
    <>
      <View style={[styles.confiance, { borderColor: CONFIANCE[test.confiance!].couleur }]}>
        <Text style={[styles.fort, { color: CONFIANCE[test.confiance!].couleur }]}>{CONFIANCE[test.confiance!].titre}</Text>
        <Texte>{CONFIANCE[test.confiance!].texte}</Texte>
      </View>
      {test.alertes!.length > 0 ? (
        <View style={styles.alerte}>
          <Text style={styles.fort}>{test.fiable ? t("À noter") : t("Pourquoi")}</Text>
          {test.alertes!.map((alerte) => (
            <Texte key={alerte}>• {alerte}</Texte>
          ))}
          {test.fiable ? null : (
            <Texte>{t("Ce test ne compte ni dans la progression ni pour le conseil.")}</Texte>
          )}
        </View>
      ) : null}
      <Course mesures={mesures} />
      {familles.map((famille) => (
        <Carte key={famille} titre={famille}>
          {mesures
            .filter((mesure) => mesure.famille === famille)
            .map((mesure) => (
              <LigneMesure key={mesure.cle} mesure={mesure} />
            ))}
        </Carte>
      ))}
      <VideoAnnotee id={test.id} etat={test.video} metres={PASSAGES[test.exercice].metres} passes={test.exercice === "passes"} />
      {test.conseil ? <CarteConseil conseil={test.conseil} /> : null}
    </>
  );
}

function VideoAnnotee({ id, etat, metres, passes }: { id: string; etat: Test["video"]; metres: number[]; passes: boolean }) {
  const api = useApi();
  const lecteur = useVideoPlayer(useMemo(() => (etat === "prete" ? api.fichier(id, "video") : null), [api, etat, id]), (l) => {
    l.muted = true;
  });
  return (
    <Carte titre={t("Vidéo annotée")}>
      {etat === "prete" ? (
        <VideoView player={lecteur} style={styles.video} contentFit="contain" nativeControls />
      ) : (
        <Texte>{etat === "preparation" ? t("En préparation. Elle s'affichera ici toute seule.") : t("Elle n'a pas pu être préparée. Le résultat reste valable.")}</Texte>
      )}
      <Texte note>
        {metres.length
          ? t("Les traits {0} m doivent tomber sur tes plots. Sinon, supprime ce test et refilme.", enumere(metres))
          : passes
            ? t("Chaque passe comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.")
            : t("Chaque touche comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.")}
      </Texte>
    </Carte>
  );
}

function CarteConseil({ conseil }: { conseil: Conseil }) {
  return (
    <Carte titre={t("Conseil")}>
      <Texte>{conseil.constat}</Texte>
      <Text style={[styles.fort, { color: colors.primary }]}>{conseil.priorite}</Text>
      {conseil.exercices.map((exercice) => (
        <View key={exercice.id}>
          <Text style={styles.fort}>{exercice.titre}</Text>
          <Texte>{exercice.raison}</Texte>
        </View>
      ))}
      <Texte>{t("À observer : {0}", conseil.a_observer)}</Texte>
      <Texte>{t("Prochain test : {0}", conseil.prochain_test)}</Texte>
      <Texte note>{t("Proposé par des règles automatiques, à valider par le coach.")}</Texte>
    </Carte>
  );
}

/** La course sur sa ligne de plots : le temps de passage à chaque distance. */
function Course({ mesures }: { mesures: Mesure[] }) {
  const valeur = (cle: Mesure["cle"]) => mesures.find((mesure) => mesure.cle === cle)?.valeur ?? null;
  const depart = valeur("vitesse_depart_m_s");
  const total = valeur("temps_15m_s");
  const vitesse = valeur("vitesse_max_m_s");
  const tour = valeur("temps_total_s");
  const slalom = valeur("slalom_s");
  const dix = valeur("temps_10m_s");
  const demiTour = valeur("demi_tour_s") ?? 0;
  const passes = valeur("passes");
  if (passes !== null)
    return (
      <View style={styles.course}>
        <Text style={styles.chrono}>{pl(passes, "{0} passe", "{0} passes")}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{t("En 30 s contre le mur")}</Text>
      </View>
    );
  const touches = valeur("touches");
  if (touches !== null)
    return (
      <View style={styles.course}>
        <Text style={styles.chrono}>{pl(touches, "{0} touche", "{0} touches")}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{t("En 30 s, plus longue série : {0}", valeur("serie_max"))}</Text>
      </View>
    );
  if (slalom !== null)
    return (
      <View style={styles.course}>
        <Text style={styles.chrono}>{`${nombre(slalom)} s`}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{t("Slalom, {0}", plotsDeplaces(valeur("plots_deplaces")))}</Text>
      </View>
    );
  const passages: [string, number | null][] =
    tour === null
      ? [["0 m", 0], ["5 m", depart ? 5 / depart : null], ["10 m", dix], ["15 m", total]]
      : [[t("Départ"), 0], ["10 m", dix], [t("Retour 10 m"), (dix ?? 0) + demiTour], [t("Arrivée"), tour]];
  return (
    <View style={styles.course}>
      <Text style={styles.chrono}>{tour !== null ? `${nombre(tour)} s` : vitesse === null ? "–" : `${kmh(vitesse)} km/h`}</Text>
      <Text style={{ color: colors.muted, fontSize: 15 }}>
        {tour !== null ? t("Aller-retour (demi-tour en {0} s)", nombre(demiTour)) : total === null ? t("Vitesse maximale") : t("Vitesse maximale (15 m en {0} s)", nombre(total))}
      </Text>
      <View style={styles.ligne}>
        {passages.map(([nom, temps], i) => (
          <View key={nom} style={{ alignItems: "center", gap: 2 }}>
            <View style={styles.cone} />
            <Text style={styles.fort}>{temps === null ? "–" : i === 0 ? "0" : nombre(temps)}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>{nom}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const EVOLUTIONS = {
  progrès: { texte: t("En progrès"), couleur: colors.success },
  recul: { texte: t("En recul"), couleur: colors.warn },
  stable: { texte: t("Stable"), couleur: colors.muted },
};

function LigneMesure({ mesure }: { mesure: Mesure }) {
  const { valeur, unite, evolution, ecart, meilleur, part_du_meilleur: part } = mesure;
  const decimales = unite === "s" ? 2 : unite ? 1 : 0;
  const texte = (nombreBrut: number) => {
    const [montre, enUnite] = enClair(nombreBrut, unite);
    return `${nombre(montre, decimales)} ${enUnite}`;
  };
  const record = part !== null && part >= 1;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.rang}>
        <Text style={{ color: colors.ink, fontSize: 15, flex: 1 }}>{mesure.libelle}</Text>
        <Text style={valeur === null ? { color: colors.muted } : styles.valeur}>
          {valeur === null ? t("Non mesurée") : texte(valeur)}
        </Text>
      </View>
      {part !== null && valeur !== null ? (
        <>
          <Barre part={part} record={record} />
          <View style={styles.rang}>
            <Text style={{ color: evolution ? EVOLUTIONS[evolution].couleur : colors.muted, fontSize: 13.5, flex: 1 }}>
              {evolution ? EVOLUTIONS[evolution].texte : ""}
              {evolution && evolution !== "stable" && ecart !== null ? t(" de {0}", texte(ecart)) : ""}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13.5 }}>
              {record ? t("Meilleur résultat") : t("Record : {0}", texte(meilleur!))}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  confiance: { gap: 2, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, backgroundColor: colors.surface },
  alerte: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.warn, backgroundColor: colors.warnSoft },
  fort: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  course: { alignItems: "center", padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.highlight },
  chrono: { color: colors.ink, fontFamily: fonts.display, fontSize: 60, lineHeight: 66 },
  ligne: { width: "100%", flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, paddingHorizontal: spacing.sm },
  cone: { width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 14, borderLeftColor: "transparent", borderRightColor: "transparent", borderBottomColor: colors.orange },
  rang: { flexDirection: "row", alignItems: "baseline", gap: spacing.md },
  valeur: { color: colors.ink, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },
  video: { width: "100%", aspectRatio: 16 / 9, borderRadius: radii.sm, overflow: "hidden", backgroundColor: "#000" },
});
