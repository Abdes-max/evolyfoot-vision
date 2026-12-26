import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Confiance, HORS_LIGNE, type Passage } from "./api";
import { useApi, VersionContexte } from "./contexte";
import { envoyerVideo, supprimerFichier } from "./envoi";
import { exercice as trouver } from "./exercices";
import { colors, fonts, radii, spacing } from "./theme";
import { Barre, nombre, texteErreur } from "./ui";
import { enPhrase, t } from "./langue";

/** Une vidéo confiée au suivi : l'envoi continue quand on change d'écran. */
type Envoi = { cle: number; joueur?: string; passage: Passage; uri: string; part?: number; erreur?: string };
/** Vert : résultat prêt. Gris : en attente. Orange : à regarder. Rouge : à refaire ou refusé. */
type Genre = "bon" | "attente" | "attention" | "erreur";
type Avis = { cle: number; genre: Genre; texte: string; test?: string };
const FINS: Record<Confiance, [Genre, string]> = { sur: ["bon", t("résultat prêt.")], a_verifier: ["attention", t("résultat à vérifier.")], a_refaire: ["erreur", t("passage à refaire.")] };
type Suivi = {
  /** Le fichier appartient ensuite au suivi : il l'efface du téléphone une fois envoyé ou abandonné. */
  envoyer: (passage: Passage, uri: string, joueur?: string) => void;
  /** À appeler quand une analyse vient d'être lancée : son résultat sera annoncé. */
  suivre: (testId: string) => void;
  /** Des vidéos attendent encore leur envoi. */
  occupe: boolean;
};
const Contexte = createContext<Suivi>({ envoyer: () => undefined, suivre: () => undefined, occupe: false });
export const useSuivi = () => useContext(Contexte);

const PAUSE_MS = 4000;
const LECTURE_MS = 10000;
let compteur = 0;

type Props = {
  /** Faux : rien n'est suivi, et les vidéos en attente sont effacées du téléphone. */
  connecte: boolean;
  /** Ce test montre déjà son résultat : rien à annoncer. */
  testOuvert?: string;
  ouvrirTest: (id: string) => void;
  /** Caméra ouverte : aucun message par-dessus. */
  masque?: boolean;
  /** Hauteur de la barre d'onglets, s'il y en a une. */
  bas?: number;
  children: ReactNode;
};

/** Envois et analyses en cours d'un éducateur connecté, et leur annonce en bas de l'écran. */
export function SuiviProvider({ connecte, testOuvert, ouvrirTest, masque, bas = 0, children }: Props) {
  const api = useApi();
  const marge = useSafeAreaInsets().bottom;
  const [envois, setEnvois] = useState<Envoi[]>([]);
  const [avis, setAvis] = useState<Avis[]>([]);
  const [version, setVersion] = useState(0);
  const ouvert = useRef(testOuvert);
  useEffect(() => {
    ouvert.current = testOuvert;
  }, [testOuvert]);
  const attendus = useRef(new Set<string>());
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);
  const taches = useRef(new Map<number, () => void>());
  const file = useRef(Promise.resolve());
  const vivant = useRef(true);

  const annoncer = useCallback((genre: Genre, texte: string, test?: string) => {
    if (vivant.current) setAvis((avant) => [...avant, { cle: ++compteur, genre, texte, test }]);
  }, []);

  const relever = useCallback(async () => {
    clearTimeout(minuteur.current);
    try {
      const encore = new Set(await api.analyses());
      for (const id of [...attendus.current].filter((id) => !encore.has(id))) {
        attendus.current.delete(id);
        const test = await api.test(id).catch((raison) => {
          if (raison instanceof Error && raison.message === HORS_LIGNE) attendus.current.add(id);
          return null; // supprimé entre-temps
        });
        if (!vivant.current) return;
        setVersion((n) => n + 1);
        if (!test || test.id === ouvert.current) continue;
        const [genre, fin]: [Genre, string] =
          test.etape === "termine" ? FINS[test.confiance ?? "sur"] : test.etape === "plots" ? ["attention", t("plots à placer.")] : ["erreur", t("analyse refusée.")];
        annoncer(genre, `${test.joueur}, ${enPhrase(trouver(test.exercice).nom)} : ${fin}`, id);
      }
      for (const id of encore) attendus.current.add(id);
    } catch {
      // Hors ligne : nouvel essai au tour suivant.
    }
    clearTimeout(minuteur.current);
    if (vivant.current && attendus.current.size) minuteur.current = setTimeout(relever, PAUSE_MS);
  }, [annoncer, api]);

  useEffect(() => {
    if (!connecte) return;
    vivant.current = true;
    const enCours = taches.current;
    const depart = setTimeout(relever, 0); // analyses lancées avant, ou depuis un autre appareil
    const retour = AppState.addEventListener("change", (etat) => etat === "active" && void relever());
    return () => {
      clearTimeout(depart);
      retour.remove();
      vivant.current = false;
      clearTimeout(minuteur.current);
      for (const annuler of enCours.values()) annuler();
    };
  }, [connecte, relever]);

  const enAttente = useRef<Envoi[]>([]);
  useEffect(() => {
    enAttente.current = envois;
  }, [envois]);
  useEffect(() => {
    if (!connecte) return;
    const attendusIci = attendus.current;
    return () => {
      for (const { uri } of enAttente.current) supprimerFichier(uri);
      attendusIci.clear();
      setEnvois([]);
      setAvis([]);
    };
  }, [connecte]);

  const suivre = useCallback(
    (id: string) => {
      attendus.current.add(id);
      clearTimeout(minuteur.current);
      minuteur.current = setTimeout(relever, PAUSE_MS);
    },
    [relever],
  );

  const lancer = useCallback(
    (envoi: Envoi) => {
      const changer = (suite: Partial<Envoi>) => vivant.current && setEnvois((avant) => avant.map((autre) => (autre.cle === envoi.cle ? { ...autre, ...suite } : autre)));
      let annule = false;
      taches.current.set(envoi.cle, () => (annule = true));
      // Un envoi à la fois : le réseau du terrain est souvent lent.
      file.current = file.current.then(async () => {
        if (annule || !vivant.current) return;
        try {
          changer({ part: 0 });
          const tache = envoyerVideo(api, envoi.passage, envoi.uri, (part) => changer({ part }));
          taches.current.set(envoi.cle, tache.annuler);
          const test = await tache.fini;
          taches.current.delete(envoi.cle);
          supprimerFichier(envoi.uri);
          setEnvois((avant) => avant.filter(({ cle }) => cle !== envoi.cle));
          suivre(test.id);
          setVersion((n) => n + 1);
          annoncer("attente", t("{0} : vidéo envoyée. Continue, on te prévient quand l'analyse est prête.", test.joueur));
        } catch (raison) {
          changer({ part: undefined, erreur: texteErreur(raison) });
        }
      });
    },
    [annoncer, api, suivre],
  );

  const envoyer = useCallback<Suivi["envoyer"]>(
    (passage, uri, joueur) => {
      const envoi = { joueur, passage, uri, cle: ++compteur };
      setEnvois((avant) => [...avant, envoi]);
      lancer(envoi);
    },
    [lancer],
  );
  const reessayer = (envoi: Envoi) => {
    setEnvois((avant) => avant.map((autre) => (autre.cle === envoi.cle ? { ...autre, erreur: undefined } : autre)));
    lancer(envoi);
  };
  const abandonner = (envoi: Envoi) => {
    taches.current.get(envoi.cle)?.();
    taches.current.delete(envoi.cle);
    supprimerFichier(envoi.uri);
    setEnvois((avant) => avant.filter(({ cle }) => cle !== envoi.cle));
  };

  const premier = avis[0];
  const fermer = useCallback(() => setAvis((avant) => avant.slice(1)), []);
  useEffect(() => {
    if (!premier || masque) return;
    const fin = setTimeout(fermer, LECTURE_MS);
    return () => clearTimeout(fin);
  }, [premier, fermer, masque]);

  const enEchec = envois.find(({ erreur }) => erreur);
  const enCours = envois.find(({ part }) => part !== undefined);
  const nomEnCours = enCours && (enCours.joueur ?? trouver(enCours.passage.exercice).nom);
  const valeur = useMemo(() => ({ envoyer, suivre, occupe: envois.length > 0 }), [envoyer, suivre, envois.length]);
  return (
    <Contexte.Provider value={valeur}>
      <VersionContexte.Provider value={version}>{children}</VersionContexte.Provider>
      {masque ? null : (
        <View style={[styles.annonces, { bottom: marge + bas + spacing.sm }]}>
          {premier ? (
            <View accessibilityLiveRegion="polite" style={[styles.annonce, styles[premier.genre]]}>
              <Text style={styles.texte}>{premier.texte}</Text>
              {premier.test ? (
                <Lien
                  libelle={t("Voir")}
                  onPress={() => {
                    fermer();
                    ouvrirTest(premier.test!);
                  }}
                />
              ) : null}
              <Lien libelle="×" nom={t("Fermer le message")} onPress={fermer} />
            </View>
          ) : null}
          {enEchec ? (
            <View accessibilityRole="alert" style={[styles.annonce, styles.erreur, styles.echec]}>
              <Text style={[styles.texte, { flexBasis: "100%" }]}>{t("{0} : vidéo non envoyée. {1}", enEchec.joueur ?? trouver(enEchec.passage.exercice).nom, enEchec.erreur)}</Text>
              <Lien libelle={t("Réessayer")} onPress={() => reessayer(enEchec)} />
              <Lien libelle={t("Abandonner")} onPress={() => abandonner(enEchec)} />
            </View>
          ) : null}
          {enCours ? (
            <View style={[styles.annonce, styles.attente]}>
              <View style={{ flex: 1, gap: 6, paddingVertical: 4 }}>
                <Text style={styles.libelle}>
                  {enCours.part! < 1 ? t("{0} : envoi {1} %", nomEnCours, nombre(enCours.part! * 100, 0)) : t("{0} : lecture de la vidéo…", nomEnCours)}
                  {envois.length > 1 ? t(", {0} vidéos à envoyer", envois.length) : ""}
                </Text>
                <Barre part={enCours.part!} />
              </View>
              <Lien libelle={t("Annuler")} onPress={() => abandonner(enCours)} />
            </View>
          ) : null}
        </View>
      )}
    </Contexte.Provider>
  );
}

function Lien({ libelle, nom = libelle, onPress }: { libelle: string; nom?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={nom} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.lien, pressed && { opacity: 0.6 }]}>
      <Text style={styles.action}>{libelle}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  annonces: { position: "absolute", left: 12, right: 12, gap: spacing.sm, alignItems: "center", pointerEvents: "box-none" },
  annonce: { width: "100%", maxWidth: 520, flexDirection: "row", alignItems: "center", gap: 6, padding: 6, paddingLeft: 16, borderRadius: radii.md, borderWidth: 1, boxShadow: "0 6px 24px #000000aa" },
  bon: { borderColor: colors.success, backgroundColor: "#0c2a1a" },
  attente: { borderColor: "#7d7a86", backgroundColor: "#2a2931" },
  attention: { borderColor: colors.orange, backgroundColor: "#3a200c" },
  erreur: { borderColor: colors.danger, backgroundColor: "#451019" },
  echec: { flexWrap: "wrap" },
  texte: { flex: 1, color: colors.ink, fontFamily: fonts.text, fontSize: 16, lineHeight: 23 },
  libelle: { color: colors.ink, fontFamily: fonts.text, fontSize: 16, lineHeight: 23 },
  lien: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  action: { color: colors.ink, fontFamily: fonts.bold, fontSize: 16 },
});
