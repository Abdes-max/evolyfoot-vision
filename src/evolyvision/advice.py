"""Conseil au coach à partir des mesures d'un test, par des règles simples et relisibles.

Le catalogue d'exercices est un fichier JSON : une application hôte peut fournir le sien.
"""

import json
from importlib.resources import files
from pathlib import Path

from .exercises import Result

CATEGORIES = {"u8": "U8-U9", "u10": "U10-U11", "u12": "U12-U13", "u14": "U14-U15"}
# Les exercices U10-U11 valent aussi pour les U8-U9. Les U14-U15 n'ont pas encore les leurs : ceux des U12-U13 sont
# repris, et le coach en est prévenu.
NEIGHBOURS = {"u8": ("u10", None), "u14": ("u12", "Exercice prévu pour les U12-U13, à durcir si besoin.")}

# Mesure : (libellé, unité, plus petit est mieux, écart minimal pour parler de changement).
# Les écarts minimaux reprennent la précision visée au cadrage ; en vitesse, c'est une proportion.
MEASURES = {
    "navettes": ("Navettes terminées", "", False, 4),
    "vitesse_palier_m_s": ("Vitesse du dernier palier terminé", "m/s", False, 0.04),
    "distance_m": ("Distance", "m", False, 80),
    "hauteur_cm": ("Meilleur saut", "cm", False, 2),
    "longueur_cm": ("Meilleur saut en longueur", "cm", False, 7),
    "moyenne_longueur_cm": ("Moyenne en longueur", "cm", False, 7),
    "sprint_moyen_s": ("Temps moyen des sprints", "s", True, 0.06),
    "meilleur_sprint_s": ("Meilleur sprint", "s", True, 0.06),
    "perte_pct": ("Ralentissement à la fin", "%", True, 3),
    "moyenne_cm": ("Moyenne des sauts", "cm", False, 2),
    "parcours_s": ("Temps du parcours, pénalités comprises", "s", True, 0.5),
    "chrono_s": ("Chrono du parcours", "s", True, 0.3),
    "penalites_s": ("Pénalités", "s", True, 1),
    "etape_sprint_s": ("Étape 1, sprint", "s", True, 0.25),
    "etape_slalom_s": ("Étape 2, slalom", "s", True, 0.25),
    "etape_passe_s": ("Étape 3, passe", "s", True, 0.25),
    "etape_tir_s": ("Étape 4, tir", "s", True, 0.25),
    "points": ("Points sur 9", "", False, 2),
    "tirs_cadres": ("Tirs cadrés sur 3", "", False, 2),
    "vitesse_tir_m_s": ("Vitesse moyenne du tir (estimation)", "m/s", False, 0.08),
    "passes": ("Passes en 30 s", "", False, 2),
    "touches": ("Touches en 30 s", "", False, 3),
    "serie_max": ("Plus longue série", "", False, 3),
    "slalom_s": ("Temps du slalom", "s", True, 0.15),
    "plots_deplaces": ("Plots déplacés", "", True, 1),
    "temps_total_s": ("Temps de l'aller-retour", "s", True, 0.1),
    "demi_tour_s": ("Demi-tour (10 m, 15 m, 10 m)", "s", True, 0.1),
    "temps_10m_s": ("Temps à 10 m", "s", True, 0.05),
    "temps_15m_s": ("Temps à 15 m", "s", True, 0.05),
    "vitesse_depart_m_s": ("Vitesse de départ (0-5 m)", "m/s", False, 0.05),
    "vitesse_max_m_s": ("Vitesse maximale (estimation)", "m/s", False, 0.05),
    "reaction_s": ("Réaction au bip", "s", True, 0.05),
}


def blocking_alerts(result: Result) -> list[str]:
    """Une réaction absente ne gêne pas ; toute autre alerte met les temps en doute."""
    return [alert for alert in result.alertes if "réaction" not in alert and "anticipé" not in alert]


# Alertes qui rendent le résultat inutilisable : regarder la vidéo n'y changerait rien.
REDO = ("improbable", "trop courte", "avant le plot 15 m", "Départ mal placé", "Ancien slalom", "avoir bougé",
        "tirs reconnus", "non reconnu", "trop près du slalom", "Les repères ne correspondent pas",
        "Genoux pliés", "Bras levés", "élan avant un saut", "Sprints reconnus")


def confidence(result: Result) -> str:
    """« sur » : rien n'a gêné la lecture de la vidéo. « a_verifier » : à contrôler sur la vidéo annotée. « a_refaire »."""
    doubts = blocking_alerts(result)
    if not doubts:
        return "sur"
    return "a_refaire" if any(sign in doubt for doubt in doubts for sign in REDO) else "a_verifier"


class AdviceError(Exception):
    """Conseil impossible ; le message est destiné à l'utilisateur."""


def load_exercises(category: str, catalog: Path | None = None) -> list[dict]:
    """Exercices de la catégorie. Champs : id, categorie, titre, travaille, objectif, consigne, observable."""
    source = catalog or files(__package__).joinpath("exercices.json")
    exercises = json.loads(source.read_text(encoding="utf-8"))
    chosen = [exercise for exercise in exercises if exercise["categorie"] == category]
    if not chosen and category in NEIGHBOURS:
        neighbour, warning = NEIGHBOURS[category]
        chosen = [exercise | ({"adaptation": warning} if warning else {})
                  for exercise in exercises if exercise["categorie"] == neighbour]
    if not chosen:
        raise AdviceError(f"Aucun exercice pour la catégorie {CATEGORIES[category]}.")
    return chosen


def compare(current: Result, previous: Result | None) -> list[dict]:
    rows = []
    for key, (label, unit, lower_is_better, threshold) in MEASURES.items():
        value = getattr(current, key, None)
        if value is None:
            continue
        row = {"mesure": label, "valeur": round(value, 2), "unite": unit}
        before = getattr(previous, key) if previous else None
        if before is not None:
            gap = value - before
            limit = threshold * before if unit == "m/s" else threshold
            better = gap < 0 if lower_is_better else gap > 0
            row |= {"test_precedent": round(before, 2), "ecart": round(abs(gap), 2),
                    "evolution": "stable" if abs(gap) < limit else "progrès" if better else "recul"}
        rows.append(row)
    return rows


def build_request(current: Result, previous: Result | None, category: str,
                  catalog: Path | None = None) -> dict:
    """Mesures comparées et exercices possibles ; c'est aussi le contenu exact envoyé à l'IA."""
    for name, result in (("Ce test", current), ("Le test précédent", previous)):
        doubts = blocking_alerts(result) if result else []
        if doubts:
            raise AdviceError(f"{name} est à vérifier avant tout conseil : {' '.join(doubts)}")
    return {"categorie": CATEGORIES[category], "premier_test": previous is None,
            "mesures": compare(current, previous), "exercices_disponibles": load_exercises(category, catalog)}


# Qualité à travailler : (mesures qui la révèlent, priorité donnée au coach). L'ordre départage deux reculs.
QUALITIES = {
    "depart": (("Vitesse de départ (0-5 m)", "Temps à 10 m"), "Accélérer dès les premiers appuis."),
    "vitesse": (("Vitesse maximale (estimation)", "Temps à 15 m"), "Continuer d'accélérer jusqu'au bout de la course."),
    "reaction": (("Réaction au bip",), "Partir plus vite au signal."),
    "freinage": (("Demi-tour (10 m, 15 m, 10 m)",), "Ralentir avant le plot, tourner court et repartir fort."),
    "ballon": (("Temps de l'aller-retour", "Temps du slalom", "Plots déplacés"), "Garder le ballon près du pied en accélérant."),
    "jonglage": (("Touches en 30 s", "Plus longue série"), "Jongler quelques minutes à chaque séance, sans chercher la hauteur."),
    "passe": (("Passes en 30 s",), "Enchaîner contrôle et passe au sol contre un mur, des deux pieds."),
    "tir": (("Points sur 9", "Tirs cadrés sur 3", "Vitesse moyenne du tir (estimation)"),
            "Tirer souvent en visant près des poteaux, pied d'appui à côté du ballon."),
    "detente": (("Meilleur saut", "Moyenne des sauts", "Meilleur saut en longueur", "Moyenne en longueur"),
                "Quelques bonds par séance, peu mais bien faits : pousser fort, se recevoir en souplesse."),
    "repetition": (("Temps moyen des sprints", "Meilleur sprint", "Ralentissement à la fin"),
                   "Répéter des sprints courts à fond, avec un vrai repos entre chacun."),
    "endurance": (("Navettes terminées",),
                  "Des jeux courts et rythmés avec ballon, avec autant de repos que d'effort."),
    # Axe « Physique » du profil : saut et endurance ensemble.
    "physique": ((), "Un peu de bonds et de courses courtes à chaque séance, avec du repos entre les efforts."),
    "parcours": (("Temps du parcours, pénalités comprises",), "Refaire chaque étape seule, puis les enchaîner deux par deux."),
}
# Sans recul, on varie : ces qualités soutiennent la vitesse et entretiennent le reste.
VARIETY = ("depart", "appuis", "freinage", "vitesse", "ballon")
BALL_VARIETY = ("ballon", "freinage", "appuis", "depart", "vitesse")
QUALITY_LABELS = {"depart": "le départ", "vitesse": "la vitesse", "reaction": "la réaction au signal",
                  "appuis": "les appuis", "freinage": "le freinage et les changements de direction",
                  "ballon": "l'enchaînement avec le ballon", "tir": "le tir", "detente": "la détente",
                  "repetition": "la répétition des sprints", "endurance": "l'endurance"}


def _pick(exercises: list[dict], qualities: list[str], done: list[str]) -> list[tuple[dict, str]]:
    """Deux exercices au plus : jamais faits d'abord, puis les plus anciens, puis par utilité."""
    def rank(exercise):
        works = exercise.get("travaille", [])
        useful = min((qualities.index(q) for q in works if q in qualities), default=len(qualities))
        # `done` va du plus ancien au plus récent.
        age = max((i + 1 for i, name in enumerate(done) if name == exercise["id"]), default=0)
        return age, useful

    def reason(exercise):
        works = exercise.get("travaille", [])
        matching = [q for q in qualities if q in works] or works
        return QUALITY_LABELS.get(matching[0], matching[0]) if matching else "la motricité"

    target = [e for e in exercises if qualities[0] in e.get("travaille", [])]
    first = min(target or exercises, key=rank)
    others = [e for e in exercises if e is not first]
    return [(e, reason(e)) for e in [first, *([min(others, key=rank)] if others else [])]]


def advise(request: dict, done: list[str] | None = None) -> dict:
    """Conseil par règles. `done` : exercices déjà proposés, du plus ancien au plus récent."""
    rows = {row["mesure"]: row for row in request["mesures"]}
    trend = {name: row.get("evolution") for name, row in rows.items()}
    exercises = request["exercices_disponibles"]
    shuttle, slalom, juggling, wall, shot, circuit, jump, broad, dashes, endurance = (
        MEASURES[key][0] in rows for key in ("demi_tour_s", "slalom_s", "touches", "passes", "points", "etape_sprint_s",
                                        "hauteur_cm", "longueur_cm", "sprint_moyen_s", "navettes"))
    variety = BALL_VARIETY if shuttle or slalom or juggling or wall or shot or circuit else VARIETY
    declining = next((q for q, (names, _) in QUALITIES.items() if any(trend.get(n) == "recul" for n in names)), None)

    def describe(names):
        # Décimales à la française, comme sur la fiche.
        def one(row):
            # Vitesses en km/h, comme dans l'application.
            factor, unit, digits = {"m/s": (3.6, " km/h", 1), "": (1, "", 0),
                                    "cm": (1, " cm", 0), "m": (1, " m", 0),
                                    "%": (1, " %", 1)}.get(row["unite"], (1, f" {row['unite']}", 2))
            return f"{row['valeur'] * factor:.{digits}f}{unit} contre {row['test_precedent'] * factor:.{digits}f}"
        return " ; ".join(f"{n} : {one(rows[n])}" for n in names).replace(".", ",")

    if request["premier_test"]:
        finding = "Premier test : il sert de point de départ, sans comparaison possible."
        priority = ("Travailler la conduite du ballon et le demi-tour." if shuttle
                    else "Travailler la conduite du ballon, par petites touches." if slalom
                    else "Jongler quelques minutes à chaque séance, sans chercher la hauteur." if juggling
                    else "Enchaîner contrôle et passe au sol contre un mur, des deux pieds." if wall
                    else QUALITIES["tir"][1] if shot
                    else QUALITIES["parcours"][1] if circuit
                    else QUALITIES["detente"][1] if jump or broad
                    else QUALITIES["repetition"][1] if dashes
                    else QUALITIES["endurance"][1] if endurance
                    else "Travailler le départ et varier les appuis.")
        next_test = "Dans 4 à 6 semaines, dans les mêmes conditions."
    elif declining:
        names = [n for n in QUALITIES[declining][0] if trend.get(n) == "recul"]
        finding = f"En recul depuis le dernier test. {describe(names)}. À confirmer : un seul test peut tromper."
        priority = QUALITIES[declining][1]
        next_test = "À la prochaine séance, joueur reposé, pour confirmer ce recul."
    else:
        better = [n for n in trend if trend[n] == "progrès"]
        finding = "Stable : les écarts sont plus petits que la précision de la mesure."
        if better:
            finding = f"En progrès. {describe(better)}."
        priority = "Garder ce travail et varier les exercices."
        next_test = "Dans 4 à 6 semaines, dans les mêmes conditions."

    qualities = list(variety)
    if declining:
        qualities = [declining, *(q for q in variety if q != declining)]
        if not any(declining in e.get("travaille", []) for e in exercises):
            qualities.remove(declining)
            if declining == "reaction":
                priority += " Donner le départ de chaque passage au signal."
    chosen = _pick(exercises, qualities, done or [])
    return {
        "statut": "a_valider_par_le_coach", "source": "regles", "constat": finding, "priorite": priority,
        "exercices": [{"id": e["id"], "titre": e["titre"],
                       "raison": " ".join(filter(None, [f"Pour travailler {why}.", e.get("adaptation")]))} for e, why in chosen],
        "a_observer": chosen[0][0].get("observable", "La qualité des appuis."), "prochain_test": next_test,
    }
