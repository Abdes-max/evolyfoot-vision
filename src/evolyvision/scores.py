"""Notes sur 100 par axe, à partir des mesures : profil actuel, profil précédent, courbe et saisons.

Le barème est provisoire. Vitesse et accélération des U12-U13 : 50 et 90 correspondent aux 10 % les plus lents et aux 10 %
les plus rapides des jeunes talents allemands U12 (DFB, printemps 2015 : 2,24 s et 1,98 s à 10 m, 3,86 s et 3,44 s à 20 m).
Les autres âges et les exercices avec ballon sont des estimations, à remplacer dès que de vrais tests existent.
"""

from datetime import datetime, timedelta
from statistics import mean

from .advice import QUALITIES, load_exercises

# Axe : (libellé, qualité à travailler, exercices et mesures qui le notent, avec leur poids).
# Un axe de plus s'ajoute ici : les applications suivent.
AXES = {
    "vitesse": ("Vitesse", "vitesse", (("sprint", {"vitesse_max_m_s": 1}),)),
    "acceleration": ("Accélération", "depart", (("sprint", {"temps_10m_s": 1}),)),
    "agilite": ("Agilité", "freinage", (("aller-retour", {"demi_tour_s": 1}),)),
    "conduite": ("Conduite", "ballon", (("slalom", {"slalom_s": 1}), ("aller-retour", {"temps_total_s": 1}))),
    "technique": ("Technique", "jonglage", (("jonglage", {"touches": 1}),)),
    "passe": ("Passe", "passe", (("passes", {"passes": 1}),)),
    "tir": ("Tir", "tir", tuple((exercise, {"points": 0.7, "vitesse_tir_m_s": 0.3})
                                for exercise in ("tir-fort", "tir-faible", "tir-conduite"))),
    "physique": ("Physique", "physique", (("saut", {"hauteur_cm": 1}), ("saut-longueur", {"longueur_cm": 1}),
                                         ("sprints", {"sprint_moyen_s": 0.7, "perte_pct": 0.3}),
                                         ("endurance", {"navettes": 1}))),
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
    "points": {"u8": (3, 6.5), "u10": (3.5, 7), "u12": (4, 7.5), "u14": (4.5, 8)},  # distance et but selon l'âge
    "parcours_s": {"u8": (19.5, 14.5), "u10": (17, 12.8), "u12": (15.5, 11.5), "u14": (14.2, 10.6)},
    "hauteur_cm": {"u8": (15, 23), "u10": (18, 27), "u12": (21, 31), "u14": (25, 37)},  # mains sur les hanches
    "longueur_cm": {"u8": (112, 138), "u10": (130, 158), "u12": (146, 176), "u14": (168, 205)},
    # Un joueur qui se retient perd peu : le temps moyen pèse donc plus que la perte.
    "sprint_moyen_s": {"u8": (3.56, 3.15), "u10": (3.36, 2.97), "u12": (3.23, 2.85), "u14": (2.98, 2.64)},
    "perte_pct": {"u8": (9, 3), "u10": (9, 3), "u12": (8, 3), "u14": (8, 3)},
    "navettes": {"u8": (15, 35), "u10": (25, 50), "u12": (37, 68), "u14": (48, 84)},
    "vitesse_tir_m_s": {"u8": (9.5, 13.5), "u10": (11.5, 16), "u12": (14, 19), "u14": (16.5, 22.5)},
}
RECENT = timedelta(days=28)  # le meilleur passage d'une même période compte ; au-delà, c'est une nouvelle période
OVERALL_AXES = 4  # axes mesurés avant de donner une note globale


def score(measure: str, value: float, category: str) -> float:
    fifty, ninety = SCALE[measure][category]
    return min(100.0, max(0.0, 50 + 40 * (value - fifty) / (ninety - fifty)))


def _note(result, weights: dict[str, float], category: str) -> float | None:
    known = {key: weight for key, weight in weights.items() if getattr(result, key) is not None}
    if not known:
        return None
    return sum(weight * score(key, getattr(result, key), category) for key, weight in known.items()) / sum(known.values())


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


def _circuit(tests: list[tuple[str, str, object]], category: str) -> dict | None:
    """Le parcours enchaîne plusieurs qualités : sa note reste à côté de la toile. Meilleur passage de chaque période."""
    rows = [(datetime.fromisoformat(date), result.parcours_s) for date, exercise, result in tests
            if exercise == "parcours" and result.parcours_s is not None]
    if not rows:
        return None
    limit = rows[-1][0] - RECENT
    best, before = (min((time for date, time in rows if (date > limit) == recent), default=None) for recent in (True, False))
    return {"temps_s": round(best, 2), "note": round(score("parcours_s", best, category)),
            "precedente": None if before is None else round(score("parcours_s", before, category))}


def _rows(tests: list[tuple[str, str, object]], category: str) -> list[tuple[datetime, str, str, float]]:
    return [(datetime.fromisoformat(date), axis, exercise, note)
            for date, exercise, result in tests for axis, (_, _, sources) in AXES.items() for source, weights in sources
            if source == exercise and (note := _note(result, weights, category)) is not None]


def measured(tests: list[tuple[str, str, object]], category: str) -> dict[str, dict]:
    """Axes testés seulement : note actuelle et date du dernier test. Mêmes `tests` que `profile`."""
    rows = _rows(tests, category)
    dates = {row[1]: row[0].isoformat(timespec="milliseconds") for row in rows}  # le plus récent, en dernier, reste
    notes = _at(rows, rows[-1][0]) if rows else {}
    return {axis: {"note": note, "date": dates[axis]} for axis, note in notes.items() if note is not None}


def profile(tests: list[tuple[str, str, object]], category: str) -> dict:
    """`tests` : (date, exercice, résultat) des tests fiables seulement, du plus ancien au plus récent."""
    rows = _rows(tests, category)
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
    feet = {foot: next((round(row[3]) for row in reversed(rows) if row[2] == f"tir-{foot}"), None) for foot in ("fort", "faible")}
    return {
        "pieds": feet if None not in feet.values() else None,  # dernier tir de chaque pied
        "parcours": _circuit(tests, category),
        "note": _overall(now), "note_precedente": _overall(before), "axes_requis": OVERALL_AXES,
        "axes": [{"id": axis, "libelle": label, "exercice": sources[0][0], "note": now[axis], "precedente": before[axis]}
                 for axis, (label, _, sources) in AXES.items()],
        "courbe": history, "saisons": _seasons(rows), "priorite": priority,
    }
