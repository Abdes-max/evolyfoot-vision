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
import { supprimerFichier } from "../envoi";
import { colors, fonts, radii, spacing } from "../theme";
import { Avancement, Bouton, Erreur, Texte } from "../ui";
import { useEnvoi } from "../useEnvoi";

const CADENCE = 60;
const APRES_BIP_MS = 9000; // réaction, 15 m d'un enfant lent et freinage
const CHAMP_M = 19; // largeur filmée visée : 1 m avant le départ, 15 m de course, 3 m de freinage
const BIP = require("../../assets/bip.wav");

type Phase = "cadrage" | "attente" | "course" | "fin";
type Props = { joueurId: string; fermer: () => void; ouvrirTest: (id: string) => void };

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
            ? "La caméra est refusée pour cette application. Autorise-la dans les réglages du téléphone."
            : "La caméra filme le sprint. Le micro enregistre le bip, pour mesurer la réaction du joueur."}
        </Texte>
        <Bouton
          genre="principal"
          libelle={bloquee ? "Ouvrir les réglages" : "Autoriser la caméra et le micro"}
          onPress={async () => {
            if (bloquee) return Linking.openSettings();
            if (!camera.hasPermission) await camera.requestPermission();
            if (micro.canRequestPermission) await micro.requestPermission();
            setDemande(true);
          }}
        />
        <Bouton libelle="Fermer" onPress={props.fermer} />
      </Centre>
    );
  }
  if (height > width)
    return (
      <Centre>
        <Texte>{"Tourne le téléphone à l'horizontale."}</Texte>
        <Bouton libelle="Fermer" onPress={props.fermer} />
      </Centre>
    );
  return <Prise {...props} son={micro.hasPermission} />;
}

function Prise({ joueurId, fermer, ouvrirTest, son }: Props & { son: boolean }) {
  useKeepAwake();
  const appareil = useCameraDevice("back");
  const sortie = useVideoOutput({ targetResolution: CommonResolutions.FHD_16_9, enableAudio: son, fileType: "mp4" });
  // La cadence d'abord : c'est elle qui fait la précision des temps. Sans stabilisation, qui déforme les distances.
  const [contraintes] = useState<Constraint[]>(() => [{ fps: CADENCE }, { videoStabilizationMode: "off" }]);
  const [cadence, setCadence] = useState<number>();
  const [prete, setPrete] = useState(false);
  const [visible, setVisible] = useState(true);
  const [phase, setPhase] = useState<Phase>("cadrage");
  const [versLaGauche, setVersLaGauche] = useState(false);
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
    enregistreur.current?.cancelRecording().catch(() => undefined);
    enregistreur.current = undefined;
  }
  useEffect(() => {
    const suivi = AppState.addEventListener("change", (etat) => {
      setVisible(etat === "active");
      if (etat === "background" && enregistreur.current) {
        abandonner();
        setPhase("cadrage");
        setErreur("Enregistrement interrompu. Recommence le passage.");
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
      setErreur("L'enregistrement a échoué. Vérifie la place libre sur le téléphone, puis recommence.");
    };
    setErreur(undefined);
    setPhase("attente");
    try {
      const nouveau = await sortie.createRecorder({ maxDuration: 40 });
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
      // Attente imprévisible de 3 à 6 s, pour que le joueur ne parte pas par anticipation.
      minuteur.current = setTimeout(
        () => {
          bip.seekTo(0).catch(() => undefined);
          bip.play();
          setPhase("course");
          minuteur.current = setTimeout(arreter, APRES_BIP_MS);
        },
        3000 + Math.random() * 3000,
      );
    } catch {
      echec();
    }
  }

  function arreter() {
    clearTimeout(minuteur.current);
    setPhase("fin");
    enregistreur.current?.stopRecording().catch(() => {
      abandonner();
      setPhase("cadrage");
      setErreur("L'enregistrement a échoué. Recommence le passage.");
    });
  }

  if (video)
    return (
      <Relecture
        uri={video}
        joueurId={joueurId}
        ouvrirTest={ouvrirTest}
        refaire={() => {
          setVideo(undefined);
          setPhase("cadrage");
        }}
      />
    );
  if (!appareil)
    return (
      <Centre>
        <Texte>Aucune caméra arrière trouvée sur ce téléphone.</Texte>
        <Bouton libelle="Fermer" onPress={fermer} />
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
        onError={() => setErreur("La caméra ne répond pas. Ferme cet écran, puis rouvre-le.")}
      />
      <Reperes versLaGauche={versLaGauche} />
      <View style={styles.haut}>
        <Text style={styles.pastille}>{cadence ? `${Math.round(cadence)} images/s` : "Caméra…"}</Text>
        {phase === "cadrage" ? <Bouton libelle="Fermer" onPress={fermer} /> : null}
      </View>
      {phase === "attente" || phase === "course" ? (
        <Text accessibilityLiveRegion="assertive" style={styles.annonce}>
          {phase === "attente" ? "À vos marques" : "Partez !"}
        </Text>
      ) : null}
      <View style={styles.bas}>
        {erreur ? <Erreur texte={erreur} /> : null}
        {phase === "cadrage" ? (
          <>
            <Text style={styles.consigne}>
              {lente
                ? "Ce téléphone ne filme pas à 60 images/s : les temps seront moins précis."
                : "Place chaque plot sur son repère, puis lance quand le joueur est prêt et immobile."}
              {son ? "" : " Micro refusé : la réaction ne sera pas mesurée."}
            </Text>
            <View style={styles.boutons}>
              <Bouton libelle="Inverser le sens" onPress={() => setVersLaGauche((avant) => !avant)} />
              <Bouton genre="principal" libelle="Lancer le sprint" disabled={!prete} onPress={lancer} />
            </View>
          </>
        ) : (
          <Bouton
            libelle={phase === "attente" ? "Annuler" : "Arrêter"}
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

/** Où doivent tomber les plots dans l'image, calés sur le cadre 16:9 réellement filmé. */
function Reperes({ versLaGauche }: { versLaGauche: boolean }) {
  const [zone, setZone] = useState({ width: 0, height: 0 });
  const largeur = Math.min(zone.width, (zone.height * 16) / 9);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.milieu]} onLayout={(e) => setZone(e.nativeEvent.layout)}>
      <View style={{ width: largeur, height: (largeur * 9) / 16 }}>
        {[0, 5, 10, 15].map((metres) => {
          const part = (metres + 1) / CHAMP_M;
          return (
            <View key={metres} style={[styles.repere, { left: `${(versLaGauche ? 1 - part : part) * 100}%` }]}>
              <Text style={styles.metres}>{metres} m</Text>
              <View style={styles.trait} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Relecture(props: { uri: string; joueurId: string; ouvrirTest: (id: string) => void; refaire: () => void }) {
  const { uri } = props;
  const { part, erreur, envoyer } = useEnvoi(props.joueurId, props.ouvrirTest);
  const lecteur = useVideoPlayer(uri, (l) => {
    l.loop = true;
    l.play();
  });
  // Refaire, envoyer ou quitter : dans tous les cas, la vidéo de l'enfant ne reste pas sur le téléphone.
  useEffect(() => () => supprimerFichier(uri), [uri]);
  return (
    <View style={styles.noir}>
      <VideoView player={lecteur} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
      <View style={styles.bas}>
        {erreur ? <Erreur texte={erreur} /> : null}
        {part === undefined ? (
          <>
            <Text style={styles.consigne}>Le joueur et les 4 plots sont visibles du départ au plot 15 m ?</Text>
            <View style={styles.boutons}>
              <Bouton libelle="Refaire" onPress={props.refaire} />
              <Bouton genre="principal" libelle="Envoyer" onPress={() => void envoyer(uri)} />
            </View>
          </>
        ) : (
          <View style={styles.envoi}>
            <Avancement part={part} />
          </View>
        )}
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
  pastille: { color: colors.ink, fontSize: 14, fontWeight: "800", paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.pill, overflow: "hidden", backgroundColor: voile },
  annonce: { position: "absolute", top: spacing.lg, alignSelf: "center", color: colors.ink, fontFamily: fonts.display, fontSize: 52, textTransform: "uppercase" },
  bas: { position: "absolute", bottom: spacing.md, left: spacing.xl, right: spacing.xl, gap: spacing.sm, alignItems: "center" },
  boutons: { flexDirection: "row", gap: spacing.md },
  consigne: { color: colors.ink, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.sm, overflow: "hidden", backgroundColor: voile },
  envoi: { width: "100%", maxWidth: 420, padding: spacing.md, borderRadius: radii.md, backgroundColor: voile },
  repere: { position: "absolute", top: "30%", height: "36%", width: 60, marginLeft: -30, alignItems: "center" },
  metres: { color: colors.ink, fontSize: 14, fontWeight: "800", paddingHorizontal: 6, borderRadius: 6, overflow: "hidden", backgroundColor: voile },
  trait: { flex: 1, width: 2, backgroundColor: colors.orange },
});
