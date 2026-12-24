"""Conseil rédigé par une IA (API Claude), en option. Installation : pip install 'evolyvision[ia]'.

Seuls des chiffres et la catégorie partent vers l'API : ni vidéo, ni nom, ni identifiant.
"""

import json
import re
from typing import Literal

import anthropic
from pydantic import BaseModel, Field, ValidationError, create_model

from .advice import AdviceError

MODEL = "claude-opus-5-6"

SYSTEM = """Tu aides un éducateur de football de jeunes à préparer la suite après un sprint de 15 m chronométré par vidéo.

Tu reçois les mesures, l'évolution depuis le test précédent s'il existe, et une liste d'exercices. L'éducateur lira ta réponse sur son téléphone, au bord du terrain, et décidera s'il la suit.

Il n'existe pas encore de valeurs de référence par âge. Ne dis donc pas qu'une mesure est bonne, faible, dans la moyenne ou en avance, et ne parle ni de talent ni de potentiel. Le seul repère est l'évolution du joueur, déjà calculée : « stable » veut dire que l'écart est plus petit que la précision de la mesure. Au premier test, il n'y a rien à comparer : présente-le comme un point de départ et propose un travail de vitesse général.

Un test isolé dépend aussi de la fatigue, du terrain et de la motivation. Si une mesure recule, évoque une vérification avant d'en tirer une conclusion.

Écris en français simple, avec des phrases courtes. Reprends les chiffres tels qu'ils sont fournis, sans en calculer d'autres. Ne donne aucun conseil médical, de musculation ou d'alimentation."""


def _schema(exercises: list[dict]) -> type[BaseModel]:
    ids = tuple(exercise["id"] for exercise in exercises)
    choice = create_model("Exercice", id=(Literal[ids], Field(description="Identifiant pris dans exercices_disponibles")),
                          raison=(str, Field(description="Lien avec les mesures, une phrase")))
    return create_model(
        "Conseil",
        constat=(str, Field(description="Ce que montrent les mesures, deux phrases au plus")),
        priorite=(str, Field(description="Une seule priorité de travail, une phrase")),
        exercices=(list[choice], Field(description="Un ou deux exercices, le plus utile en premier")),
        a_observer=(str, Field(description="Ce que le coach doit regarder pendant l'exercice, une phrase")),
        prochain_test=(str, Field(description="Quand refaire le test et ce qu'il faudra regarder, une phrase")),
    )


def _unknown_numbers(advice: BaseModel, request: dict) -> list[str]:
    """Nombres décimaux du texte absents des mesures : l'IA ne doit pas inventer de chiffre."""
    known = {round(row[key], digits) for row in request["mesures"] for key in ("valeur", "test_precedent", "ecart")
             if key in row for digits in (1, 2)}
    text = " ".join([advice.constat, advice.priorite, advice.a_observer, advice.prochain_test,
                     *(exercise.raison for exercise in advice.exercices)])
    return [n for n in re.findall(r"\d+[.,]\d+", text) if float(n.replace(",", ".")) not in known]


def ask_advice(request: dict, client=None) -> dict:
    try:
        client = client or anthropic.Anthropic(timeout=90)
        response = client.beta.messages.parse(
            model=MODEL, max_tokens=16000, system=SYSTEM, output_format=_schema(request["exercices_disponibles"]),
            output_config={"effort": "medium"},
            # Si le modèle décline à tort, l'API relance la demande sur un autre modèle.
            betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            messages=[{"role": "user", "content": json.dumps(request, ensure_ascii=False, indent=2)}],
        )
    except ValidationError as error:
        raise AdviceError("Réponse de l'IA incomplète : relancer la commande.") from error
    except anthropic.AuthenticationError as error:
        raise AdviceError("Accès à l'API Claude refusé : vérifier la clé.") from error
    except anthropic.RateLimitError as error:
        raise AdviceError("Trop de demandes à l'API Claude : réessayer plus tard.") from error
    except anthropic.APIStatusError as error:
        raise AdviceError(f"L'API Claude a répondu une erreur {error.status_code} : {error.message}") from error
    except anthropic.APIConnectionError as error:
        raise AdviceError("API Claude injoignable : vérifier la connexion.") from error
    except (anthropic.AnthropicError, TypeError) as error:
        raise AdviceError(f"API Claude non configurée : {error}") from error

    advice = response.parsed_output if response.stop_reason == "end_turn" else None
    if advice is None or not 1 <= len(advice.exercices) <= 2:
        raise AdviceError(f"Pas de conseil exploitable ({response.stop_reason}) : relancer la commande.")
    invented = _unknown_numbers(advice, request)
    if invented:
        raise AdviceError(f"Conseil écarté : chiffres absents des mesures ({', '.join(invented)}).")
    titles = {exercise["id"]: exercise["titre"] for exercise in request["exercices_disponibles"]}
    content = advice.model_dump()
    for exercise in content["exercices"]:
        exercise["titre"] = titles[exercise["id"]]
    return {"statut": "a_valider_par_le_coach", "source": "ia", "modele": response.model, **content}
