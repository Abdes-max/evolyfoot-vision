"""Équipe partagée par EvolyFoot Coach, lue une seule fois avec le code que l'éducateur y a créé.

Aucun accès permanent : le code sert une fois, puis Vision ne peut plus rien lire. En échange, Vision donne une clé qui permet
à EvolyFoot de lire les notes des joueurs de cette équipe, et rien d'autre. Supprimer l'équipe dans Vision l'annule.
EVOLYFOOT_URL change l'adresse du serveur EvolyFoot, pour les essais.
"""

import json
import os
import urllib.error
import urllib.request
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints, ValidationError

MAX_BYTES = 1_000_000
CATEGORY = {"U8": "u8", "U9": "u8", "U10": "u10", "U11": "u10", "U12": "u12", "U13": "u12", "U14": "u14", "U15": "u14"}
Id = Annotated[str, StringConstraints(min_length=1, max_length=64)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


class SharedPlayer(BaseModel):
    id: Id
    firstName: Annotated[Name, StringConstraints(min_length=1)]
    lastName: Name = ""
    position: Literal["Gardien", "Défenseur", "Milieu", "Attaquant"] | None = None
    jerseyNumber: Annotated[str, StringConstraints(pattern=r"^\d{1,2}$")] | None = None
    preferredFoot: Literal["Droit", "Gauche", "Les deux"] | None = None


class SharedTeam(BaseModel):
    id: Id
    name: Annotated[Name, StringConstraints(min_length=1)]
    ageGroup: Literal[tuple(CATEGORY)]
    players: list[SharedPlayer]


class UnknownCode(Exception):
    """Code faux, déjà utilisé ou expiré."""


class Unreachable(Exception):
    """EvolyFoot ne répond pas, ou pas comme prévu."""


def fetch_team(code: str, ratings_key: str) -> SharedTeam:
    request = urllib.request.Request(os.environ.get("EVOLYFOOT_URL", "https://evolyfoot.com") + "/api/team/shared",
                                     json.dumps({"code": code, "ratingsKey": ratings_key}).encode(),
                                     {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=15) as answer:
            return SharedTeam.model_validate_json(answer.read(MAX_BYTES))
    except urllib.error.HTTPError as error:
        raise (UnknownCode if error.code == 410 else Unreachable) from error
    except (OSError, ValidationError) as error:
        raise Unreachable from error
