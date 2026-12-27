import { useState } from "react";
import { View } from "react-native";
import { CATEGORIES, type Categorie, type Equipe } from "../api";
import { useApi } from "../contexte";
import { Bouton, Carte, Champ, Chargement, date, Erreur, Ligne, Liste, Page, Resultat, Texte, texteErreur } from "../ui";
import { t } from "../langue";
import { Categories, Choix, ChoixEquipe, useGroupe } from "./Equipes";

/** `ajouter` : le formulaire est déjà ouvert ; `ferme` : il vient d'être quitté. */
export function EcranJoueurs({ ajouter = false, ferme, ouvrirJoueur, gererEquipes }: { ajouter?: boolean; ferme?: () => void; ouvrirJoueur: (id: string) => void; gererEquipes: () => void }) {
  const { tous, equipes, effectif: joueurs, equipe, erreur, recharger, ...filtre } = useGroupe();
  const [ajout, setAjout] = useState(ajouter);
  function quitter() {
    setAjout(false);
    ferme?.();
  }
  return (
    <Page titre={t("Joueurs")} sous={t("Choisis un joueur pour voir son profil, ses notes et ses tests.")} recharger={recharger}>
      {erreur ? <Erreur texte={erreur} reessayer={recharger} /> : null}
      {!joueurs && !erreur ? <Chargement /> : null}
      <ChoixEquipe equipes={equipes} {...filtre} />
      {joueurs?.length === 0 && !ajout ? <Texte vide>{tous?.length ? t("Aucun joueur dans cette équipe.") : t("Aucun joueur pour l'instant. Ajoute le premier pour commencer.")}</Texte> : null}
      {joueurs?.length ? (
        <Liste>
          {joueurs.map((joueur, rang) => (
            <Ligne
              key={joueur.id}
              premiere={rang === 0}
              titre={joueur.surnom}
              detail={CATEGORIES[joueur.categorie] + (joueur.dernier_test ? t(", testé le {0}", date(joueur.dernier_test.cree_le)) : "")}
              droite={joueur.dernier_test ? <Resultat test={joueur.dernier_test} /> : <Texte note>{t("Pas encore testé")}</Texte>}
              onPress={() => ouvrirJoueur(joueur.id)}
            />
          ))}
        </Liste>
      ) : null}
      {equipes && ajout ? (
        <NouveauJoueur
          equipes={equipes}
          equipe={equipe}
          annuler={quitter}
          ajoute={(id) => {
            quitter();
            ouvrirJoueur(id);
          }}
        />
      ) : null}
      {joueurs && !ajout ? <Bouton genre="principal" libelle={t("Ajouter un joueur")} onPress={() => setAjout(true)} /> : null}
      {joueurs && !ajout ? <Bouton libelle={t("Gérer les équipes")} onPress={gererEquipes} /> : null}
    </Page>
  );
}

function NouveauJoueur({ equipes, equipe, annuler, ajoute }: { equipes: Equipe[]; equipe?: Equipe; annuler: () => void; ajoute: (id: string) => void }) {
  const api = useApi();
  const [surnom, setSurnom] = useState("");
  const [categorie, setCategorie] = useState<Categorie>(equipe?.categorie ?? "u10");
  const [equipeId, setEquipeId] = useState(equipe?.id ?? "");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  async function ajouter() {
    setOccupe(true);
    try {
      ajoute((await api.ajouterJoueur(surnom, categorie, equipeId)).id);
    } catch (raison) {
      setErreur(texteErreur(raison));
      setOccupe(false);
    }
  }
  return (
    <Carte espace={16} titre={t("Nouveau joueur")}>
      <Champ
        libelle={t("Surnom")}
        aide={t("Un surnom suffit, pas de nom de famille. Pour un enfant, il faut l'accord des parents avant de filmer.")}
        autoFocus
        autoComplete="off"
        maxLength={30}
        onChangeText={setSurnom}
        value={surnom}
      />
      {equipes.length ? (
        <Choix
          titre={t("Équipe")}
          valeur={equipeId}
          options={[{ id: "", nom: t("Sans équipe") }, ...equipes]}
          change={(id) => {
            setEquipeId(id);
            setCategorie(equipes.find((une) => une.id === id)?.categorie ?? categorie);
          }}
        />
      ) : null}
      <Categories valeur={categorie} change={setCategorie} />
      {erreur ? <Erreur texte={erreur} /> : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Bouton style={{ flex: 1 }} genre="principal" libelle={t("Ajouter")} occupe={occupe} disabled={!surnom.trim()} onPress={ajouter} />
        <Bouton style={{ flex: 1 }} libelle={t("Annuler")} onPress={annuler} />
      </View>
    </Carte>
  );
}
