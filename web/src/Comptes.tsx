import { type FormEvent, type ReactNode, useState } from "react";
import { type Acces, api, type Sauvegarde } from "./api";
import { Avatar } from "./Menu";
import { ChoixLangue, date, Erreur, Page, Supprimer, texteErreur, useData } from "./ui";
import { CONFIDENTIALITE, pl, t } from "./langue";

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
      {t("E-mail")}
      <input type="email" value={value} onChange={(e) => change(e.target.value)} maxLength={254} required autoComplete="username" />
    </label>
  );
}

function MotDePasse({ libelle = t("Mot de passe"), value, change, nouveau }: {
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
      {nouveau && <small>{t("{0} caractères au moins.", LONGUEUR)}</small>}
    </label>
  );
}

export function Installation({ reussie }: { reussie: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  return (
    <Page titre={t("Premier compte")} sous={t("Ce compte sera administrateur : il pourra créer ceux des autres éducateurs.")}>
      <Formulaire bouton={t("Créer mon compte")} envoyer={async () => {
        await api.installer(code, email, motDePasse);
        await reussie();
      }}>
        <label>
          {t("Code d'installation")}
          <input value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <small>{t("L'ancien mot de passe commun de l'application.")}</small>
        </label>
        <Email value={email} change={setEmail} />
        <MotDePasse value={motDePasse} change={setMotDePasse} nouveau />
      </Formulaire>
    </Page>
  );
}

/** Passage entre la connexion et la création de compte, sous le formulaire. */
const Bascule = ({ question, action, lien }: { question: string; action: string; lien: string }) => (
  <a className="bascule" href={lien}>
    {question} <strong>{action}</strong>
  </a>
);

export function Inscription({ reussie }: { reussie: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  return (
    <Page fond logo titre={t("Créer un compte")} sous={t("Compte éducateur EvolyFoot Vision.")}>
      <Formulaire bouton={t("Créer mon compte")} envoyer={async () => {
        await api.inscrire(code, email, motDePasse);
        location.hash = "#/";
        await reussie();
      }}>
        <Email value={email} change={setEmail} />
        <MotDePasse value={motDePasse} change={setMotDePasse} nouveau />
        <label>
          {t("Code d'invitation")}
          <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={200} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <small>{t("Donné par l'administrateur.")}</small>
        </label>
      </Formulaire>
      <Bascule question={t("Déjà un compte ?")} action={t("Se connecter")} lien="#/" />
      <ChoixLangue />
      <a className="lien" href={CONFIDENTIALITE}>{t("Politique de confidentialité")}</a>
    </Page>
  );
}

export function Connexion({ emails, inscription, reussie }: { emails: boolean; inscription: boolean; reussie: () => Promise<void> }) {
  const [rester, setRester] = useState(true);
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  return (
    <Page fond logo titre={t("Connexion")} sous={t("Compte éducateur EvolyFoot Vision.")}>
      <Formulaire bouton={t("Se connecter")} envoyer={async () => {
        await api.connexion(email, motDePasse, rester);
        await reussie();
      }}>
        <Email value={email} change={setEmail} />
        <MotDePasse value={motDePasse} change={setMotDePasse} />
        <label className="choix">
          <input type="checkbox" checked={rester} onChange={(e) => setRester(e.target.checked)} />
          {t("Rester connecté")}
        </label>
      </Formulaire>
      {emails && <a className="bouton discret" href="#/mot-de-passe-oublie">{t("Mot de passe oublié ?")}</a>}
      {inscription ? <Bascule question={t("Pas encore de compte ?")} action={t("Créer un compte")} lien="#/inscription" /> : (
        <p className="note">
          {emails ? t("Pas encore de compte : demande à l'administrateur.") : t("Pas de compte, ou mot de passe oublié : demande à l'administrateur.")}
        </p>
      )}
      <ChoixLangue />
      <a className="lien" href={CONFIDENTIALITE}>{t("Politique de confidentialité")}</a>
    </Page>
  );
}

export function MotDePasseOublie() {
  const [email, setEmail] = useState("");
  const [envoye, setEnvoye] = useState(false);
  return (
    <Page fond titre={t("Mot de passe oublié")} retour="#/">
      {envoye ? (
        <section className="carte" role="status">
          <h2>{t("Regarde tes e-mails")}</h2>
          <p>{t("Si un compte existe pour {0}, un lien vient de partir. Il est valable 1 heure.", email)}</p>
          <p className="note">{t("Rien reçu ? Vérifie les courriers indésirables. Trois demandes par heure au plus.")}</p>
        </section>
      ) : (
        <Formulaire bouton={t("Recevoir un lien")} envoyer={async () => {
          await api.motDePasseOublie(email);
          setEnvoye(true);
        }}>
          <Email value={email} change={setEmail} />
        </Formulaire>
      )}
    </Page>
  );
}

export function NouveauMotDePasse({ jeton, fini }: { jeton: string; fini: () => Promise<void> }) {
  const [motDePasse, setMotDePasse] = useState("");
  const [change, setChange] = useState(false);
  return (
    <Page titre={t("Nouveau mot de passe")} sous={change ? undefined : t("Tous tes appareils seront déconnectés.")}>
      {change ? (
        <section className="carte" role="status">
          <p>{t("Ton mot de passe est changé. Connecte-toi avec le nouveau, ici ou dans l'application.")}</p>
          <a className="bouton principal" href="#/">{t("Se connecter")}</a>
        </section>
      ) : (
        <>
          <Formulaire bouton={t("Enregistrer")} envoyer={async () => {
            await api.choisirMotDePasse(jeton, motDePasse);
            setChange(true);
            await fini();
          }}>
            <MotDePasse libelle={t("Nouveau mot de passe")} value={motDePasse} change={setMotDePasse} nouveau />
          </Formulaire>
          <a className="bouton discret" href="#/mot-de-passe-oublie">{t("Demander un autre lien")}</a>
        </>
      )}
    </Page>
  );
}

/** Un appui est demandé : certaines messageries ouvrent les liens toutes seules et l'useraient. */
export function Confirmer({ jeton, fini }: { jeton: string; fini: () => Promise<void> }) {
  const [confirme, setConfirme] = useState(false);
  return (
    <Page titre={t("Confirmer mon adresse")}>
      {confirme ? (
        <section className="carte" role="status">
          <p>{t("Ton adresse e-mail est confirmée. Merci !")}</p>
          <a className="bouton principal" href="#/">{t("Continuer")}</a>
        </section>
      ) : (
        <Formulaire bouton={t("Confirmer mon e-mail")} envoyer={async () => {
          await api.confirmer(jeton);
          setConfirme(true);
          await fini();
        }}>
          <p>{t("Un appui suffit pour confirmer que cette adresse est bien la tienne.")}</p>
        </Formulaire>
      )}
    </Page>
  );
}

export function AConfirmer({ email }: { email: string }) {
  const [etat, setEtat] = useState<"attente" | "envoi" | "envoye">("attente");
  const [error, setError] = useState<string>();
  return (
    <section className="alerte" role="status">
      <p>
        {etat === "envoye" ? t("Un lien vient de partir à {0}.", email) : t("Ton adresse e-mail reste à confirmer : {0}.", email)}
      </p>
      <p className="note">{t("Ouvre le lien envoyé par EvolyFoot Vision. Regarde aussi dans les courriers indésirables.")}</p>
      {error && <p>{error}</p>}
      {etat !== "envoye" && (
        <button disabled={etat === "envoi"} onClick={() => {
          setEtat("envoi");
          setError(undefined);
          api.renvoyerConfirmation().then(() => setEtat("envoye"), (reason) => {
            setError(texteErreur(reason));
            setEtat("attente");
          });
        }}>
          {t("Recevoir un nouveau lien")}
        </button>
      )}
    </section>
  );
}

function Photo({ photo, recharger }: { photo: string | null; recharger: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function changer(action: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      await recharger();
    } catch (reason) {
      setError(texteErreur(reason));
    }
    setBusy(false);
  }
  return (
    <section className="carte photo">
      <Avatar photo={photo} />
      <div>
        <h2>{t("Ma photo")}</h2>
        <div className="rangee">
          <label className="bouton" aria-disabled={busy}>
            {busy ? t("Envoi…") : photo ? t("Changer") : t("Ajouter une photo")}
            <input className="cache" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => {
              const choisie = event.target.files?.[0];
              event.target.value = "";
              if (choisie) void changer(() => api.envoyerPhoto(choisie));
            }} />
          </label>
          {photo && <button className="discret" disabled={busy} onClick={() => changer(api.supprimerPhoto)}>{t("Retirer")}</button>}
        </div>
        {error && <Erreur texte={error} />}
      </div>
    </section>
  );
}

/** Pour l'administrateur : date de la dernière copie de nuit, en alerte si elles ne se font plus. */
function DerniereCopie({ sauvegarde: { le, en_retard } }: { sauvegarde: Sauvegarde }) {
  if (en_retard)
    return (
      <section className="alerte" role="status">
        <p>{le ? t("Les sauvegardes ne se font plus depuis le {0}.", date(le)) : t("Aucune sauvegarde n'a encore été faite.")}</p>
        <small>{t("Préviens la personne qui gère le serveur.")}</small>
      </section>
    );
  return le && <small>{t("Dernière sauvegarde : {0}.", date(le))}</small>;
}

export function Compte({ aConfirmer, email, admin, photo, sauvegarde, recharger }: {
  aConfirmer: boolean;
  email: string;
  admin: boolean;
  photo: string | null;
  sauvegarde: Sauvegarde | null;
  recharger: () => Promise<void>;
}) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [change, setChange] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Page titre={t("Mon compte")} sous={email}>
      {aConfirmer && <AConfirmer email={email} />}
      <Photo photo={photo} recharger={recharger} />
      {admin && (
        <a className="bouton" href="#/educateurs">
          {t("Gérer les éducateurs")}
        </a>
      )}
      {sauvegarde && <DerniereCopie sauvegarde={sauvegarde} />}
      <Formulaire titre={t("Changer de mot de passe")} bouton={t("Enregistrer")} envoyer={async () => {
        setChange(false);
        await api.changerMotDePasse(actuel, nouveau);
        setActuel("");
        setNouveau("");
        setChange(true);
      }}>
        <MotDePasse libelle={t("Mot de passe actuel")} value={actuel} change={setActuel} />
        <MotDePasse libelle={t("Nouveau mot de passe")} value={nouveau} change={setNouveau} nouveau />
        {change && <p role="status">{t("Mot de passe changé. Tes autres appareils sont déconnectés.")}</p>}
      </Formulaire>
      {error && <Erreur texte={error} />}
      <button onClick={() => api.deconnexion().then(() => {
        location.hash = "#/";
        return recharger();
      }).catch((reason) => setError(texteErreur(reason)))}>
        {t("Se déconnecter")}
      </button>
      <ChoixLangue />
      <a className="lien" href={CONFIDENTIALITE}>{t("Politique de confidentialité")}</a>
    </Page>
  );
}

function CodeInvitation() {
  const { data, error, reload } = useData(api.invitation, "invitation");
  const [echec, setEchec] = useState<string>();
  const faire = (demande: () => Promise<unknown>) => () => {
    setEchec(undefined);
    demande().then(reload, (reason) => setEchec(texteErreur(reason)));
  };
  return (
    <section className="carte">
      <h2>{t("Code d'invitation")}</h2>
      {(error ?? echec) && <Erreur texte={(error ?? echec)!} />}
      {data && !data.possible && <p>{t("Il faut d'abord activer l'envoi d'e-mails, pour confirmer les adresses.")}</p>}
      {data?.possible && (
        <>
          {data.code ? (
            <>
              <p>{t("Donne ce code à tes éducateurs : ils créent leur compte eux-mêmes, sur le site ou dans l'application.")}</p>
              <p className="provisoire">{data.code}</p>
            </>
          ) : <p>{t("Les inscriptions sont fermées. Avec un code, tes éducateurs peuvent créer leur compte eux-mêmes.")}</p>}
          <button onClick={faire(api.nouvelleInvitation)}>{data.code ? t("Changer le code") : t("Créer un code")}</button>
          {data.code && <button className="discret" onClick={faire(api.fermerInscriptions)}>{t("Fermer les inscriptions")}</button>}
          {data.code && <p className="note">{t("Changer le code ou fermer les inscriptions ne touche pas aux comptes déjà créés.")}</p>}
        </>
      )}
    </section>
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
    <Page titre={t("Éducateurs")} sous={t("Chacun ne voit que ses propres joueurs.")} retour="#/compte">
      {(error ?? echec) && <Erreur texte={(error ?? echec)!} />}
      {acces && (
        <section className="alerte" role="status">
          <p>
            {t("Mot de passe provisoire de {0} :", acces.email)}
          </p>
          <p className="provisoire">{acces.mot_de_passe}</p>
          <p>{t("Note-le maintenant, il ne sera plus affiché. L'éducateur pourra le changer dans « Mon compte ».")}</p>
        </section>
      )}
      <ul className="liste">
        {educateurs?.map((educateur) => (
          <li key={educateur.id} className="educateur">
            <strong>{educateur.email}</strong>
            <small>
              {educateur.admin && t("Administrateur, ")}
              {pl(educateur.joueurs, "{0} joueur", "{0} joueurs")}
              {!educateur.confirme && t(", adresse non confirmée")}
            </small>
            {!educateur.admin && (
              <div className="actions">
                <button onClick={() => {
                  setEchec(undefined);
                  donner(api.nouveauMotDePasse(educateur.id)).catch((reason) => setEchec(texteErreur(reason)));
                }}>
                  {t("Nouveau mot de passe")}
                </button>
                <Supprimer
                  libelle={t("Supprimer")}
                  confirmation={t("Supprimer ce compte et ses {0} joueur(s), avec leurs tests ? C'est définitif.", educateur.joueurs)}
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
      <CodeInvitation />
      <Formulaire titre={t("Ajouter un éducateur")} bouton={t("Créer le compte")} envoyer={async () => {
        await donner(api.ajouterEducateur(email));
        setEmail("");
      }}>
        <label>
          {t("E-mail")}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoComplete="off" />
        </label>
      </Formulaire>
    </Page>
  );
}
