import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useKeepAwake } from "expo-keep-awake";
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CATEGORIES } from "../api";
import { useApi } from "../contexte";
import { exercice } from "../exercices";
import { nouvelleSeance, palierFini, situation, useBips } from "../navette";
import { colors, fonts, radii } from "../theme";
import { Bouton, Carte, Chargement, Erreur, nombre, Page, Texte, texteErreur } from "../ui";
import { pl, t } from "../langue";
import { Case, ChoixEquipe, useGroupe } from "./Equipes";
import { Affiche } from "./Test";

const NAVETTE = require("../../assets/navette.wav");
const PALIER = require("../../assets/palier.wav");

/** Navettes de 20 m pour un groupe. `seul` : le joueur depuis la fiche duquel le test est lancé. */
export function EcranEndurance({ seul, enregistre }: { seul?: string; enregistre: () => void }) {
  useKeepAwake();
  const api = useApi();
  const { tous, equipes, effectif, equipe, erreur, recharger, ...filtre } = useGroupe();
  const [absents, setAbsents] = useState(new Set<string>());
  const [arrets, setArrets] = useState<Record<string, number>>({});
  const [phase, setPhase] = useState<"choix" | "course" | "fin">("choix");
  const [seance, setSeance] = useState("");
  const [refus, setRefus] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const navette = useAudioPlayer(NAVETTE);
  const nouveau = useAudioPlayer(PALIER);
  function sonner(palier: boolean) {
    const son = palier ? nouveau : navette;
    son.seekTo(0).catch(() => undefined);
    son.play();
  }
  const { etat, faites, demarrer, arreter, fini } = useBips(sonner);
  useEffect(() => {
    // Les bips s'entendent même si le téléphone est en silencieux.
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers" }).catch(() => undefined);
    return () => void setAudioModeAsync({ playsInSilentMode: false }).catch(() => undefined);
  }, []);

  const groupe = seul ? tous?.filter(({ id }) => id === seul) : effectif;
  const possibles = groupe?.filter(({ categorie }) => categorie !== "u8") ?? [];
  const partants = possibles.filter(({ id }) => !absents.has(id));
  const enCourse = partants.filter(({ id }) => !(id in arrets));
  const nom = exercice("endurance").nom;

  function terminer() {
    arreter();
    // Arrêt décidé par l'éducateur : ceux qui couraient encore gardent les navettes déjà faites.
    if (etat !== "veille") setArrets({ ...Object.fromEntries(enCourse.map(({ id }) => [id, Math.max(0, faites)])), ...arrets });
    setPhase("fin");
  }
  function lancer() {
    setArrets({});
    setRefus(undefined);
    setSeance(nouvelleSeance());
    setPhase("course");
    demarrer();
  }
  async function enregistrer() {
    setOccupe(true);
    setRefus(undefined);
    try {
      await api.endurance(seance, partants.filter(({ id }) => arrets[id] > 0).map(({ id }) => ({ joueur_id: id, navettes: arrets[id] })));
      enregistre();
    } catch (raison) {
      setRefus(texteErreur(raison));
      setOccupe(false);
    }
  }

  if (phase === "course") {
    const { palier, vitesse, navettes, dansPalier } = situation(faites);
    return (
      <Plein titre={nom}>
        <Affiche
          valeur={faites < 0 ? t("Prêts") : String(faites)}
          unite={faites < 0 ? "" : pl(faites, "navette", "navettes")}
          texte={faites < 0 ? t("Départ au premier bip.") : t("Palier {0} à {1} km/h, navette {2} sur {3}", palier, nombre(vitesse, 1), Math.min(dansPalier + 1, navettes), navettes)}
        />
        {etat === "veille" ? <Erreur texte={t("Les bips se sont arrêtés : le téléphone s'est mis en veille ou a changé d'application. Seuls les joueurs déjà arrêtés ont un résultat.")} /> : null}
        <Carte titre={pl(enCourse.length, "{0} joueur en course", "{0} joueurs en course")}>
          <Texte note>{t("Touche un joueur dès qu'il s'arrête, ou qu'il manque la ligne deux fois de suite. Touche-le encore pour corriger.")}</Texte>
          <View style={styles.coureurs}>
            {partants.map(({ id, surnom }) => {
              const arrete = id in arrets;
              const ferme = faites < 0 || etat === "veille";
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: arrete, disabled: ferme }}
                  disabled={ferme}
                  onPress={() => {
                    const suite = { ...arrets };
                    if (arrete) delete suite[id];
                    else suite[id] = faites;
                    setArrets(suite);
                  }}
                  style={({ pressed }) => [styles.coureur, arrete && styles.arrete, (ferme || pressed) && { opacity: 0.5 }]}
                >
                  <Text style={styles.nom}>{surnom}</Text>
                  <Texte note>{arrete ? pl(arrets[id], "{0} navette", "{0} navettes") : t("en course")}</Texte>
                </Pressable>
              );
            })}
          </View>
        </Carte>
        <Bouton
          genre={enCourse.length && etat === "marche" && !fini ? "secondaire" : "principal"}
          libelle={enCourse.length && etat === "marche" ? t("Arrêter pour tous") : t("Voir les résultats")}
          onPress={terminer}
        />
      </Plein>
    );
  }

  if (phase === "fin") {
    const classes = partants.filter(({ id }) => arrets[id] > 0).sort((un, autre) => arrets[autre.id] - arrets[un.id]);
    return (
      <Plein titre={nom} sous={t("Résultats à enregistrer")}>
        {refus ? <Erreur texte={refus} /> : null}
        {classes.length ? (
          <View style={styles.liste}>
            {classes.map(({ id, surnom }, rang) => (
              <View key={id} style={[styles.resultat, rang > 0 && { borderTopWidth: 1 }]}>
                <Text style={styles.nom}>{surnom}</Text>
                <Texte note>{pl(arrets[id], "{0} navette", "{0} navettes")}, {palierFini(arrets[id]) ? t("palier {0}", palierFini(arrets[id])) : t("premier palier non terminé")}</Texte>
              </View>
            ))}
          </View>
        ) : (
          <Texte vide>{t("Aucun résultat à enregistrer.")}</Texte>
        )}
        {classes.length ? <Bouton genre="principal" libelle={t("Enregistrer")} occupe={occupe} onPress={enregistrer} /> : null}
        <Bouton libelle={t("Recommencer sans enregistrer")} disabled={occupe} onPress={() => setPhase("choix")} />
      </Plein>
    );
  }

  return (
    <Page titre={nom} sous={t("Qui court ?")} retour>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!groupe && !erreur ? <Chargement /> : null}
      {seul ? null : <ChoixEquipe equipes={equipes} {...filtre} />}
      {groupe && !possibles.length ? <Texte vide>{t("Aucun joueur à partir de U10-U11 : avant cet âge, ce test est trop exigeant.")}</Texte> : null}
      {possibles.length ? (
        <Carte>
          <View>
            {possibles.map(({ id, surnom, categorie }) => (
              <Case
                key={id}
                coche={!absents.has(id)}
                nom={surnom}
                detail={CATEGORIES[categorie]}
                onPress={() => {
                  const suite = new Set(absents);
                  if (!suite.delete(id)) suite.add(id);
                  setAbsents(suite);
                }}
              />
            ))}
          </View>
          {possibles.length < (groupe?.length ?? 0) ? <Texte note>{t("Les U8-U9 ne sont pas proposés : ce test est trop exigeant à leur âge.")}</Texte> : null}
        </Carte>
      ) : null}
      <Bouton libelle={t("Essayer le son")} onPress={() => sonner(true)} />
      <Bouton genre="principal" libelle={t("Démarrer les bips")} disabled={!partants.length} onPress={lancer} />
      <Texte note>{t("Le premier bip part 5 s après. Garde l'écran allumé et cette page ouverte jusqu'à la fin.")}</Texte>
    </Page>
  );
}

/** Par-dessus le menu, et sans retour : un appui à côté ne fait pas perdre le test. */
const Plein = (props: { titre: string; sous?: string; children: ReactNode }) => (
  <Modal animationType="none" onRequestClose={() => undefined}>
    <Page {...props} />
  </Modal>
);

const styles = StyleSheet.create({
  coureurs: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  coureur: { flexGrow: 1, flexBasis: "45%", minHeight: 64, justifyContent: "center", alignItems: "center", padding: 8, borderRadius: radii.md, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.paper },
  arrete: { borderColor: colors.line, backgroundColor: colors.surface },
  nom: { color: colors.ink, fontFamily: fonts.bold, fontSize: 17, lineHeight: 25 },
  liste: { borderRadius: radii.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  resultat: { minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 8, paddingHorizontal: 20, borderColor: colors.line },
});
