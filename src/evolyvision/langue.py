"""Traduction des messages du serveur. Ils sont écrits, enregistrés et comparés en français ; la traduction se fait à la
sortie, dans la langue demandée par l'application. Le texte français sert de clé dans `textes.json`."""

import json
import re
from functools import lru_cache
from importlib.resources import files

LANGUAGES = ("en", "es", "de")  # dans l'ordre des traductions de textes.json


def chosen(header: str | None) -> str:
    """Langue de l'en-tête Accept-Language. Sans en-tête : le français ; pour une langue qui manque : l'anglais."""
    codes = [part.split(";")[0].strip()[:2].lower() for part in (header or "").split(",")]
    known = next((code for code in codes if code in ("fr", *LANGUAGES)), None)
    return known or ("en" if any(code.isalpha() for code in codes) else "fr")


@lru_cache(maxsize=1)
def _texts() -> tuple[dict[str, list[str]], list[tuple[re.Pattern, list[str]]]]:
    texts = json.loads(files(__package__).joinpath("textes.json").read_text(encoding="utf-8"))
    patterns = [(re.compile(re.sub(r"\\\{\d\\\}", "(.+?)", re.escape(key)), re.DOTALL), translations)
                for key, translations in sorted(texts.items(), key=lambda item: -len(item[0])) if "{0}" in key]
    return texts, patterns


def translate(text: str, language: str) -> str:
    """Le texte lui-même s'il est inconnu : mieux vaut du français que rien."""
    if language not in LANGUAGES:
        return text
    texts, patterns = _texts()
    rank = LANGUAGES.index(language)
    if text in texts:
        return texts[text][rank]
    if re.fullmatch(r"\d+,\d+( \S+)?", text):  # 2,85 s
        return text.replace(",", ".") if language == "en" else text
    for pattern, translations in patterns:
        if found := pattern.fullmatch(text):
            return translations[rank].format(*(translate(part, language) for part in found.groups()))
    return text


def translate_advice(advice: dict | None, language: str) -> dict | None:
    if advice is None:
        return None
    texts = {key: translate(value, language) for key, value in advice.items()
             if key in ("constat", "priorite", "a_observer", "prochain_test")}
    exercises = [exercise | {key: translate(exercise[key], language) for key in ("titre", "raison")}
                 for exercise in advice["exercices"]]
    return advice | texts | {"exercices": exercises}
