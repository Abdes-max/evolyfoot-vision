import { t } from "./langue";
const ICONES = {
  accueil: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-6h4v6",
  filmer: "M3 7h12v10H3ZM15 10.5 21 7v10l-6-3.5",
  joueurs: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.4a3.5 3.5 0 0 1 0 6.2M18 14.4c2.1 .8 3.5 2.9 3.5 5.6",
  exercices: "M9 4h6v3H9ZM15 5.5h3.5v15h-13v-15H9M9 11.5h6M9 15.5h6",
  compte: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5",
};

/** À gauche sur ordinateur, en bas de l'écran sur téléphone. */
export function Menu({ page, compte, photo }: { page: string; compte: boolean; photo: string | null }) {
  const joueurs = ["joueurs", "joueur", "test"].includes(page);
  const reglages = ["compte", "educateurs"].includes(page);
  const entrees = [
    { nom: t("Accueil"), lien: "#/", icone: ICONES.accueil, actif: !joueurs && !reglages && !["filmer", "exercices"].includes(page) },
    { nom: t("Filmer"), lien: "#/filmer", icone: ICONES.filmer, actif: page === "filmer" },
    { nom: t("Exercices"), lien: "#/exercices", icone: ICONES.exercices, actif: page === "exercices" },
    { nom: t("Joueurs"), lien: "#/joueurs", icone: ICONES.joueurs, actif: joueurs },
  ];
  return (
    <nav className="menu" aria-label={t("Menu principal")}>
      <img className="logo" src="/logo.png" alt="" width="44" height="44" />
      {entrees.map(({ nom, lien, icone, actif }) => (
        <a key={nom} href={lien} aria-current={actif ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path d={icone} />
          </svg>
          {nom}
        </a>
      ))}
      {compte && (
        <a className="moi" href="#/compte" aria-current={reglages ? "page" : undefined}>
          <Avatar photo={photo} />
          {t("Compte")}
        </a>
      )}
    </nav>
  );
}

export function Avatar({ photo }: { photo: string | null }) {
  if (photo) return <img className="avatar" src={`/api/compte/photo?${photo}`} alt="" />;
  return (
    <span className="avatar" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={ICONES.compte} />
      </svg>
    </span>
  );
}
