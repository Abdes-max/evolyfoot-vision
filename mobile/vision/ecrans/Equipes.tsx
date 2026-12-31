import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { CATEGORIES, type Categorie, type Equipe, type Import, type JoueurListe } from "../api";
import { useApi } from "../contexte";
import { choisirEquipe, useEffectif } from "../equipe";
import { colors, fonts } from "../theme";
import { Bouton, Carte, Champ, Chargement, Erreur, Gras, Ligne, Liste, Page, Supprimer, Texte, texteErreur, useDonnees } from "../ui";
import { pl, t } from "../langue";

/** Joueurs et équipes, avec le choix d'équipe commun à tous les écrans. */
export function useGroupe() {
  const api = useApi();
  const { donnees, erreur, recharger } = useDonnees(() => Promise.all([api.joueurs(), api.equipes()]));
  const [tous, equipes] = donnees ?? [];
  return { tous, equipes, erreur, recharger, ...useEffectif(tous, equipes) };
}

/** Rien tant qu'il n'y a pas d'équipe. */
export function ChoixEquipe({ equipes = [], choix, seuls }: { equipes?: Equipe[]; choix: string | null; seuls?: boolean }) {
  if (!equipes.length) return null;
  return (
    <View accessibilityLabel={t("Équipe affichée")} style={styles.equipes}>
      {[{ id: null, nom: t("Tous") }, ...equipes, ...(seuls ? [{ id: "", nom: t("Sans équipe") }] : [])].map(({ id, nom }) => (
        <Bouton key={id} petit actif={id === choix} libelle={nom} onPress={() => choisirEquipe(id)} />
      ))}
    </View>
  );
}

/** Un choix parmi plusieurs, sur une ou plusieurs lignes. */
export function Choix<T extends string>({ titre, valeur, options, change }: { titre: string; valeur: T; options: { id: T; nom: string }[]; change: (valeur: T) => void }) {
  return (
    <View accessibilityLabel={titre} accessibilityRole="radiogroup">
      <Text style={styles.legende}>{titre}</Text>
      <View style={styles.choix}>
        {options.map(({ id, nom }) => (
          <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: valeur === id }} onPress={() => change(id)} style={styles.un}>
            <View style={[styles.rond, valeur === id && { borderColor: colors.primary }]}>{valeur === id ? <View style={styles.coche} /> : null}</View>
            <Texte>{nom}</Texte>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export const Categories = ({ valeur, change }: { valeur: Categorie; change: (categorie: Categorie) => void }) => (
  <Choix titre={t("Catégorie")} valeur={valeur} options={(Object.keys(CATEGORIES) as Categorie[]).map((id) => ({ id, nom: CATEGORIES[id] }))} change={change} />
);

/** `ouvrir` : une équipe, ou « nouvelle ». */
export function EcranEquipes({ ouvrir }: { ouvrir: (id: string) => void }) {
  const { tous, equipes, erreur, recharger } = useGroupe();
  return (
    <Page titre={t("Équipes")} sous={t("Range tes joueurs par équipe. Un joueur est dans une seule équipe à la fois.")} retour recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!equipes && !erreur ? <Chargement /> : null}
      {equipes?.length === 0 ? <Texte vide>{t("Aucune équipe pour l'instant.")}</Texte> : null}
      {tous && equipes?.length ? (
        <Liste>
          {equipes.map(({ id, nom, categorie }, rang) => (
            <Ligne
              key={id}
              premiere={rang === 0}
              titre={nom}
              detail={CATEGORIES[categorie]}
              droite={<Texte note>{pl(tous.filter((joueur) => joueur.equipe_id === id).length, "{0} joueur", "{0} joueurs")}</Texte>}
              onPress={() => ouvrir(id)}
            />
          ))}
        </Liste>
      ) : null}
      {equipes ? <Bouton genre="principal" libelle={t("Créer une équipe")} onPress={() => ouvrir("nouvelle")} /> : null}
      {equipes ? <Importer importe={recharger} /> : null}
    </Page>
  );
}

function Importer({ importe }: { importe: () => void }) {
  const api = useApi();
  const [code, setCode] = useState("");
  const [bilan, setBilan] = useState<Import>();
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  async function importer() {
    setOccupe(true);
    setErreur(undefined);
    setBilan(undefined);
    try {
      const fait = await api.importerEquipe(code);
      choisirEquipe(fait.id);
      setBilan(fait);
      setCode("");
      importe();
    } catch (raison) {
      setErreur(texteErreur(raison));
    }
    setOccupe(false);
  }
  return (
    <Carte espace={16} titre={t("Importer depuis EvolyFoot Coach")}>
      <Texte>{t("Dans EvolyFoot Coach, ouvre Équipe, puis « Envoyer l'équipe vers Vision », et recopie le code ici.")}</Texte>
      <Champ
        libelle={t("Code de l'équipe")}
        aide={t("Prénom, nom, poste, numéro et pied fort de tes joueurs sont enregistrés dans Vision. Pour un enfant, il faut l'accord des parents. En retour, EvolyFoot Coach peut lire leurs notes, sans les vidéos.")}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect={false}
        maxLength={20}
        onChangeText={setCode}
        placeholder="ABCD-2345"
        value={code}
      />
      {erreur ? <Erreur texte={erreur} /> : null}
      <View accessibilityLiveRegion="polite">
        {bilan ? (
          <Texte>
            <Gras>{t("Équipe importée.")}</Gras> {pl(bilan.ajoutes, "{0} joueur ajouté", "{0} joueurs ajoutés")}
            {bilan.mis_a_jour > 0 && `, ${t("{0} mis à jour", bilan.mis_a_jour)}`}.
          </Texte>
        ) : null}
      </View>
      <Bouton libelle={t("Importer l'équipe")} occupe={occupe} disabled={!code.trim()} onPress={importer} />
    </Carte>
  );
}

export function EcranEquipe({ id, garde, supprime }: { id: string; garde: () => void; supprime: () => void }) {
  const api = useApi();
  const { tous, equipes, erreur, recharger } = useGroupe();
  const [avecJoueurs, setAvecJoueurs] = useState(false);
  const effectif = tous?.filter((joueur) => joueur.equipe_id === id).length ?? 0;
  const nouvelle = id === "nouvelle";
  const equipe = equipes?.find((une) => une.id === id);
  return (
    <Page titre={nouvelle ? t("Nouvelle équipe") : (equipe?.nom ?? t("Équipe"))} retour>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!equipes && !erreur ? <Chargement /> : null}
      {equipes && !equipe && !nouvelle ? <Texte vide>{t("Cette équipe n'existe plus.")}</Texte> : null}
      {tous && equipes && (equipe || nouvelle) ? <Saisie equipe={equipe} equipes={equipes} joueurs={tous} garde={garde} /> : null}
      {equipe ? (
        <Supprimer
          libelle={t("Supprimer cette équipe")}
          confirmation={
            avecJoueurs
              ? t("Supprimer l'équipe {0}, ses joueurs, leurs tests et leurs vidéos ? C'est définitif.", equipe.nom)
              : t("Supprimer l'équipe {0} ? Ses joueurs et leurs tests sont gardés.", equipe.nom)
          }
          action={async () => {
            await api.supprimerEquipe(id, avecJoueurs);
            supprime();
          }}
        >
          {effectif > 0 ? <Case coche={avecJoueurs} nom={pl(effectif, "Supprimer aussi son joueur", "Supprimer aussi ses {0} joueurs")} onPress={() => setAvecJoueurs(!avecJoueurs)} /> : null}
        </Supprimer>
      ) : null}
    </Page>
  );
}

export function Case({ coche, nom, detail, onPress }: { coche: boolean; nom: string; detail?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: coche }} onPress={onPress} style={styles.membre}>
      <View style={[styles.case, coche && styles.cochee]}>
        {coche ? (
          <Svg width={14} height={14} viewBox="0 0 14 14">
            <Path d="M2 7.5 5.5 11 12 3" fill="none" stroke={colors.paper} strokeWidth={2.5} />
          </Svg>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Texte>{nom}</Texte>
        {detail ? <Texte note>{detail}</Texte> : null}
      </View>
    </Pressable>
  );
}

function Saisie({ equipe, equipes, joueurs, garde }: { equipe?: Equipe; equipes: Equipe[]; joueurs: JoueurListe[]; garde: () => void }) {
  const api = useApi();
  const [nom, setNom] = useState(equipe?.nom ?? "");
  const [categorie, setCategorie] = useState<Categorie>(equipe?.categorie ?? "u10");
  const [membres, setMembres] = useState(() => new Set(equipe ? joueurs.filter((joueur) => joueur.equipe_id === equipe.id).map(({ id }) => id) : []));
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  async function enregistrer() {
    setOccupe(true);
    try {
      choisirEquipe((await api.garderEquipe(equipe?.id ?? null, { nom, categorie, joueurs: [...membres] })).id);
      garde();
    } catch (raison) {
      setErreur(texteErreur(raison));
      setOccupe(false);
    }
  }
  function basculer(id: string) {
    const suite = new Set(membres);
    if (!suite.delete(id)) suite.add(id);
    setMembres(suite);
  }
  return (
    <Carte espace={16}>
      <Champ libelle={t("Nom de l'équipe")} autoComplete="off" maxLength={30} onChangeText={setNom} value={nom} />
      <Categories valeur={categorie} change={setCategorie} />
      {joueurs.length ? (
        <View>
          <Text style={[styles.legende, { marginBottom: 4 }]}>{t("Joueurs de l'équipe")}</Text>
          {joueurs.map(({ id, surnom, equipe_id }) => {
            const autre = equipe_id !== equipe?.id && equipes.find((une) => une.id === equipe_id);
            return (
              <Case key={id} coche={membres.has(id)} nom={surnom} detail={autre ? t("Aujourd'hui dans {0}", autre.nom) : undefined} onPress={() => basculer(id)} />
            );
          })}
        </View>
      ) : null}
      {erreur ? <Erreur texte={erreur} /> : null}
      <Bouton genre="principal" libelle={t("Enregistrer")} occupe={occupe} disabled={!nom.trim()} onPress={enregistrer} />
    </Carte>
  );
}

const styles = StyleSheet.create({
  equipes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  legende: { color: colors.ink, fontFamily: fonts.semi, fontSize: 17, lineHeight: 25 },
  choix: { flexDirection: "row", flexWrap: "wrap", columnGap: 24, rowGap: 4 },
  un: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9 },
  rond: { width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 2, borderColor: colors.muted },
  coche: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  membre: { minHeight: 44, paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 9 },
  case: { width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 3, borderWidth: 1.5, borderColor: colors.muted },
  cochee: { borderColor: colors.primary, backgroundColor: colors.primary },
});
