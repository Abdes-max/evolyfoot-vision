import type { Confiance, TestResume } from "./api";
import { VersionContexte } from "./contexte";
import { router, useFocusEffect } from "expo-router";
import { Degrade } from "./Degrade";
import { FondPhoto, SurPhoto } from "./FondPhoto";
import { type ReactNode, type Ref, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  type PressableProps,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, radii, spacing } from "./theme";
import { langue, pl, t } from "./langue";

// Écrit à la main plutôt qu'avec Intl : le format ne dépend pas du moteur JavaScript du téléphone.
export const nombre = (valeur: number, decimales = 2) => (langue === "en" ? valeur.toFixed(decimales) : valeur.toFixed(decimales).replace(".", ","));
/** Une vitesse se lit en km/h ; l'API la donne en m/s. */
export const enClair = (valeur: number, unite: string): [number, string] => (unite === "m/s" ? [valeur * 3.6, "km/h"] : [valeur, unite]);
export const kmh = (valeur: number) => nombre(valeur * 3.6, 1);

/** Le chiffre principal d'un test, et son détail ; rien tant que l'analyse n'est pas finie. */
export type Resume = { valeur: string; unite: string; detail: string };
export const plotsDeplaces = (nombre: number | null) =>
  nombre === null ? t("plots non contrôlés") : nombre === 0 ? t("aucun plot déplacé") : pl(nombre, "{0} plot déplacé", "{0} plots déplacés");
export function resume(test: TestResume): Resume | null {
  if (test.parcours_s != null) return { valeur: nombre(test.parcours_s), unite: "s", detail: t("pénalités comprises") };
  if (test.temps_total_s != null) return { valeur: nombre(test.temps_total_s), unite: "s", detail: t("demi-tour {0} s", nombre(test.demi_tour_s!)) };
  if (test.slalom_s != null) return { valeur: nombre(test.slalom_s), unite: "s", detail: plotsDeplaces(test.plots_deplaces ?? null) };
  if (test.touches != null) return { valeur: nombre(test.touches, 0), unite: pl(test.touches, "touche", "touches"), detail: t("série de {0}", test.serie_max) };
  if (test.passes != null) return { valeur: nombre(test.passes, 0), unite: pl(test.passes, "passe", "passes"), detail: t("en 30 s") };
  if (test.sprint_moyen_s != null) return { valeur: nombre(test.sprint_moyen_s), unite: "s", detail: t("en moyenne sur 6 sprints") };
  if (test.longueur_cm != null) return { valeur: nombre(test.longueur_cm, 0), unite: "cm", detail: t("en 3 sauts") };
  if (test.hauteur_cm != null) return { valeur: nombre(test.hauteur_cm, 0), unite: "cm", detail: t("en 3 sauts") };
  if (test.navettes != null) return { valeur: nombre(test.navettes, 0), unite: pl(test.navettes, "navette", "navettes"), detail: test.palier ? t("palier {0}", test.palier) : t("premier palier non terminé") };
  if (test.points != null) return { valeur: nombre(test.points, 0), unite: "/ 9", detail: pl(test.tirs_cadres ?? 0, "{0} tir cadré", "{0} tirs cadrés") };
  if (test.vitesse_max_m_s === null || test.temps_15m_s === null) return null;
  return { valeur: kmh(test.vitesse_max_m_s), unite: "km/h", detail: `${nombre(test.temps_15m_s)} s` };
}
/** Dans les listes : rien quand le résultat est sûr. */
export const doute = ({ confiance, valide }: { confiance: Confiance | null; valide?: boolean }) => (valide ? t("validé") : confiance === "a_refaire" ? t("à refaire") : confiance === "a_verifier" ? t("à vérifier") : "");
const ETAPES = { plots: t("Plots à placer"), analyse: t("Analyse en cours"), echec: t("Analyse refusée"), termine: "" };
/** Dans les listes, à droite : le résultat, son détail et s'il faut le contrôler ; sinon, où en est le test. */
export function Resultat({ test }: { test: TestResume }) {
  const chiffre = resume(test);
  const signal = doute(test) ? <Text style={[styles.signal, { color: test.valide ? colors.success : colors.warn }]}>{doute(test)}</Text> : null;
  if (!chiffre) return signal ?? <Text style={styles.note}>{ETAPES[test.etape]}</Text>;
  return (
    <View style={styles.resultat}>
      <Text style={styles.chiffre}>
        {chiffre.valeur} <Text style={styles.unite}>{chiffre.unite}</Text>
      </Text>
      <Text style={[styles.note, { textAlign: "right" }]}>{chiffre.detail}</Text>
      {signal}
    </View>
  );
}
const MOIS = {
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
}[langue];
export function date(iso: string): string {
  const jour = new Date(iso);
  const [quantieme, mois, annee] = [jour.getDate(), MOIS[jour.getMonth()], jour.getFullYear()];
  if (langue === "es") return `${quantieme} de ${mois} de ${annee}`;
  return `${quantieme}${langue === "de" ? "." : langue === "fr" && quantieme === 1 ? "er" : ""} ${mois} ${annee}`;
}
// Les abréviations du site, écrites à la main : « 26 déc. ».
const COURTS = {
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"],
  de: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
}[langue];
export const dateCourte = (iso: string) => {
  const jour = new Date(iso);
  return `${jour.getDate()}${langue === "de" ? "." : ""} ${COURTS[jour.getMonth()]}`;
};
export const texteErreur = (erreur: unknown) => (erreur instanceof Error ? erreur.message : t("Une erreur est survenue. Réessaie."));

/** Charge une donnée à chaque retour sur l'écran, et à la demande. */
export function useDonnees<T>(charger: () => Promise<T>) {
  const [etat, setEtat] = useState<{ donnees?: T; erreur?: string }>({});
  const dernier = useRef(charger);
  const tour = useRef(0);
  useEffect(() => {
    dernier.current = charger;
  });
  const recharger = useCallback(async () => {
    const moi = ++tour.current;
    try {
      const donnees = await dernier.current();
      if (moi === tour.current) setEtat({ donnees });
    } catch (erreur) {
      if (moi === tour.current) setEtat((avant) => ({ ...avant, erreur: texteErreur(erreur) }));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void recharger();
      return () => void tour.current++;
    }, [recharger]),
  );
  const version = useContext(VersionContexte);
  useEffect(() => {
    if (version) void recharger();
  }, [version, recharger]);
  return { ...etat, recharger };
}

/** `retour` : le lien du haut ; l'application hôte garde aussi son geste de retour. `fond` : la photo derrière la page, avant la connexion. */
export function Page(props: { titre: string; sous?: string; retour?: boolean; logo?: boolean; fond?: boolean; recharger?: () => Promise<void>; children: ReactNode }) {
  const { titre, sous, recharger, fond = false } = props;
  const [tire, setTire] = useState(false);
  const haut = useSafeAreaInsets().top;
  return (
    <View style={styles.fond}>
      {fond ? <FondPhoto /> : <Degrade halo={{ x: 0.8, rx: 0.72, ry: 0.42, couleur: "#2a0d4a", opacite: 1 }} />}
      <ScrollView
        contentContainerStyle={[styles.page, { paddingTop: Math.max(20, haut + 8) }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          recharger && (
            <RefreshControl
              refreshing={tire}
              tintColor={colors.primary}
              onRefresh={async () => {
                setTire(true);
                await recharger();
                setTire(false);
              }}
            />
          )
        }
      >
        <View>
          {props.retour ? (
            <Pressable accessibilityRole="link" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={({ pressed }) => [styles.retour, pressed && { opacity: 0.6 }]}>
              <Text style={[styles.texte, { color: fond ? colors.ink : colors.primary }]}>{t("‹ Retour")}</Text>
            </Pressable>
          ) : null}
          {props.logo ? <Logo taille={88} rayon={20} /> : null}
          <Text accessibilityRole="header" style={[styles.titre, props.logo && { marginTop: 18 }]}>
            {titre}
          </Text>
          {sous ? <Text style={[styles.sous, fond && styles.clair]}>{sous}</Text> : null}
        </View>
        <SurPhoto value={fond}>{props.children}</SurPhoto>
      </ScrollView>
    </View>
  );
}

export const Logo = ({ taille, rayon }: { taille: number; rayon: number }) => (
  <Image accessibilityLabel="EvolyFoot Vision" source={require("./logo.png")} style={{ width: taille, height: taille, borderRadius: rayon }} />
);

export function Chargement() {
  return <ActivityIndicator accessibilityLabel={t("Chargement")} color={colors.primary} style={{ marginTop: spacing.xl }} />;
}

/** `lien` : « Voir plus » à droite du titre. `espace` : entre les éléments, 16 dans un formulaire. */
export function Carte(props: { titre?: string; detail?: string; lien?: () => void; espace?: number; children: ReactNode }) {
  const { titre, detail, lien, espace = 10 } = props;
  const surPhoto = useContext(SurPhoto);
  return (
    <View style={[styles.carte, surPhoto && styles.carteSurPhoto, { gap: espace }]}>
      {titre ? (
        <View style={styles.enTete}>
          <Text accessibilityRole="header" style={styles.titreCarte}>
            {titre}
          </Text>
          {detail ? <Text style={styles.detail}>{detail}</Text> : null}
          {lien ? (
            <Pressable accessibilityRole="link" accessibilityLabel={`${titre} : ${t("Voir plus ›")}`} hitSlop={12} onPress={lien}>
              <Text style={[styles.detail, { fontSize: 15, color: colors.primary }]}>{t("Voir plus ›")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {props.children}
    </View>
  );
}

/** `vide` : à la place d'une liste sans élément. */
export function Texte({ children, note, vide }: { children: ReactNode; note?: boolean; vide?: boolean }) {
  const surPhoto = useContext(SurPhoto);
  return <Text style={note ? [styles.note, surPhoto && styles.clair] : [styles.texte, vide && { color: colors.muted, paddingVertical: 28 }]}>{children}</Text>;
}
export const Gras = ({ children, couleur = colors.ink }: { children: ReactNode; couleur?: string }) => <Text style={{ color: couleur, fontFamily: fonts.bold }}>{children}</Text>;

/** Liste à puces. */
export const Puces = ({ textes, espace = 8 }: { textes: string[]; espace?: number }) => (
  <View style={{ gap: espace }}>
    {textes.map((texte) => (
      <View key={texte} style={styles.puce}>
        <View style={styles.rond} />
        <Text style={[styles.texte, { flex: 1 }]}>{texte}</Text>
      </View>
    ))}
  </View>
);

export const Bientot = () => <Text style={styles.bientot}>{t("Bientôt")}</Text>;

type Genre = "principal" | "secondaire" | "discret" | "danger" | "lien";
const ENCRES: Record<Genre, string> = { principal: colors.actionInk, secondaire: colors.ink, discret: colors.muted, danger: colors.dangerInk, lien: colors.primary };
type Bouton = Omit<PressableProps, "children" | "style"> & {
  libelle: string;
  genre?: Genre;
  occupe?: boolean;
  /** Choix en cours, parmi plusieurs boutons. */
  actif?: boolean;
  /** Sur l'image de la caméra : fond plein, pour rester lisible. */
  plein?: boolean;
  petit?: boolean;
  style?: ViewStyle;
};
export function Bouton({ libelle, genre = "secondaire", occupe, actif, plein, petit, disabled, style, ...reste }: Bouton) {
  const inactif = Boolean(disabled || occupe);
  const encre = actif ? colors.primary : ENCRES[genre];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactif, busy: Boolean(occupe), selected: actif }}
      disabled={inactif}
      style={({ pressed }) => [styles.bouton, styles[genre], petit && styles.petit, actif && { borderColor: colors.primary }, plein && genre === "secondaire" && { backgroundColor: colors.surface }, style, inactif ? { opacity: 0.45 } : pressed && { opacity: 0.6 }]}
      {...reste}
    >
      {occupe ? <ActivityIndicator color={encre} /> : null}
      <Text style={[styles.libelle, { color: encre }, petit && { fontSize: 15 }, (genre === "discret" || genre === "lien") && { fontFamily: fonts.text }]}>{libelle}</Text>
    </Pressable>
  );
}

/** Lien souligné, à gauche. */
export const Lien = ({ libelle, onPress }: { libelle: string; onPress: () => void }) => (
  <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.lienTexte, pressed && { opacity: 0.6 }]}>
    <Text style={[styles.texte, { color: colors.primary, textDecorationLine: "underline" }]}>{libelle}</Text>
  </Pressable>
);

export function Champ({ libelle, aide, ...saisie }: { libelle: string; aide?: string; ref?: Ref<TextInput> } & TextInputProps) {
  const surPhoto = useContext(SurPhoto);
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.etiquette}>{libelle}</Text>
      <TextInput accessibilityLabel={libelle} placeholderTextColor={colors.muted} style={[styles.saisie, surPhoto && styles.saisieSurPhoto]} {...saisie} />
      {aide ? <Text style={[styles.note, surPhoto && styles.clair]}>{aide}</Text> : null}
    </View>
  );
}

/** `titre` : en gras, au début de la première ligne. */
export function Erreur({ titre, texte, suite, reessayer }: { titre?: string; texte: string; suite?: string; reessayer?: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.erreur}>
      <Texte>
        {titre ? <Gras>{titre} </Gras> : null}
        {texte}
      </Texte>
      {suite ? <Texte>{suite}</Texte> : null}
      {reessayer ? <Bouton libelle={t("Réessayer")} onPress={reessayer} /> : null}
    </View>
  );
}

export function Barre({ part, record }: { part: number; record?: boolean }) {
  return (
    <View style={styles.piste}>
      <View style={[styles.barre, { width: `${Math.min(1, Math.max(0, part)) * 100}%`, backgroundColor: record ? colors.success : colors.violet }]}>
        {record ? null : <Degrade couleurs={[colors.violet, "#ff2e93"]} rayon={4} />}
      </View>
    </View>
  );
}

/** Lignes d'une même carte, séparées par un trait. */
export const Liste = ({ children }: { children: ReactNode }) => <View style={styles.liste}>{children}</View>;
export function Ligne(props: { titre: string; detail?: string; premiere: boolean; droite?: ReactNode; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} style={({ pressed }) => [styles.ligne, !props.premiere && styles.separee, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.texte, { fontFamily: fonts.bold }]}>{props.titre}</Text>
        {props.detail ? <Text style={styles.note}>{props.detail}</Text> : null}
      </View>
      {props.droite}
    </Pressable>
  );
}

/** Suppression en deux temps : le premier appui demande confirmation. */
export function Supprimer({ libelle, confirmation, action, children }: { libelle: string; confirmation: string; action: () => Promise<void>; children?: ReactNode }) {
  const [demande, setDemande] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string>();
  if (!demande) return <Bouton genre="discret" libelle={libelle} onPress={() => setDemande(true)} />;
  return (
    <View style={styles.erreur}>
      <Text style={styles.texte}>{erreur ?? confirmation}</Text>
      {children}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Bouton
        style={{ flex: 1 }}
        genre="danger"
        libelle={t("Supprimer")}
        occupe={occupe}
        onPress={async () => {
          setOccupe(true);
          try {
            await action();
          } catch (raison) {
            setErreur(texteErreur(raison));
            setOccupe(false);
          }
        }}
      />
      <Bouton style={{ flex: 1 }} libelle={t("Annuler")} disabled={occupe} onPress={() => setDemande(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: colors.paper },
  page: { gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: 40, width: "100%", maxWidth: 720, alignSelf: "center" },
  retour: { alignSelf: "flex-start", paddingVertical: 10, paddingRight: 16 },
  titre: { color: colors.ink, fontFamily: fonts.display, fontSize: 42, lineHeight: 44, textTransform: "uppercase" },
  sous: { color: colors.muted, fontFamily: fonts.text, fontSize: 17, lineHeight: 25, marginTop: 4 },
  clair: { color: colors.mutedOnPhoto },
  carte: { padding: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  carteSurPhoto: { backgroundColor: "#160c2a80", borderColor: "#ffffff24" },
  enTete: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  titreCarte: { flexShrink: 1, color: colors.ink, fontFamily: fonts.display, fontSize: 25, lineHeight: 26, textTransform: "uppercase" },
  detail: { color: colors.muted, fontFamily: fonts.semi, fontSize: 14, lineHeight: 20 },
  bientot: { overflow: "hidden", paddingHorizontal: 10, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: "#ffffff14", color: colors.muted, fontFamily: fonts.semi, fontSize: 13, lineHeight: 19 },
  texte: { color: colors.ink, fontFamily: fonts.text, fontSize: 17, lineHeight: 25 },
  note: { color: colors.muted, fontFamily: fonts.text, fontSize: 15, lineHeight: 22 },
  puce: { flexDirection: "row", paddingLeft: 4 },
  rond: { width: 6, height: 6, marginTop: 10, marginRight: 10, borderRadius: 3, backgroundColor: colors.ink },
  bouton: {
    maxWidth: "100%", minHeight: 50, flexDirection: "row", gap: spacing.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: 18, paddingVertical: 10, borderRadius: radii.pill, borderWidth: 1.5, borderColor: "transparent" },
  petit: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 6 },
  principal: { backgroundColor: colors.action },
  secondaire: { backgroundColor: colors.veil, borderColor: colors.line },
  discret: {},
  lien: {},
  danger: { backgroundColor: colors.danger },
  libelle: { fontFamily: fonts.semi, fontSize: 17, lineHeight: 24, textAlign: "center" },
  lienTexte: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  etiquette: { color: colors.ink, fontFamily: fonts.semi, fontSize: 17, lineHeight: 25 },
  saisie: { minHeight: 50, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.sm, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.paper, color: colors.ink, fontFamily: fonts.text, fontSize: 17 },
  saisieSurPhoto: { backgroundColor: "#0b041899", borderColor: "#ffffff33" },
  erreur: { gap: 10, paddingHorizontal: 18, paddingVertical: 14, borderRadius: radii.md, backgroundColor: colors.dangerSoft },
  resultat: { alignItems: "flex-end", gap: 2, maxWidth: "55%" },
  chiffre: { color: colors.ink, fontFamily: fonts.display, fontSize: 28, lineHeight: 30 },
  unite: { color: colors.muted, fontFamily: fonts.text, fontSize: 15, lineHeight: 20 },
  signal: { fontFamily: fonts.semi, fontSize: 15, lineHeight: 22 },
  piste: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.line },
  barre: { height: 8, borderRadius: 4, overflow: "hidden" },
  liste: { borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, overflow: "hidden" },
  ligne: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: 20, paddingVertical: 14 },
  separee: { borderTopWidth: 1, borderColor: colors.line },
});
