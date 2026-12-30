import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useKeepAwake } from "expo-keep-awake";
import { useVideoPlayer, VideoView } from "expo-video";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppState, Linking, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  Camera,
  CommonResolutions,
  type Constraint,
  type Recorder,
  useCameraDevice,
  useCameraPermission,
  useMicrophonePermission,
  useVideoOutput,
} from "react-native-vision-camera";
import type { Passage, Point } from "../api";
import { supprimerFichier } from "../envoi";
import { PASSAGES } from "../exercices";
import { colors, fonts, radii, spacing } from "../theme";
import { useApi } from "../contexte";
import { useSuivi } from "../suivi";
import { Bouton, Erreur, Texte, useDonnees } from "../ui";
import { Calibrage, enOrdre } from "./Calibrage";
import { butEnOrdre } from "./Plots";
import { t } from "../langue";

const CADENCE = 60;
const CHAMP_M = 19; // largeur filmée visée : 15 m de course, 3 m pour finir de courir, 1 m de marge
/** Passes : mur, ligne à 3 m, et largeur filmée à 6 m. */
const MUR = { metres: [0, 3], avant: 2, champ: 7.7 };
const BIP = require("../../assets/bip.wav");

type Phase = "cadrage" | "attente" | "course" | "fin";
/** Où apparaissent les repères du but avant d'être déplacés. */
/** Porte et bouts du slalom, à la suite du but, pour le parcours complet vu de 12 m derrière la marque. */
const PARCOURS: Point[] = [[0.41, 0.54], [0.41, 0.41], [0.61, 0.41], [0.61, 0.54], [0.59, 0.62], [0.27, 0.58], [0.34, 0.58], [0.33, 0.67], [0.9, 0.65]];
const BUT: Point[] = [[0.36, 0.5], [0.36, 0.3], [0.64, 0.3], [0.64, 0.5], [0.55, 0.78]];
/** Plots posés au doigt, gardés jusqu'à la fermeture de l'application : un seul calibrage par séance et par
 * disposition des plots (clé : leurs distances). Rien : repères prédéfinis. */
const calibrages: Record<string, Point[] | undefined> = {};
type Props = { joueurId: string; exercice: string; fermer: () => void; envoye: () => void };

export function EcranCamera(props: Props) {
  const camera = useCameraPermission();
  const micro = useMicrophonePermission();
  const [demande, setDemande] = useState(false);
  const { width, height } = useWindowDimensions();

  if (!camera.hasPermission || (micro.canRequestPermission && !demande)) {
    const bloquee = !camera.hasPermission && !camera.canRequestPermission;
    return (
      <Centre>
        <Texte>
          {bloquee
            ? t("La caméra est refusée pour cette application. Autorise-la dans les réglages du téléphone.")
            : t("La caméra filme le passage. Le micro enregistre le bip, pour mesurer la réaction du joueur.")}
        </Texte>
        <Bouton
          genre="principal"
          libelle={bloquee ? t("Ouvrir les réglages") : t("Autoriser la caméra et le micro")}
          onPress={async () => {
            if (bloquee) return Linking.openSettings();
            if (!camera.hasPermission) await camera.requestPermission();
            if (micro.canRequestPermission) await micro.requestPermission();
            setDemande(true);
          }}
        />
        <Bouton plein libelle={t("Fermer")} onPress={props.fermer} />
      </Centre>
    );
  }
  if (height > width)
    return (
      <Centre>
        <Texte>{t("Tourne le téléphone à l'horizontale.")}</Texte>
        <Bouton plein libelle={t("Fermer")} onPress={props.fermer} />
      </Centre>
    );
  return <Prise {...props} son={micro.hasPermission} />;
}

function Prise({ joueurId, exercice, fermer, envoye, son }: Props & { son: boolean }) {
  useKeepAwake();
  const appareil = useCameraDevice("back");
  const sortie = useVideoOutput({ targetResolution: CommonResolutions.FHD_16_9, enableAudio: son, fileType: "mp4" });
  // La cadence d'abord : c'est elle qui fait la précision des temps. Sans stabilisation, qui déforme les distances.
  const [contraintes] = useState<Constraint[]>(() => [{ fps: CADENCE }, { videoStabilizationMode: "off" }]);
  const [cadence, setCadence] = useState<number>();
  const [prete, setPrete] = useState(false);
  const [visible, setVisible] = useState(true);
  const [phase, setPhase] = useState<Phase>("cadrage");
  const [tour, setTour] = useState(1);
  const [compte, setCompte] = useState(0); // 3, 2, 1 avant le bip
  const [versLaGauche, setVersLaGauche] = useState(false);
  const { metres, reperes, avant, champ, apresBip, departs = 1, visible: aVoir } = PASSAGES[exercice];
  const cle = String(reperes ?? metres); // les trois exercices de tir partagent leur calibrage
  const valide = reperes ? butEnOrdre : enOrdre;
  const mur = exercice === "passes";
  const parcours = exercice === "parcours";
  const [plots, setPlots] = useState(calibrages[cle]);
  const [reglage, setReglage] = useState(false);
  function garder(nouveaux: Point[] | undefined) {
    calibrages[cle] = nouveaux;
    setPlots(nouveaux);
    setReglage(false);
  }
  const [erreur, setErreur] = useState<string>();
  const [video, setVideo] = useState<string>();
  const bip = useAudioPlayer(BIP);
  const enregistreur = useRef<Recorder>(undefined);
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const essai = useRef(0); // un essai abandonné ne doit plus rien changer à l'écran

  useEffect(() => {
    // Haut-parleur, même en mode silencieux et pendant l'enregistrement.
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, interruptionMode: "mixWithOthers" }).catch(() => undefined);
    return () => void setAudioModeAsync({ playsInSilentMode: false, allowsRecording: false }).catch(() => undefined);
  }, []);

  function abandonner() {
    essai.current++;
    clearTimeout(minuteur.current);
    setCompte(0);
    enregistreur.current?.cancelRecording().catch(() => undefined);
    enregistreur.current = undefined;
  }
  useEffect(() => {
    const suivi = AppState.addEventListener("change", (etat) => {
      setVisible(etat === "active");
      if (etat === "background" && enregistreur.current) {
        abandonner();
        setPhase("cadrage");
        setErreur(t("Enregistrement interrompu. Recommence le passage."));
      }
    });
    return () => {
      suivi.remove();
      abandonner();
    };
  }, []);

  async function lancer() {
    const moi = ++essai.current;
    const echec = () => {
      if (moi !== essai.current) return;
      abandonner();
      setPhase("cadrage");
      setErreur(t("L'enregistrement a échoué. Vérifie la place libre sur le téléphone, puis recommence."));
    };
    setErreur(undefined);
    setPhase("attente");
    try {
      const nouveau = await sortie.createRecorder({ maxDuration: 50 + 25 * (departs - 1) });
      if (moi !== essai.current) return;
      enregistreur.current = nouveau;
      await nouveau.startRecording((chemin) => {
        const uri = chemin.startsWith("file://") ? chemin : `file://${chemin}`;
        if (moi !== essai.current) return supprimerFichier(uri);
        clearTimeout(minuteur.current);
        enregistreur.current = undefined;
        setVideo(uri);
      }, echec);
      if (moi !== essai.current) return;
      // Attente imprévisible de 4 à 6 s, pour que le joueur ne parte pas par anticipation : le décompte est muet.
      attendre(4000 + Math.random() * 2000, () => {
        setPhase("course");
        sonner(1);
      });
    } catch {
      echec();
    }
  }

  /** Les trois dernières secondes s'affichent : 3, 2, 1. */
  function attendre(duree: number, partir: () => void) {
    const compter = (reste: number) => {
      setCompte(reste);
      if (!reste) return partir();
      minuteur.current = setTimeout(() => compter(reste - 1), 1000);
    };
    minuteur.current = setTimeout(() => compter(3), duree - 3000);
  }

  /** Un départ toutes les 25 s quand l'exercice en compte plusieurs. */
  function sonner(numero: number) {
    bip.seekTo(0).catch(() => undefined);
    bip.play();
    setTour(numero);
    if (numero < departs) attendre(25000, () => sonner(numero + 1));
    else minuteur.current = setTimeout(arreter, apresBip);
  }

  function arreter() {
    clearTimeout(minuteur.current);
    setCompte(0);
    setPhase("fin");
    enregistreur.current?.stopRecording().catch(() => {
      abandonner();
      setPhase("cadrage");
      setErreur(t("L'enregistrement a échoué. Recommence le passage."));
    });
  }

  if (video)
    return (
      <Relecture
        uri={video}
        passage={{ joueurId, exercice, plots }}
        aVoir={aVoir}
        envoye={envoye}
        refaire={() => {
          setVideo(undefined);
          setPhase("cadrage");
        }}
      />
    );
  if (!appareil)
    return (
      <Centre>
        <Texte>{t("Aucune caméra arrière trouvée sur ce téléphone.")}</Texte>
        <Bouton plein libelle={t("Fermer")} onPress={fermer} />
      </Centre>
    );
  const lente = cadence !== undefined && cadence < CADENCE - 5;
  return (
    <View style={styles.noir}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={appareil}
        outputs={[sortie]}
        constraints={contraintes}
        isActive={visible}
        resizeMode="contain"
        orientationSource="interface"
        onSessionConfigSelected={(config) => setCadence(config.selectedFPS)}
        onStarted={() => setPrete(true)}
        onStopped={() => setPrete(false)}
        onError={() => setErreur(t("La caméra ne répond pas. Ferme cet écran, puis rouvre-le."))}
      />
      {plots ? (
        <Calibrage plots={plots} noms={parcours ? reperes!.map((_, i) => String(i + 1)) : reperes ?? metres.map((distance) => `${distance} m`)} deplacer={reglage ? setPlots : undefined} />
      ) : metres.length ? (
        <Reperes versLaGauche={versLaGauche} avant={avant} metres={metres} champ={champ} />
      ) : mur ? (
        <Reperes versLaGauche={versLaGauche} avant={MUR.avant} metres={MUR.metres} champ={MUR.champ} noms={[t("Mur"), t("Ballon")]} />
      ) : reperes ? null : (
        <Cadre />
      )}
      <View style={styles.haut}>
        <Text style={styles.pastille}>{cadence ? t("{0} images/s", Math.round(cadence)) : t("Caméra…")}</Text>
        {phase === "cadrage" ? <Bouton plein libelle={t("Fermer")} onPress={fermer} /> : null}
      </View>
      {phase === "attente" || phase === "course" ? (
        <Text accessibilityLiveRegion="assertive" style={[styles.annonce, compte ? styles.compte : null]}>
          {compte ? compte : phase === "attente" ? t("À vos marques") : departs > 1 ? t("Départ {0} sur {1}", tour, departs) : metres.length || parcours ? t("Partez !") : mur ? t("Passe !") : reperes ? t("Tire !") : t("Jongle !")}
        </Text>
      ) : null}
      <View style={styles.bas}>
        {erreur ? <Erreur texte={erreur} /> : null}
        {phase === "cadrage" && reglage && plots ? (
          <>
            <Text style={styles.consigne}>
              {parcours ? (valide(plots) ? t("1 à 4 : coins du but, du bas gauche au bas droit. 5 : marque de tir. 6 et 7 : porte. 8 et 9 : premier et dernier plots du slalom. Ne bouge plus le téléphone ensuite.") : t("Ces repères ne suivent pas le plan du parcours.")) : reperes ? (valide(plots) ? t("Fais glisser les 4 premières croix sur les coins du but, la dernière sur la marque de tir. Ne bouge plus le téléphone ensuite.") : t("Ces repères ne forment pas un but avec la marque devant.")) : enOrdre(plots) ? t("Fais glisser chaque croix sur la base de son plot. Ne bouge plus le téléphone ensuite.") : t("Les plots doivent se suivre : {0} m.", metres.join(", "))}
            </Text>
            <View style={styles.boutons}>
              <Bouton plein libelle={reperes ? t("Placer après le film") : t("Repères prédéfinis")} onPress={() => garder(undefined)} />
              {reperes ? null : <Bouton plein libelle={t("Inverser le sens")} onPress={() => setPlots([...plots].reverse())} />}
              <Bouton genre="principal" libelle={reperes ? t("Valider les repères") : t("Valider les plots")} disabled={!valide(plots)} onPress={() => garder(plots)} />
            </View>
          </>
        ) : phase === "cadrage" ? (
          <>
            <Text style={styles.consigne}>
              {lente
                ? t("Ce téléphone ne filme pas à 60 images/s : les temps seront moins précis.")
                : reperes
                  ? plots ? t("Les croix sont toujours sur le but et la marque ? Lance quand le joueur est prêt.") : parcours ? t("Cadre le but entier, la porte et les 5 plots, avec 2 m de chaque côté du slalom. Place les repères maintenant, ou après le film.") : t("Cadre le but entier et la ligne de tir. Place les repères maintenant, ou après le film.")
                : plots
                  ? t("Les croix sont toujours sur les plots ? Lance quand le joueur est prêt et immobile.")
                  : mur
                    ? t("Place le mur et le ballon posé sur leurs repères, à 3 m l'un de l'autre. Lance quand le ballon est immobile.")
                    : !metres.length
                      ? t("Place le joueur de profil dans le cadre, les pieds sur la ligne du bas. Lance quand il a le ballon en mains.")
                      : t("Place chaque plot sur son repère, ou pose les repères toi-même. Lance quand le joueur est immobile.")}
              {son || !metres.length ? "" : t(" Micro refusé : la réaction ne sera pas mesurée.")}
            </Text>
            <View style={styles.boutons}>
              {metres.length || reperes ? (
                <Bouton
                  plein
                  libelle={plots ? t("Refaire le calibrage") : reperes ? t("Placer les repères") : t("Placer les plots")}
                  onPress={() => {
                    if (!plots) setPlots(reperes ? (parcours ? PARCOURS : BUT) : metres.map((distance) => [part(distance, avant, versLaGauche, champ), 0.62]));
                    setReglage(true);
                  }}
                />
              ) : null}
              {plots || !(metres.length || mur) ? null : <Bouton plein libelle={t("Inverser le sens")} onPress={() => setVersLaGauche((gauche) => !gauche)} />}
              <Bouton genre="principal" libelle={t("Lancer le départ")} disabled={!prete} onPress={lancer} />
            </View>
          </>
        ) : (
          <Bouton
            plein
            libelle={phase === "attente" ? t("Annuler") : t("Arrêter")}
            disabled={phase === "fin"}
            onPress={() => {
              if (phase === "course") return arreter();
              abandonner();
              setPhase("cadrage");
            }}
          />
        )}
      </View>
    </View>
  );
}

/** Place d'un repère prédéfini, en part de la largeur de l'image. */
function part(metres: number, avant: number, versLaGauche: boolean, champ = CHAMP_M) {
  const place = (metres + avant) / champ;
  return versLaGauche ? 1 - place : place;
}

/** Où doivent tomber les plots dans l'image, calés sur le cadre 16:9 réellement filmé. */
function Reperes({ versLaGauche, avant, metres, champ, noms }: { versLaGauche: boolean; avant: number; metres: number[]; champ?: number; noms?: string[] }) {
  const [zone, setZone] = useState({ width: 0, height: 0 });
  const largeur = Math.min(zone.width, (zone.height * 16) / 9);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.milieu]} onLayout={(e) => setZone(e.nativeEvent.layout)}>
      <View style={{ width: largeur, height: (largeur * 9) / 16 }}>
        {metres.map((distance, i) => (
          <View key={distance} style={[styles.repere, { left: `${part(distance, avant, versLaGauche, champ) * 100}%` }]}>
            <Text style={styles.metres}>{noms ? noms[i] : `${distance} m`}</Text>
            <View style={styles.trait} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Sans plots : où placer le joueur, au milieu, avec de la place au-dessus pour le ballon. */
function Cadre() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.milieu]}>
      <View style={styles.cadre} />
    </View>
  );
}

function Relecture(props: { uri: string; passage: Passage; aVoir: string; envoye: () => void; refaire: () => void }) {
  const { uri } = props;
  const { envoyer } = useSuivi();
  const api = useApi();
  const { donnees: joueur } = useDonnees(() => api.joueur(props.passage.joueurId)); // son nom, pour le message d'envoi
  const confiee = useRef(false);
  const lecteur = useVideoPlayer(uri, (l) => {
    l.loop = true;
    l.play();
  });
  // La vidéo de l'enfant ne reste pas sur le téléphone : effacée ici si on refait ou quitte, par le suivi une fois envoyée.
  useEffect(
    () => () => {
      if (!confiee.current) supprimerFichier(uri);
    },
    [uri],
  );
  return (
    <View style={styles.noir}>
      <VideoView player={lecteur} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
      <View style={styles.bas}>
        <Text style={styles.consigne}>{props.passage.exercice === "saut" ? t("Le joueur et ses pieds sont visibles {0} ?", props.aVoir) : props.passage.exercice === "jonglage" ? t("Le joueur et le ballon sont visibles {0} ?", props.aVoir) : props.passage.exercice === "parcours" ? t("Le but entier, la porte et le slalom sont visibles {0} ?", props.aVoir) : PASSAGES[props.passage.exercice].reperes ? t("Le but entier et les 3 tirs sont visibles {0} ?", props.aVoir) : props.passage.exercice === "passes" ? t("Le joueur et le mur sont visibles {0} ?", props.aVoir) : t("Le joueur et tous les plots sont visibles {0} ?", props.aVoir)}</Text>
        <View style={styles.boutons}>
          <Bouton plein libelle={t("Refaire")} onPress={props.refaire} />
          <Bouton
            genre="principal"
            libelle={t("Envoyer")}
            onPress={() => {
              if (confiee.current) return;
              confiee.current = true;
              envoyer(props.passage, uri, joueur?.surnom);
              props.envoye();
            }}
          />
        </View>
      </View>
    </View>
  );
}

function Centre({ children }: { children: ReactNode }) {
  return (
    <View style={[styles.noir, styles.milieu]}>
      <View style={{ gap: spacing.md, padding: spacing.lg, maxWidth: 480 }}>{children}</View>
    </View>
  );
}

const voile = "rgba(10,14,21,0.75)";
const styles = StyleSheet.create({
  noir: { flex: 1, backgroundColor: "#000" },
  milieu: { alignItems: "center", justifyContent: "center" },
  haut: { position: "absolute", top: spacing.md, left: spacing.xl, right: spacing.xl, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  pastille: { color: colors.ink, fontSize: 14, fontFamily: fonts.bold, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.pill, overflow: "hidden", backgroundColor: voile },
  annonce: { position: "absolute", top: spacing.lg, alignSelf: "center", color: colors.ink, fontFamily: fonts.display, fontSize: 52, textTransform: "uppercase" },
  compte: { fontSize: 96 },
  bas: { position: "absolute", bottom: spacing.md, left: spacing.xl, right: spacing.xl, gap: spacing.sm, alignItems: "center" },
  boutons: { flexDirection: "row", gap: spacing.md },
  consigne: { color: colors.ink, fontFamily: fonts.text, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.sm, overflow: "hidden", backgroundColor: voile },
  repere: { position: "absolute", top: "30%", height: "36%", width: 60, marginLeft: -30, alignItems: "center" },
  cadre: { position: "absolute", top: "26%", bottom: "24%", aspectRatio: 0.6, borderWidth: 2, borderBottomWidth: 4, borderColor: colors.orange, borderRadius: radii.sm },
  metres: { color: colors.ink, fontSize: 14, fontFamily: fonts.bold, paddingHorizontal: 6, borderRadius: 6, overflow: "hidden", backgroundColor: voile },
  trait: { flex: 1, width: 2, backgroundColor: colors.orange },
});
