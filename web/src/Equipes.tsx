import { type FormEvent, useState } from "react";
import { api, CATEGORIES, type Categorie, type Equipe, type Import, type JoueurListe } from "./api";
import { choisirEquipe, useEffectif } from "./equipe";
import { Erreur, Page, Supprimer, texteErreur, useData } from "./ui";
import { pl, t } from "./langue";

/** Joueurs et équipes, avec le choix d'équipe commun à tous les écrans. */
export function useGroupe() {
  const { data, error, reload } = useData(() => Promise.all([api.joueurs(), api.equipes()]), "groupe");
  const [tous, equipes] = data ?? [];
  return { tous, equipes, error, reload, ...useEffectif(tous, equipes) };
}

/** Rien tant qu'il n'y a pas d'équipe. */
export function ChoixEquipe({ equipes = [], choix, seuls }: { equipes?: Equipe[]; choix: string | null; seuls?: boolean }) {
  if (!equipes.length) return null;
  return (
    <div className="choix-axe equipes" role="group" aria-label={t("Équipe affichée")}>
      {[{ id: null, nom: t("Tous") }, ...equipes, ...(seuls ? [{ id: "", nom: t("Sans équipe") }] : [])].map(({ id, nom }) => (
        <button key={id} aria-pressed={id === choix} onClick={() => choisirEquipe(id)}>
          {nom}
        </button>
      ))}
    </div>
  );
}

export function Categories({ valeur, change }: { valeur: Categorie; change: (categorie: Categorie) => void }) {
  return (
    <fieldset>
      <legend>{t("Catégorie")}</legend>
      {(Object.keys(CATEGORIES) as Categorie[]).map((key) => (
        <label key={key} className="choix">
          <input type="radio" name="categorie" checked={valeur === key} onChange={() => change(key)} />
          {CATEGORIES[key]}
        </label>
      ))}
    </fieldset>
  );
}

export function Equipes() {
  const { tous, equipes, error, reload } = useGroupe();
  return (
    <Page titre={t("Équipes")} sous={t("Range tes joueurs par équipe. Un joueur est dans une seule équipe à la fois.")} retour="#/joueurs">
      {error && <Erreur texte={error} reessayer={reload} />}
      {equipes?.length === 0 && <p className="vide">{t("Aucune équipe pour l'instant.")}</p>}
      {tous && equipes && equipes.length > 0 && (
        <ul className="liste">
          {equipes.map(({ id, nom, categorie }) => (
            <li key={id}>
              <a href={`#/equipes/${id}`}>
                <span>
                  <strong>{nom}</strong>
                  <small>{CATEGORIES[categorie]}</small>
                </span>
                <small>{pl(tous.filter((joueur) => joueur.equipe_id === id).length, "{0} joueur", "{0} joueurs")}</small>
              </a>
            </li>
          ))}
        </ul>
      )}
      {equipes && (
        <a className="bouton principal" href="#/equipes/nouvelle">
          {t("Créer une équipe")}
        </a>
      )}
      {equipes && <Importer importe={reload} />}
    </Page>
  );
}

function Importer({ importe }: { importe: () => void }) {
  const [code, setCode] = useState("");
  const [bilan, setBilan] = useState<Import>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    setBilan(undefined);
    try {
      const fait = await api.importerEquipe(code);
      choisirEquipe(fait.id);
      setBilan(fait);
      setCode("");
      importe();
    } catch (reason) {
      setError(texteErreur(reason));
    }
    setBusy(false);
  }
  return (
    <form className="carte" onSubmit={submit}>
      <h2>{t("Importer depuis EvolyFoot Coach")}</h2>
      <p>{t("Dans EvolyFoot Coach, ouvre Équipe, puis « Envoyer l'équipe vers Vision », et recopie le code ici.")}</p>
      <label>
        {t("Code de l'équipe")}
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={20} placeholder="ABCD-2345" required autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <small>{t("Prénom, nom, poste, numéro et pied fort de tes joueurs sont enregistrés dans Vision. Pour un enfant, il faut l'accord des parents. En retour, EvolyFoot Coach peut lire leurs notes, sans les vidéos.")}</small>
      </label>
      {error && <Erreur texte={error} />}
      <div role="status">
        {bilan && (
          <p>
            <strong>{t("Équipe importée.")}</strong> {pl(bilan.ajoutes, "{0} joueur ajouté", "{0} joueurs ajoutés")}
            {bilan.mis_a_jour > 0 && `, ${t("{0} mis à jour", bilan.mis_a_jour)}`}.
          </p>
        )}
      </div>
      <button disabled={busy || !code.trim()}>{t("Importer l'équipe")}</button>
    </form>
  );
}

export function PageEquipe({ id }: { id: string }) {
  const { tous, equipes, error, reload } = useGroupe();
  const equipe = equipes?.find((une) => une.id === id);
  const [avecJoueurs, setAvecJoueurs] = useState(false);
  const effectif = tous?.filter((joueur) => joueur.equipe_id === id).length ?? 0;
  const titre = id === "nouvelle" ? t("Nouvelle équipe") : (equipe?.nom ?? t("Équipe"));
  return (
    <Page titre={titre} retour="#/equipes">
      {error && <Erreur texte={error} reessayer={reload} />}
      {equipes && !equipe && id !== "nouvelle" && <p className="vide">{t("Cette équipe n'existe plus.")}</p>}
      {tous && equipes && (equipe || id === "nouvelle") && <Saisie equipe={equipe} equipes={equipes} joueurs={tous} />}
      {equipe && (
        <Supprimer
          libelle={t("Supprimer cette équipe")}
          confirmation={
            avecJoueurs
              ? t("Supprimer l'équipe {0}, ses joueurs, leurs tests et leurs vidéos ? C'est définitif.", equipe.nom)
              : t("Supprimer l'équipe {0} ? Ses joueurs et leurs tests sont gardés.", equipe.nom)
          }
          action={async () => {
            await api.supprimerEquipe(id, avecJoueurs);
            location.hash = "#/equipes";
          }}
        >
          {effectif > 0 && (
            <label className="choix">
              <input type="checkbox" checked={avecJoueurs} onChange={(e) => setAvecJoueurs(e.target.checked)} />
              {pl(effectif, "Supprimer aussi son joueur", "Supprimer aussi ses {0} joueurs")}
            </label>
          )}
        </Supprimer>
      )}
    </Page>
  );
}

function Saisie({ equipe, equipes, joueurs }: { equipe?: Equipe; equipes: Equipe[]; joueurs: JoueurListe[] }) {
  const [nom, setNom] = useState(equipe?.nom ?? "");
  const [categorie, setCategorie] = useState<Categorie>(equipe?.categorie ?? "u10");
  const [membres, setMembres] = useState(() => new Set(equipe ? joueurs.filter((joueur) => joueur.equipe_id === equipe.id).map(({ id }) => id) : []));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const { id } = await api.garderEquipe(equipe?.id ?? null, { nom, categorie, joueurs: [...membres] });
      choisirEquipe(id);
      location.hash = "#/joueurs";
    } catch (reason) {
      setError(texteErreur(reason));
      setBusy(false);
    }
  }
  return (
    <form className="carte" onSubmit={submit}>
      <label>
        {t("Nom de l'équipe")}
        <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={30} required autoComplete="off" />
      </label>
      <Categories valeur={categorie} change={setCategorie} />
      {joueurs.length > 0 && (
        <fieldset className="effectif">
          <legend>{t("Joueurs de l'équipe")}</legend>
          {joueurs.map(({ id, surnom, equipe_id }) => {
            const autre = equipe_id !== equipe?.id && equipes.find((une) => une.id === equipe_id);
            return (
              <label key={id} className="choix">
                <input type="checkbox" checked={membres.has(id)} onChange={(e) => {
                  const suite = new Set(membres);
                  if (e.target.checked) suite.add(id);
                  else suite.delete(id);
                  setMembres(suite);
                }} />
                <span>
                  {surnom}
                  {autre && <small>{t("Aujourd'hui dans {0}", autre.nom)}</small>}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {error && <Erreur texte={error} />}
      <button className="principal" disabled={busy || !nom.trim()}>
        {t("Enregistrer")}
      </button>
    </form>
  );
}
