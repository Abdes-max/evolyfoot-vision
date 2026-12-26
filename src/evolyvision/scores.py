"""Notes sur 100 par axe, à partir des mesures : profil actuel, profil précédent, courbe et saisons.

Le barème est provisoire. Vitesse et accélération des U12-U13 : 50 et 90 correspondent aux 10 % les plus lents et aux 10 %
les plus rapides des jeunes talents allemands U12 (DFB, printemps 2015 : 2,24 s et 1,98 s à 10 m, 3,86 s et 3,44 s à 20 m).
Les autres âges et les exercices avec ballon sont des estimations, à remplacer dès que de vrais tests existent.
"""

from datetime import datetime, timedelta
from statistics import mean

from .advice import QUALITIES, load_exercises

# Axe : (libellé, qualité à travailler, mesures qui le notent). Un axe de plus s'ajoute ici : les applications suivent.
AXES = {
    "vitesse": ("Vitesse", "vitesse", (("sprint", "vitesse_max_m_s"),)),
    "acceleration": ("Accélération", "depart", (("sprint", "temps_10m_s"),)),
    "agilite": ("Agilité", "freinage", (("aller-retour", "demi_tour_s"),)),
    "conduite": ("Conduite", "ballon", (("slalom", "slalom_s"), ("aller-retour", "temps_total_s"))),
    "technique": ("Technique", "jonglage", (("jonglage", "touches"),)),
    "passe": ("Passe", "passe", (("passes", "passes"),)),
}
# Valeurs qui donnent 50 et 90, par catégorie. Entre les deux et au-delà, la note suit une droite, de 0 à 100.
SCALE = {
    "vitesse_max_m_s": {"u8": (5.6, 6.2), "u10": (5.95, 6.6), "u12": (6.2, 6.85), "u14": (6.7, 7.4)},
    "temps_10m_s": {"u8": (2.46, 2.18), "u10": (2.33, 2.06), "u12": (2.24, 1.98), "u14": (2.08, 1.84)},
    "demi_tour_s": {"u8": (5.0, 4.0), "u10": (4.6, 3.6), "u12": (4.2, 3.3), "u14": (3.9, 3.0)},
    "temps_total_s": {"u8": (12.0, 9.6), "u10": (10.9, 8.7), "u12": (10.0, 8.0), "u14": (9.2, 7.4)},
    "slalom_s": {"u8": (15.5, 11.8), "u10": (13.8, 10.5), "u12": (12.5, 9.5), "u14": (11.5, 8.7)},
    "touches": {"u8": (5, 20), "u10": (10, 35), "u12": (20, 50), "u14": (30, 60)},
    "passes": {"u8": (8, 16), "u10": (11, 20), "u12": (14, 24), "u14": (16, 27)},
}
RECENT = timedelta(days=28)  # le meilleur passage d'une même période compte ; au-delà, c'est une nouvelle période
OVERALL_AXES = 4  # axes mesurés avant de donner une note globale


def score(measure: str, value: float, category: str) -> float:
    fifty, ninety = SCALE[measure][category]
    return min(100.0, max(0.0, 50 + 40 * (value - fifty) / (ninety - fifty)))


def _overall(notes: dict[str, int | None]) -> int | None:
    known = [note for note in notes.values() if note is not None]
    return round(mean(known)) if len(known) >= OVERALL_AXES else None


def _at(rows: list[tuple[datetime, str, str, float]], moment: datetime) -> dict[str, int | None]:
    """Note de chaque axe à cet instant : pour chaque exercice, le meilleur passage de sa dernière période de tests."""
    notes = {}
    for axis in AXES:
        known = [row for row in rows if row[1] == axis and row[0] <= moment]
        recent = [row for row in known if row[0] > known[-1][0] - RECENT]
        best = {source: max(note for _, _, other, note in recent if other == source) for _, _, source, _ in recent}
        notes[axis] = round(mean(best.values())) if best else None
    return notes


def _seasons(rows: list[tuple[datetime, str, str, float]]) -> list[dict]:
    """Moyenne des notes de chaque saison, d'août à juillet, de la plus récente à la plus ancienne."""
    seasons: dict[int, list] = {}
    for row in rows:
        seasons.setdefault(row[0].year - (row[0].month < 8), []).append(row)
    output, before = [], None
    for year, own in sorted(seasons.items()):
        values = {axis: [row[3] for row in own if row[1] == axis] for axis in AXES}
        notes = {axis: round(mean(known)) if known else None for axis, known in values.items()}
        overall = _overall(notes)
        gap = None if overall is None or before is None else overall - before
        output.append({"saison": f"{year}-{year + 1}", "tests": len({row[0] for row in own}), "note": overall, "notes": notes,
                       "ecart": gap})
        before = overall if overall is not None else before
    return output[::-1]


def profile(tests: list[tuple[str, str, object]], category: str) -> dict:
    """`tests` : (date, exercice, résultat) des tests fiables seulement, du plus ancien au plus récent."""
    rows = [(datetime.fromisoformat(date), axis, exercise, score(key, getattr(result, key), category))
            for date, exercise, result in tests for axis, (_, _, sources) in AXES.items() for source, key in sources
            if source == exercise and getattr(result, key) is not None]
    now = _at(rows, rows[-1][0]) if rows else dict.fromkeys(AXES)
    before = _at(rows, rows[-1][0] - RECENT) if rows else dict.fromkeys(AXES)
    known = {axis: note for axis, note in now.items() if note is not None}
    days = {moment.date(): moment for moment, *_ in rows}  # un point par jour de test
    history = [{"date": moment.isoformat(), "note": _overall(notes := _at(rows, moment)), "notes": notes}
               for moment in days.values()]
    priority = None
    if len(known) > 1:
        weakest = min(known, key=known.get)
        quality = AXES[weakest][1]
        chosen = [exercise["titre"] for exercise in load_exercises(category) if quality in exercise.get("travaille", [])]
        priority = {"axe": weakest, "conseil": QUALITIES[quality][1], "exercices": chosen[:2]}
    return {
        "note": _overall(now), "note_precedente": _overall(before), "axes_requis": OVERALL_AXES,
        "axes": [{"id": axis, "libelle": label, "exercice": sources[0][0], "note": now[axis], "precedente": before[axis]}
                 for axis, (label, _, sources) in AXES.items()],
        "courbe": history, "saisons": _seasons(rows), "priorite": priority,
    }
