import { type FormEvent, type ReactNode, useState } from "react";
import { type Acces, api } from "./api";
import { Erreur, Page, Supprimer, texteErreur, useData } from "./ui";

const LONGUEUR = 12;

/** Formulaire avec attente et message d'erreur. */
function Formulaire({ titre, bouton, envoyer, children }: {
  titre?: string;
  bouton: string;
  envoyer: () => Promise<unknown>;
  children: ReactNode;
}) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await envoyer();
    } catch (reason) {
      setError(texteErreur(reason));
    }
    setBusy(false);
  }
  return (
    <form className="carte" onSubmit={submit}>
      {titre && <h2>{titre}</h2>}
      {children}
      {error && <Erreur texte={error} />}
      <button className="principal" disabled={busy}>
        {bouton}
      </button>
    </form>
  );
}

function Email({ value, change }: { value: string; change: (value: string) => void }) {
  return (
    <label>
      E-mail
      <input type="email" value={value} onChange={(e) => change(e.target.value)} maxLength={254} required autoComplete="username" />
    </label>
  );
}

function MotDePasse({ libelle = "Mot de passe", value, change, nouveau }: {
  libelle?: string;
  value: string;
  change: (value: string) => void;
  nouveau?: boolean;
}) {
  return (
    <label>
      {libelle}
      <input
        type="password"
        value={value}
        onChange={(e) => change(e.target.value)}
        minLength={nouveau ? LONGUEUR : undefined}
        maxLength={200}
        required
        autoComplete={nouveau ? "new-password" : "current-password"}
      />
      {nouveau && <small>{LONGUEUR} caractères au moins.</small>}
    </label>
  );
}

export function Installation({ reussie }: { reussie: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  return (
    <Page titre="Premier compte" sous="Ce compte sera administrateur : il pourra créer ceux des autres éducateurs.">
      <Formulaire bouton="Créer mon compte" envoyer={async () => {
        await api.installer(code, email, motDePasse);
        await reussie();
      }}>
        <label>
          Code d'installation
          <input value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <small>L'ancien mot de passe commun de l'application.</small>
        </label>
        <Email value={email} change={setEmail} />
        <MotDePasse value={motDePasse} change={setMotDePasse} nouveau />
      </Formulaire>
    </Page>
  );
}

export function Connexion({ reussie }: { reussie: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  return (
    <Page titre="Connexion" sous="Compte éducateur EvolyFoot Vision.">
      <Formulaire bouton="Se connecter" envoyer={async () => {
        await api.connexion(email, motDePasse);
        await reussie();
      }}>
        <Email value={email} change={setEmail} />
        <MotDePasse value={motDePasse} change={setMotDePasse} />
      </Formulaire>
      <p className="note">Pas de compte, ou mot de passe oublié : demande à l'administrateur.</p>
      <p className="note"><a href="/confidentialite/">Politique de confidentialité</a></p>
    </Page>
  );
}

export function Compte({ email, admin, quitte }: { email: string; admin: boolean; quitte: () => Promise<void> }) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [change, setChange] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Page titre="Mon compte" sous={email} retour="#/">
      {admin && (
        <a className="bouton" href="#/educateurs">
          Gérer les éducateurs
        </a>
      )}
      <Formulaire titre="Changer de mot de passe" bouton="Enregistrer" envoyer={async () => {
        setChange(false);
        await api.changerMotDePasse(actuel, nouveau);
        setActuel("");
        setNouveau("");
        setChange(true);
      }}>
        <MotDePasse libelle="Mot de passe actuel" value={actuel} change={setActuel} />
        <MotDePasse libelle="Nouveau mot de passe" value={nouveau} change={setNouveau} nouveau />
        {change && <p role="status">Mot de passe changé. Tes autres appareils sont déconnectés.</p>}
      </Formulaire>
      {error && <Erreur texte={error} />}
      <button onClick={() => api.deconnexion().then(() => {
        location.hash = "#/";
        return quitte();
      }).catch((reason) => setError(texteErreur(reason)))}>
        Se déconnecter
      </button>
      <p className="note"><a href="/confidentialite/">Politique de confidentialité</a></p>
    </Page>
  );
}

export function Educateurs() {
  const { data: educateurs, error, reload } = useData(api.educateurs, "educateurs");
  const [email, setEmail] = useState("");
  const [acces, setAcces] = useState<Acces>();
  const [echec, setEchec] = useState<string>();
  async function donner(demande: Promise<Acces>) {
    setAcces(await demande);
    await reload();
    window.scrollTo(0, 0);
  }
  return (
    <Page titre="Éducateurs" sous="Chacun ne voit que ses propres joueurs." retour="#/compte">
      {(error ?? echec) && <Erreur texte={(error ?? echec)!} />}
      {acces && (
        <section className="alerte" role="status">
          <p>
            Mot de passe provisoire de <strong>{acces.email}</strong> :
          </p>
          <p className="provisoire">{acces.mot_de_passe}</p>
          <p>Note-le maintenant, il ne sera plus affiché. L'éducateur pourra le changer dans « Mon compte ».</p>
        </section>
      )}
      <ul className="liste">
        {educateurs?.map((educateur) => (
          <li key={educateur.id} className="educateur">
            <strong>{educateur.email}</strong>
            <small>
              {educateur.admin && "Administrateur, "}
              {educateur.joueurs} joueur{educateur.joueurs > 1 && "s"}
            </small>
            {!educateur.admin && (
              <div className="actions">
                <button onClick={() => {
                  setEchec(undefined);
                  donner(api.nouveauMotDePasse(educateur.id)).catch((reason) => setEchec(texteErreur(reason)));
                }}>
                  Nouveau mot de passe
                </button>
                <Supprimer
                  libelle="Supprimer"
                  confirmation={`Supprimer ce compte et ses ${educateur.joueurs} joueur(s), avec leurs tests ? C'est définitif.`}
                  action={async () => {
                    await api.supprimerEducateur(educateur.id);
                    await reload();
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      <Formulaire titre="Ajouter un éducateur" bouton="Créer le compte" envoyer={async () => {
        await donner(api.ajouterEducateur(email));
        setEmail("");
      }}>
        <label>
          E-mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoComplete="off" />
        </label>
      </Formulaire>
    </Page>
  );
}
