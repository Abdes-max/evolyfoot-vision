import "@fontsource/barlow-condensed/latin-700.css";
import "./style.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Accueil, PageJoueur } from "./Joueurs";
import { DECONNECTE } from "./api";
import { Connexion } from "./Connexion";
import { NouveauSprint } from "./NouveauSprint";
import { PageTest } from "./PageTest";

function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const [connecte, setConnecte] = useState(true);
  useEffect(() => {
    const deconnecte = () => setConnecte(false);
    addEventListener(DECONNECTE, deconnecte);
    return () => removeEventListener(DECONNECTE, deconnecte);
  }, []);
  if (!connecte) return <Connexion reussie={() => setConnecte(true)} />;
  const [, page, id, suite] = hash.split("/");
  if (page === "joueur" && id) return suite === "sprint" ? <NouveauSprint joueurId={id} /> : <PageJoueur id={id} />;
  if (page === "test" && id) return <PageTest key={id} id={id} />;
  return <Accueil />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
