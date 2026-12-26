import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import type { Point } from "./api";
import { t } from "./langue";

/** Dernier placement de la session : le téléphone n'a en principe pas bougé d'une vidéo à l'autre. */
let derniers: { cle: string; plots: Point[]; w: number; h: number } | undefined;
/** Bas gauche, haut gauche, haut droit, bas droit, puis la marque de tir devant le but. Parcours : puis la porte et les bouts du slalom, plus près. */
export const butEnOrdre = ([bg, hg, hd, bd, marque, ...parcours]: Point[]) =>
  bg[0] < bd[0] && hg[0] < hd[0] && hg[1] < bg[1] && hd[1] < bd[1] && marque[1] > Math.max(bg[1], bd[1]) && (!parcours.length || parcoursEnOrdre(parcours));
const parcoursEnOrdre = ([gauche, droite, premier, dernier]: Point[]) =>
  gauche[0] < droite[0] && premier[0] < dernier[0] && Math.min(premier[1], dernier[1]) > Math.max(gauche[1], droite[1]);
const ZOOM = 1.5; // points d'écran par pixel de la vidéo, dans la loupe

/** Pointage des plots : un appui sur l'image place le plot, la loupe l'ajuste au pixel près. */
export function Plots({ image, metres, reperes, valider, occupe }: { image: string; metres: number[]; reperes?: string[]; valider: (plots: Point[]) => void; occupe: boolean }) {
  const noms = reperes ?? metres.map((distance) => `${distance} m`);
  const cle = String(noms);
  const [taille, setTaille] = useState<{ w: number; h: number }>();
  const [plots, setPlots] = useState<(Point | null)[]>(() => noms.map(() => null));
  const [actif, setActif] = useState(0);
  const [cassee, setCassee] = useState(false);
  const glisse = useRef<{ x: number; y: number; depart: Point }>(undefined);
  const places = plots.filter((plot): plot is Point => plot !== null);

  function placer(index: number, x: number, y: number) {
    if (!taille) return;
    const point: Point = [Math.min(Math.max(x, 0), taille.w - 1), Math.min(Math.max(y, 0), taille.h - 1)];
    setPlots((before) => before.map((plot, i) => (i === index ? point : plot)));
  }

  function surImage(event: PointerEvent<HTMLDivElement>) {
    if (!taille) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * taille.w;
    const y = ((event.clientY - box.top) / box.height) * taille.h;
    // Un appui place le prochain plot manquant ; une fois tous posés, il déplace le plot choisi.
    const manquant = plots[actif] ? plots.indexOf(null) : actif;
    const index = manquant === -1 ? actif : manquant;
    setActif(index);
    placer(index, x, y);
  }

  function clavier(event: KeyboardEvent, index: number) {
    const pas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!pas || !taille) return;
    event.preventDefault();
    const [x, y] = plots[index] ?? [taille.w / 2, taille.h / 2];
    const saut = event.shiftKey ? 20 : 1;
    setActif(index);
    placer(index, x + pas[0] * saut, y + pas[1] * saut);
  }

  const point = plots[actif];
  const suivant = plots.indexOf(null);
  const sens = places.length === noms.length ? Math.sign(places.at(-1)![0] - places[0][0]) : 0;
  const ordre = places.length < noms.length || (reperes ? butEnOrdre(places) : places.every((plot, i) => i === 0 || (plot[0] - places[i - 1][0]) * sens > 0));

  if (cassee) return <p role="alert">{t("L'image de la vidéo ne s'affiche pas. Recharge la page.")}</p>;
  return (
    <section className="carte">
      <h2>{reperes ? (reperes.length > 5 ? t("Place les {0} repères", reperes.length) : t("Place le but et la marque de tir")) : t("Place les {0} plots", metres.length)}</h2>
      <p role="status">
        {suivant === -1 ? (reperes ? t("Vérifie chaque repère dans la loupe, puis lance l'analyse.") : t("Vérifie chaque plot dans la loupe, puis lance l'analyse.")) : reperes ? (suivant < 4 ? t("Touche le coin du but : {0}.", noms[suivant]) : suivant === 4 ? t("Touche la marque de tir, au sol.") : t("Touche la base du repère : {0}.", noms[suivant])) : suivant === 0 ? t("Touche la base du plot 0 m, celui du départ.") : t("Touche la base du plot {0} m, celui d'après.", metres[suivant])}
      </p>
      <div className="cadre" onPointerDown={surImage}>
        <img
          src={image}
          alt={t("Première image de la vidéo")}
          draggable={false}
          onError={() => setCassee(true)}
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            setTaille({ w, h });
            if (derniers?.w === w && derniers.h === h && derniers.cle === cle) setPlots(derniers.plots);
          }}
        />
        {taille &&
          plots.map(
            (plot, i) =>
              plot && (
                <span
                  key={noms[i]}
                  className={i === actif ? "repere actif" : "repere"}
                  style={{ left: `${(plot[0] / taille.w) * 100}%`, top: `${(plot[1] / taille.h) * 100}%` }}
                >
                  {reperes ? i + 1 : metres[i]}
                </span>
              ),
          )}
      </div>
      <div className="onglets" role="group" aria-label={reperes ? t("Repère à ajuster") : t("Plot à ajuster")}>
        {noms.map((nom, i) => (
          <button key={nom} aria-label={nom} aria-pressed={i === actif} onClick={() => setActif(i)} onKeyDown={(event) => clavier(event, i)}>
            {reperes ? i + 1 : nom}{plots[i] ? " ✓" : ""}
          </button>
        ))}
      </div>
      {point && taille && (
        <>
          <div
            className="loupe"
            style={{
              backgroundImage: `url(${image})`,
              backgroundSize: `${taille.w * ZOOM}px ${taille.h * ZOOM}px`,
              backgroundPosition: `calc(50% + ${(taille.w / 2 - point[0]) * ZOOM}px) calc(50% + ${(taille.h / 2 - point[1]) * ZOOM}px)`,
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              glisse.current = { x: event.clientX, y: event.clientY, depart: point };
            }}
            onPointerMove={(event) => {
              const debut = glisse.current;
              if (debut) placer(actif, debut.depart[0] - (event.clientX - debut.x) / ZOOM, debut.depart[1] - (event.clientY - debut.y) / ZOOM);
            }}
            onPointerUp={() => (glisse.current = undefined)}
            onPointerCancel={() => (glisse.current = undefined)}
          >
            <span className="viseur" />
          </div>
          <p className="note">{reperes ? t("Loupe : fais glisser l'image pour mettre le repère sous la croix.") : t("Loupe du plot {0} m : fais glisser l'image pour mettre la base du plot sous la croix.", metres[actif])}</p>
        </>
      )}
      {!ordre && (
        <p className="erreur" role="alert">
          {reperes ? (reperes.length > 5 ? t("Ces repères ne suivent pas le plan du parcours. Corrige celui qui est mal placé.") : t("Ces repères ne forment pas un but avec la marque devant. Corrige celui qui est mal placé.")) : t("Les plots ne se suivent pas dans l'ordre : {0} m. Corrige celui qui est mal placé.", metres.join(", "))}
        </p>
      )}
      <button className="principal" disabled={places.length < noms.length || !ordre || occupe} onClick={() => {
        if (taille) derniers = { cle, plots: places, ...taille };
        valider(places);
      }}>
        {t("Lancer l'analyse")}
      </button>
    </section>
  );
}
