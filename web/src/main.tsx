import "@fontsource-variable/manrope";
import "@fontsource/barlow-condensed/latin-700.css";
import "./style.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, DECONNECTE, type Session } from "./api";
import { Compte, Confirmer, Connexion, Educateurs, Inscription, Installation, MotDePasseOublie, NouveauMotDePasse } from "./Comptes";
import { Equipes, PageEquipe } from "./Equipes";
import { ChoixJoueur, DetailExercice, Exercices, Filmer } from "./Filmer";
import { Joueurs, PageJoueur } from "./Joueurs";
import { Menu } from "./Menu";
import { Endurance } from "./Endurance";
import { PASSAGES } from "./exercices";
import { NouveauTest } from "./NouveauTest";
import { PageTest } from "./PageTest";
import { SuiviProvider } from "./suivi";
import { Tableau } from "./Tableau";
import { Erreur, Page, useData } from "./ui";

function App() {
  const [hash, setHash] = useState(location.hash);
  const { data: session, error, reload } = useData(api.session, "session");
  useEffect(() => {
    const change = () => setHash(location.hash);
    const deconnecte = () => void reload();
    addEventListener("hashchange", change);
    addEventListener(DECONNECTE, deconnecte);
    return () => {
      removeEventListener("hashchange", change);
      removeEventListener(DECONNECTE, deconnecte);
    };
  }, [reload]);
  if (!session) return error ? <Page titre="EvolyFoot Vision"><Erreur texte={error} reessayer={reload} /></Page> : null;
  // Pages ouvertes depuis un e-mail, connecté ou non.
  const [, page = "", jeton] = hash.split("/");
  if (page === "nouveau-mot-de-passe" && jeton) return <NouveauMotDePasse key={jeton} jeton={jeton} fini={reload} />;
  if (page === "confirmer" && jeton) return <Confirmer key={jeton} jeton={jeton} fini={reload} />;
  if (page === "mot-de-passe-oublie") return <MotDePasseOublie />;
  if (session.etat === "installation") return <Installation reussie={reload} />;
  if (session.etat === "deconnecte")
    return page === "inscription" && session.inscription ? <Inscription reussie={reload} /> : <Connexion emails={session.emails} inscription={session.inscription} reussie={reload} />;

  const compte = session.etat === "connecte";
  return (
    <SuiviProvider testOuvert={page === "test" ? jeton : undefined}>
      <div className="appli">
        <Menu page={page} compte={compte} photo={session.etat === "connecte" ? session.photo : null} />
        <Contenu hash={hash} session={session} reload={reload} />
      </div>
    </SuiviProvider>
  );
}

function Contenu({ hash, session, reload }: { hash: string; session: Session; reload: () => Promise<void> }) {
  const [, page, id = "", suite = ""] = hash.split("/");
  if (page === "joueur" && id) {
    if (suite === "filmer") return <Filmer joueurId={id} />;
    if (suite === "endurance") return <Endurance seul={id} />;
    return suite in PASSAGES ? <NouveauTest key={suite} joueurId={id} exercice={suite} /> : <PageJoueur id={id} onglet={suite} />;
  }
  if (page === "exercices") {
    if (!(id in PASSAGES)) return <Exercices />;
    if (id === "endurance" && suite === "joueur") return <Endurance />;
    return suite === "joueur" ? <ChoixJoueur id={id} /> : <DetailExercice key={id} id={id} />;
  }
  if (page === "test" && id) return <PageTest key={id} id={id} />;
  if (session.etat === "connecte") {
    if (page === "compte") return <Compte aConfirmer={session.a_confirmer} email={session.email} admin={session.admin} photo={session.photo} sauvegarde={session.sauvegarde} recharger={reload} />;
    if (page === "educateurs" && session.admin) return <Educateurs />;
  }
  if (page === "joueurs") return <Joueurs key={id} ajouter={id === "nouveau"} />;
  if (page === "equipes") return id ? <PageEquipe key={id} id={id} /> : <Equipes />;
  return <Tableau aConfirmer={session.etat === "connecte" && session.a_confirmer ? session.email : undefined} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
