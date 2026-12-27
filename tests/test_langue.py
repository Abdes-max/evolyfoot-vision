"""Les applications et le serveur parlent français, anglais, espagnol et allemand : aucun texte ne doit manquer."""

import ast
import json
import re
from pathlib import Path

import pytest

from evolyvision.advice import MEASURES, QUALITIES, QUALITY_LABELS
from evolyvision.langue import LANGUAGES, chosen, translate

ROOT = Path(__file__).parent.parent
STRING = r'"(?:[^"\\]|\\.)*"'


def load(path: str) -> dict:
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def used(*folders: str) -> set[str]:
    texts = set()
    for path in (p for folder in folders for p in (ROOT / folder).rglob("*.ts*") if "node_modules" not in p.parts):
        source = path.read_text(encoding="utf-8")
        texts |= {json.loads(text) for text in re.findall(rf"\bt\(\s*({STRING})", source)}
        texts |= {json.loads(text) for pair in re.findall(rf"\bpl\([^\"]*?({STRING}),\s*({STRING})", source) for text in pair}
    return texts


def test_every_text_of_the_applications_is_translated():
    web, mobile = load("web/src/textes.json"), load("mobile/vision/textes.json")
    assert web == mobile
    assert used("web/src", "mobile/vision", "mobile/app") == set(web)


@pytest.mark.parametrize("path", ["web/src/textes.json", "src/evolyvision/textes.json"])
def test_translations_keep_their_values(path):
    for french, translations in load(path).items():
        assert len(translations) == len(LANGUAGES) and all(translations), french
        for text in translations:
            assert sorted(re.findall(r"\{\d\}", text)) == sorted(re.findall(r"\{\d\}", french)), french


def raised_and_alerts() -> set[str]:
    """Messages écrits dans le code : refus, erreurs de vidéo et alertes. Une valeur calculée devient « 7 »."""
    messages = set()
    for name in ("server auth sprint shuttle slalom juggling jump broad repeated endurance wall shot circuit tracking "
                 "stabilise video calibration").split():
        tree = ast.parse((ROOT / f"src/evolyvision/{name}.py").read_text(encoding="utf-8"))
        for call in (node for node in ast.walk(tree) if isinstance(node, ast.Call)):
            function = ast.unparse(call.func)
            if function.split(".")[-1] not in ("_refuse", "HTTPException", "VideoError", "append", "fail"):
                continue
            for argument in call.args:
                for node in ast.walk(argument):
                    if isinstance(node, ast.JoinedStr):
                        messages.add("".join(part.value if isinstance(part, ast.Constant) else "7" for part in node.values))
                    elif isinstance(node, ast.Constant) and isinstance(node.value, str) and re.match(r"[A-ZÀ-Ý].* ", node.value):
                        messages.add(node.value)
    return messages


def test_every_message_of_the_server_is_translated():
    messages = raised_and_alerts()
    assert len(messages) > 50
    # Morceaux d'un message composé, déjà vus en entier.
    whole = {m for m in messages if " " in m and not any(m != other and m in other for other in messages)}
    missing = [m for m in whole if translate(m, "en") == m]
    assert not missing


def test_every_advice_is_translated():
    catalog = load("src/evolyvision/exercices.json")
    texts = [label for label, *_ in MEASURES.values()] + [priority for _, priority in QUALITIES.values()]
    texts += [*QUALITY_LABELS.values(), *(e["titre"] for e in catalog), *(e["observable"] for e in catalog)]
    known = load("src/evolyvision/textes.json")
    assert [text for text in texts if text not in known] == []


def test_composed_texts_are_translated_piece_by_piece():
    finding = ("En recul depuis le dernier test. Temps à 10 m : 2,31 s contre 2,14 ; Temps à 15 m : 3,05 s contre 2,85. "
               "À confirmer : un seul test peut tromper.")
    assert translate(finding, "en") == (
        "Down since the last test. 10 m time: 2.31 s against 2.14; 15 m time: 3.05 s against 2.85. "
        "To be confirmed: a single test can mislead.")
    assert "2,31 s gegenüber 2,14" in translate(finding, "de")
    assert translate("Pour travailler le départ.", "es") == "Para trabajar la salida."
    assert translate("Joueur perdu au passage à 5 m au retour.", "en") == "Player lost when passing 5 m on the way back."
    assert translate("Partir plus vite au signal. Donner le départ de chaque passage au signal.", "en") == (
        "Start faster on the signal. Start every attempt on a signal.")
    assert translate("Un texte inconnu.", "en") == "Un texte inconnu."


@pytest.mark.parametrize("header, language", [
    (None, "fr"), ("*", "fr"), ("fr-FR,fr;q=0.9,en;q=0.8", "fr"), ("de", "de"), ("es-MX,en;q=0.5", "es"), ("it-IT,it", "en")])
def test_language_of_a_request(header, language):
    assert chosen(header) == language
