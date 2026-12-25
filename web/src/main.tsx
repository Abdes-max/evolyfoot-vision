import "@fontsource/barlow-condensed/latin-700.css";
import "./style.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, DECONNECTE } from "./api";
import { Compte, Connexion, Educateurs, Installation } from "./Comptes";
import { Accueil, PageJoueur } from "./Joueurs";
import { NouveauSprint } from "./NouveauSprint";
import { PageTest } from "./PageTest";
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
  if (session.etat === "installation") return <Installation reussie={reload} />;
  if (session.etat === "deconnecte") return <Connexion reussie={reload} />;

  const [, page, id, suite] = hash.split("/");
  if (page === "joueur" && id) return suite === "sprint" ? <NouveauSprint joueurId={id} /> : <PageJoueur id={id} />;
  if (page === "test" && id) return <PageTest key={id} id={id} />;
  if (session.etat === "connecte") {
    if (page === "compte") return <Compte email={session.email} admin={session.admin} quitte={reload} />;
    if (page === "educateurs" && session.admin) return <Educateurs />;
  }
  return <Accueil compte={session.etat === "connecte"} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
