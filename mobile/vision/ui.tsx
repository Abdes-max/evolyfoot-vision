import type { Confiance, TestResume } from "./api";
import { VersionContexte } from "./contexte";
import { useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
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
        {chiffre.valeur} <Text style={styles.note}>{chiffre.unite}</Text>
      </Text>
      <Text style={styles.note}>{chiffre.detail}</Text>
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
export const dateCourte = (iso: string) => {
  const jour = new Date(iso);
  const [quantieme, mois] = [jour.getDate(), jour.getMonth() + 1].map((n) => String(n).padStart(2, "0"));
  return langue === "de" ? `${quantieme}.${mois}.` : `${quantieme}/${mois}`;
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

export function Page({ titre, sous, recharger, children }: { titre: string; sous?: string; recharger?: () => Promise<void>; children: ReactNode }) {
  const [tire, setTire] = useState(false);
  const bas = useSafeAreaInsets().bottom;
  return (
    <ScrollView
      contentContainerStyle={[styles.page, { paddingBottom: spacing.xl + bas }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      style={styles.fond}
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
        <Text accessibilityRole="header" style={styles.titre}>
          {titre}
        </Text>
        {sous ? <Text style={styles.sous}>{sous}</Text> : null}
      </View>
      {children}
    </ScrollView>
  );
}

export function Chargement() {
  return <ActivityIndicator accessibilityLabel={t("Chargement")} color={colors.primary} style={{ marginTop: spacing.xl }} />;
}

export function Carte({ titre, detail, children }: { titre?: string; detail?: string; children: ReactNode }) {
  return (
    <View style={styles.carte}>
      {titre ? (
        <View style={styles.enTete}>
          <Text accessibilityRole="header" style={styles.titreCarte}>
            {titre}
          </Text>
          {detail ? <Text style={styles.note}>{detail}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Texte({ children, note }: { children: ReactNode; note?: boolean }) {
  return <Text style={note ? styles.note : styles.texte}>{children}</Text>;
}

export const Bientot = () => <Text style={styles.bientot}>{t("Bientôt")}</Text>;

type Genre = "principal" | "secondaire" | "discret" | "danger";
export function Bouton({ libelle, genre = "secondaire", occupe, disabled, ...reste }: Omit<PressableProps, "children" | "style"> & { libelle: string; genre?: Genre; occupe?: boolean }) {
  const inactif = Boolean(disabled || occupe);
  const encre = genre === "principal" ? colors.actionInk : genre === "danger" ? colors.danger : genre === "discret" ? colors.muted : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactif, busy: Boolean(occupe) }}
      disabled={inactif}
      style={({ pressed }) => [styles.bouton, styles[genre], (inactif || pressed) && { opacity: 0.6 }]}
      {...reste}
    >
      {occupe ? <ActivityIndicator color={encre} /> : null}
      <Text style={[styles.libelle, { color: encre }]}>{libelle}</Text>
    </Pressable>
  );
}

export function Champ({ libelle, aide, ...saisie }: { libelle: string; aide?: string } & TextInputProps) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={styles.etiquette}>{libelle}</Text>
      <TextInput accessibilityLabel={libelle} placeholderTextColor={colors.muted} style={styles.saisie} {...saisie} />
      {aide ? <Text style={styles.note}>{aide}</Text> : null}
    </View>
  );
}

export function Erreur({ texte, reessayer }: { texte: string; reessayer?: () => void }) {
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.erreur}>
      <Text style={styles.texte}>{texte}</Text>
      {reessayer ? <Bouton libelle={t("Réessayer")} onPress={reessayer} /> : null}
    </View>
  );
}

export function Barre({ part, record }: { part: number; record?: boolean }) {
  return (
    <View style={styles.piste}>
      <View style={[styles.barre, { width: `${Math.min(1, Math.max(0, part)) * 100}%`, backgroundColor: record ? colors.success : colors.primary }]} />
    </View>
  );
}

/** Suppression en deux temps : le premier appui demande confirmation. */
export function Supprimer({ libelle, confirmation, action }: { libelle: string; confirmation: string; action: () => Promise<void> }) {
  const [demande, setDemande] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string>();
  if (!demande) return <Bouton genre="discret" libelle={libelle} onPress={() => setDemande(true)} />;
  return (
    <View style={styles.erreur}>
      <Text style={styles.texte}>{erreur ?? confirmation}</Text>
      <Bouton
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
      <Bouton libelle={t("Annuler")} disabled={occupe} onPress={() => setDemande(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: colors.paper },
  page: { gap: spacing.md, padding: spacing.md, width: "100%", maxWidth: 680, alignSelf: "center" },
  titre: { color: colors.ink, fontFamily: fonts.display, fontSize: 38, lineHeight: 42, textTransform: "uppercase" },
  sous: { color: colors.muted, fontSize: 15, lineHeight: 21, marginTop: spacing.xs },
  carte: { gap: spacing.md, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  enTete: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.md },
  titreCarte: { flexShrink: 1, color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 28, textTransform: "uppercase" },
  bientot: { overflow: "hidden", paddingHorizontal: 10, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: colors.line, color: colors.muted, fontSize: 12.5, fontWeight: "700" },
  texte: { color: colors.ink, fontSize: 15, lineHeight: 22 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  bouton: {
    minHeight: 52,
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: "transparent",
  },
  principal: { backgroundColor: colors.action },
  secondaire: { backgroundColor: colors.surface, borderColor: colors.line },
  discret: {},
  danger: { borderColor: colors.danger },
  libelle: { fontSize: 16, fontWeight: "800", textAlign: "center" },
  etiquette: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  saisie: {
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    color: colors.ink,
    fontSize: 16,
  },
  erreur: { gap: spacing.md, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  resultat: { alignItems: "flex-end", maxWidth: "55%" },
  chiffre: { color: colors.ink, fontFamily: fonts.display, fontSize: 24, lineHeight: 28 },
  signal: { fontSize: 13.5, fontWeight: "800" },
  piste: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.line },
  barre: { height: 8, borderRadius: 4 },
});
