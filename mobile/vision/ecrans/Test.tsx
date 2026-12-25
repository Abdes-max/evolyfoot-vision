import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { Conseil, Mesure, Test } from "../api";
import { useApi } from "../contexte";
import { enumere, exercice, PASSAGES } from "../exercices";
import { colors, fonts, radii, spacing } from "../theme";
import { Barre, Carte, Chargement, date, enClair, Erreur, kmh, nombre, Page, plotsDeplaces, Supprimer, Texte, texteErreur, useDonnees } from "../ui";
import { Plots } from "./Plots";

export function EcranTest({ id, supprime }: { id: string; supprime: () => void }) {
  const api = useApi();
  const { donnees: test, erreur, recharger } = useDonnees(() => api.test(id));
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string>();
  const image = useMemo(() => api.fichier(id, "image"), [api, id]);
  const etape = test?.etape;
  useEffect(() => {
    if (etape !== "analyse") return;
    const minuteur = setInterval(recharger, 1500);
    return () => clearInterval(minuteur);
  }, [etape, recharger]);

  if (!test) return <Page titre="Test">{erreur ? <Erreur texte={erreur} reessayer={recharger} /> : <Chargement />}</Page>;
  const { metres } = PASSAGES[test.exercice];
  return (
    <Page titre={exercice(test.exercice).nom} sous={`${test.joueur}, ${date(test.cree_le)}`}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {test.etape === "echec" ? (
        <Erreur texte={`Analyse refusée. ${test.erreur}\n\n${metres.length ? "Place les plots ci-dessous, ou filme" : "Filme"} un nouveau passage.`} />
      ) : null}
      {test.etape === "plots" ? (
        <Texte note>{"Les plots n'ont pas été reconnus automatiquement. Place-les une fois : ta position sera reprise pour les vidéos suivantes."}</Texte>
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
              await recharger();
            } catch (raison) {
              setRefus(texteErreur(raison));
            }
            setEnvoi(false);
          }}
        />
      ) : null}
      {test.etape === "analyse" ? (
        <Carte titre="Analyse en cours">
          <ActivityIndicator color={colors.primary} />
          <Texte>
            {metres.length ? "Les plots sont repérés automatiquement. Compte environ 30 secondes." : `Le ballon est suivi image par image. Compte ${test.exercice === "jonglage" ? "3 à 5 minutes" : "environ une minute"}.`}
            {" Tu peux quitter cette page : le résultat sera dans la liste des tests."}
          </Texte>
        </Carte>
      ) : null}
      {test.etape === "termine" ? <Resultat test={test} /> : null}
      {test.etape === "analyse" ? null : (
        <Supprimer
          libelle="Supprimer ce test"
          confirmation="Supprimer ce test et sa vidéo ? C'est définitif."
          action={async () => {
            await api.supprimerTest(id);
            supprime();
          }}
        />
      )}
    </Page>
  );
}

function Resultat({ test }: { test: Test }) {
  const mesures = test.mesures!;
  const familles = [...new Set(mesures.map((mesure) => mesure.famille))];
  return (
    <>
      {test.alertes!.length > 0 ? (
        <View style={styles.alerte}>
          <Text style={styles.fort}>{test.fiable ? "À noter" : "Résultat à vérifier"}</Text>
          {test.alertes!.map((alerte) => (
            <Texte key={alerte}>• {alerte}</Texte>
          ))}
          {test.fiable ? null : (
            <Texte>Ce test ne compte ni dans la progression ni pour le conseil. Mieux vaut refaire le passage.</Texte>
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
      <VideoAnnotee id={test.id} metres={PASSAGES[test.exercice].metres} genre={test.exercice === "passes" ? "passe" : "touche"} />
      {test.conseil ? <CarteConseil conseil={test.conseil} /> : null}
    </>
  );
}

function VideoAnnotee({ id, metres, genre }: { id: string; metres: number[]; genre: string }) {
  const api = useApi();
  const lecteur = useVideoPlayer(useMemo(() => api.fichier(id, "video"), [api, id]), (l) => {
    l.muted = true;
  });
  return (
    <Carte titre="Vidéo annotée">
      <VideoView player={lecteur} style={styles.video} contentFit="contain" nativeControls />
      <Texte note>
        {metres.length
          ? `Les traits ${enumere(metres)} m doivent tomber sur tes plots. Sinon, supprime ce test et refilme.`
          : `Chaque ${genre} comptée est entourée en vert. Si le compte est faux, supprime ce test et refilme.`}
      </Texte>
    </Carte>
  );
}

function CarteConseil({ conseil }: { conseil: Conseil }) {
  return (
    <Carte titre="Conseil">
      <Texte>{conseil.constat}</Texte>
      <Text style={[styles.fort, { color: colors.primary }]}>{conseil.priorite}</Text>
      {conseil.exercices.map((exercice) => (
        <View key={exercice.id}>
          <Text style={styles.fort}>{exercice.titre}</Text>
          <Texte>{exercice.raison}</Texte>
        </View>
      ))}
      <Texte>À observer : {conseil.a_observer}</Texte>
      <Texte>Prochain test : {conseil.prochain_test}</Texte>
      <Texte note>Proposé par des règles automatiques, à valider par le coach.</Texte>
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
        <Text style={styles.chrono}>{`${passes} passe${passes > 1 ? "s" : ""}`}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>En 30 s contre le mur</Text>
      </View>
    );
  const touches = valeur("touches");
  if (touches !== null)
    return (
      <View style={styles.course}>
        <Text style={styles.chrono}>{`${touches} touche${touches > 1 ? "s" : ""}`}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{`En 30 s, plus longue série : ${valeur("serie_max")}`}</Text>
      </View>
    );
  if (slalom !== null)
    return (
      <View style={styles.course}>
        <Text style={styles.chrono}>{`${nombre(slalom)} s`}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{`Slalom, ${plotsDeplaces(valeur("plots_deplaces"))}`}</Text>
      </View>
    );
  const passages: [string, number | null][] =
    tour === null
      ? [["0 m", 0], ["5 m", depart ? 5 / depart : null], ["10 m", dix], ["15 m", total]]
      : [["Départ", 0], ["10 m", dix], ["Retour 10 m", (dix ?? 0) + demiTour], ["Arrivée", tour]];
  return (
    <View style={styles.course}>
      <Text style={styles.chrono}>{tour !== null ? `${nombre(tour)} s` : vitesse === null ? "–" : `${kmh(vitesse)} km/h`}</Text>
      <Text style={{ color: colors.muted, fontSize: 15 }}>
        {tour !== null ? `Aller-retour (demi-tour en ${nombre(demiTour)} s)` : `Vitesse maximale${total === null ? "" : ` (15 m en ${nombre(total)} s)`}`}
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
  progrès: { texte: "En progrès", couleur: colors.success },
  recul: { texte: "En recul", couleur: colors.warn },
  stable: { texte: "Stable", couleur: colors.muted },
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
          {valeur === null ? "Non mesurée" : texte(valeur)}
        </Text>
      </View>
      {part !== null && valeur !== null ? (
        <>
          <Barre part={part} record={record} />
          <View style={styles.rang}>
            <Text style={{ color: evolution ? EVOLUTIONS[evolution].couleur : colors.muted, fontSize: 13.5, flex: 1 }}>
              {evolution ? EVOLUTIONS[evolution].texte : ""}
              {evolution && evolution !== "stable" && ecart !== null ? ` de ${texte(ecart)}` : ""}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13.5 }}>
              {record ? "Meilleur résultat" : `Record : ${texte(meilleur!)}`}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
