import { useState } from "react";
import type { Axe, Profil, TestResume } from "./api";
import { pl, REGION, t } from "./langue";
import { contour, COURBE, hauteur, point, signe, surface, TOILE, tracer } from "./profil";
import { nombre } from "./ui";

const jour = (iso: string) => new Date(iso).toLocaleDateString(REGION, { day: "numeric", month: "short" });
const Ecart = ({ valeur }: { valeur: number }) => <small className={valeur > 0 ? "progres" : valeur < 0 ? "recul" : undefined}>{signe(valeur)}</small>;

/** Notes sur 100 du joueur : toile et axe à travailler. La toile reste visible, vide, avant une première mesure. */
export function FicheProfil({ profil, tests, joueurId }: { profil: Profil; tests: TestResume[]; joueurId: string }) {
  const { axes, note, priorite } = profil;
  const mesures = axes.filter((axe) => axe.note !== null);
  const finis = tests.filter((test) => test.etape === "termine");
  const vide = finis.length > 0 && !finis.some((test) => test.fiable) ? t("Aucune note pour l'instant : les tests de ce joueur sont « à vérifier » ou « à refaire ». Ouvre un test « à vérifier », contrôle sa vidéo, puis valide-le pour qu'il compte.") : t("Les notes apparaîtront ici après un premier test réussi.");
  return (
    <>
      <section className="carte profil">
        <h2>{t("Profil du joueur")}</h2>
        {!mesures.length && !profil.parcours && <p>{vide}</p>}
        {note === null ? (
          <p>{pl(profil.axes_requis - mesures.length, "Note globale : encore {0} axe à mesurer.", "Note globale : encore {0} axes à mesurer.")}</p>
        ) : (
          <p className="globale">
            <strong>{note}</strong> <span>/ 100</span> {profil.note_precedente !== null && <Ecart valeur={note - profil.note_precedente} />}
          </p>
        )}
        <Toile axes={axes} />
        <ul className="axes">
          {axes.map((axe) => (
            <li key={axe.id}>
              <span>{axe.libelle}</span>
              {axe.note === null ? (
                <a href={`#/joueur/${joueurId}/${axe.exercice}`} aria-label={t("Tester : {0}", axe.libelle)}>
                  {t("À tester")}
                </a>
              ) : (
                <>
                  <span className="piste">
                    <span className="barre" style={{ width: `${axe.note}%` }} />
                  </span>
                  <strong>{axe.note}</strong>
                  {axe.precedente === null ? <small /> : <Ecart valeur={axe.note - axe.precedente} />}
                </>
              )}
            </li>
          ))}
        </ul>
        {profil.parcours && <p>{t("Parcours complet : {0} / 100, en {1} s.", profil.parcours.note, nombre(profil.parcours.temps_s))} {profil.parcours.precedente !== null && <Ecart valeur={profil.parcours.note - profil.parcours.precedente} />}</p>}
        {profil.pieds && <p>{t("Tir : {0} du pied fort, {1} du pied faible.", profil.pieds.fort, profil.pieds.faible)}</p>}
        <p className="note">{t("Barème provisoire, par catégorie d'âge. Vitesse et accélération : d'après les tests du programme allemand des jeunes talents. Les autres axes sont estimés, en attendant assez de vrais tests.")}</p>
      </section>
      {priorite && (
        <section className="carte conseil">
          <h2>{t("À travailler en priorité")}</h2>
          <p className="priorite">{axes.find((axe) => axe.id === priorite.axe)?.libelle}</p>
          <p>{priorite.conseil}</p>
          {priorite.exercices.length > 0 && <p className="note">{t("Exercices : {0}.", priorite.exercices.join(" ; "))}</p>}
        </section>
      )}
    </>
  );
}

/** Courbe des notes et saisons. */
export function EvolutionProfil({ profil }: { profil: Profil }) {
  const saisons = profil.saisons.filter((saison) => saison.note !== null);
  return (
    <>
      <Evolution profil={profil} />
      {saisons.length > 0 && (
        <section className="carte">
          <h2>{t("Saisons")}</h2>
          <ul className="saisons">
            {saisons.map((saison) => (
              <li key={saison.saison}>
                <span>
                  <strong>{saison.saison}</strong>
                  <small>{pl(saison.tests, "{0} test", "{0} tests")}</small>
                </span>
                <span className="temps">
                  {saison.note}
                  <small> / 100 </small>
                  {saison.ecart !== null && <Ecart valeur={saison.ecart} />}
                </span>
              </li>
            ))}
          </ul>
          <p className="note">{t("Moyenne de tous les tests de la saison, d'août à juillet.")}</p>
        </section>
      )}
    </>
  );
}

function Toile({ axes }: { axes: Axe[] }) {
  const avant = axes.some((axe) => axe.precedente !== null);
  const resume = axes.map((axe) => `${axe.libelle} ${axe.note ?? t("À tester")}`).join(", ");
  return (
    <>
      <svg className="toile" viewBox={`0 0 ${TOILE.largeur} ${TOILE.hauteur}`} role="img" aria-label={t("Notes sur 100 : {0}", resume)}>
        {[0.25, 0.5, 0.75, 1].map((part) => (
          <polygon key={part} points={contour(axes, part)} className="fil-toile" />
        ))}
        {axes.map((axe, rang) => {
          const [x, y] = point(rang, axes.length, 1);
          const [lx, ly] = point(rang, axes.length, 1.17);
          return (
            <g key={axe.id}>
              <line x1={TOILE.x} y1={TOILE.y} x2={x} y2={y} className="fil-toile" />
              <text x={lx} y={ly + (ly < TOILE.y - 60 ? -8 : 4)} textAnchor={Math.abs(lx - TOILE.x) < 9 ? "middle" : lx > TOILE.x ? "start" : "end"} className={axe.note === null ? "vide-toile" : undefined}>
                {axe.libelle}
              </text>
            </g>
          );
        })}
        {avant && <polygon points={surface(axes, (axe) => axe.precedente)} className="avant" />}
        {axes.some((axe) => axe.note !== null) && <polygon points={surface(axes, (axe) => axe.note)} className="actuel" />}
        {axes.map((axe, rang) => {
          if (axe.note === null) return null;
          const [x, y] = point(rang, axes.length, axe.note / 100);
          return <circle key={axe.id} cx={x} cy={y} r="4" className="sommet" />;
        })}
      </svg>
      {avant && (
        <p className="legende-toile">
          <span className="trait-actuel" /> {t("Aujourd'hui")} <span className="trait-avant" /> {t("Il y a 4 semaines ou plus")}
        </p>
      )}
    </>
  );
}

function Evolution({ profil }: { profil: Profil }) {
  const choix = [{ id: "", libelle: t("Global") }, ...profil.axes].filter(({ id }) => tracer(profil.courbe, id).length > 1);
  const [voulu, setVoulu] = useState("");
  if (!choix.length) return null;
  const actif = choix.find(({ id }) => id === voulu) ?? choix[0];
  const points = tracer(profil.courbe, actif.id);
  const premier = points[0];
  const dernier = points.at(-1)!;
  return (
    <section className="carte">
      <h2>{t("Évolution des notes")}</h2>
      <div className="choix-axe">
        {choix.map(({ id, libelle }) => (
          <button key={id} aria-pressed={id === actif.id} onClick={() => setVoulu(id)}>
            {libelle}
          </button>
        ))}
      </div>
      <svg className="courbe" viewBox={`0 0 ${COURBE.largeur} ${COURBE.hauteur}`} role="img" aria-label={`${actif.libelle} : ${points.map(({ date, note }) => `${jour(date)} ${note}`).join(", ")}`}>
        {[0, 50, 100].map((note) => (
          <g key={note}>
            <line x1={COURBE.gauche} x2={COURBE.droite} y1={hauteur(note)} y2={hauteur(note)} className="fil-toile" />
            <text x={COURBE.gauche - 6} y={hauteur(note) + 4} textAnchor="end">
              {note}
            </text>
          </g>
        ))}
        <polyline points={points.map(({ x, y }) => `${x},${y}`).join(" ")} className="ligne-courbe" />
        {points.map(({ x, y, note, date }) => (
          <circle key={date} cx={x} cy={y} r="4.5" className="sommet">
            <title>{`${jour(date)} : ${note}`}</title>
          </circle>
        ))}
        {[premier, dernier].map(({ x, y, note, date }) => (
          <text key={date} x={x} y={y < 34 ? y + 20 : y - 10} textAnchor="middle" className="valeur">
            {note}
          </text>
        ))}
        <text x={premier.x - 12} y={COURBE.hauteur - 4}>
          {jour(premier.date)}
        </text>
        <text x={dernier.x + 12} y={COURBE.hauteur - 4} textAnchor="end">
          {jour(dernier.date)}
        </text>
      </svg>
    </section>
  );
}
