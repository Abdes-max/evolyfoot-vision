"""Reconnaissance du ballon et des personnes dans une image.

Modèle RF-DETR nano (Roboflow, licence Apache 2.0), converti par onnx-community. Il tourne sur le serveur, sans abonnement :
aucune image ne sort. Le Dockerfile le télécharge et vérifie son empreinte ; ailleurs, `EVOLYVISION_MODELE` donne son
emplacement.
"""

import os
from functools import cache
from pathlib import Path

import cv2
import numpy as np

SIDE = 384
PERSON, BALL = 1, 37  # numéros des classes COCO
MEAN, SPREAD = np.float32([0.485, 0.456, 0.406]), np.float32([0.229, 0.224, 0.225])


@cache
def _session():
    # Avant l'import : sinon onnxruntime envoie des statistiques d'usage à Microsoft.
    os.environ["ORT_DISABLE_TELEMETRY"] = "1"
    import onnxruntime  # chargé seulement quand un exercice en a besoin

    path = Path(os.environ.get("EVOLYVISION_MODELE", "modele/ballon.onnx"))
    if not path.exists():
        raise RuntimeError(f"Modèle de reconnaissance absent : {path}. Voir le README.")
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2  # laisse des cœurs aux autres applications du serveur
    return onnxruntime.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def detect(image: np.ndarray, area: tuple[int, int, int, int] | None = None) -> dict[int, np.ndarray]:
    """Pour chaque classe, les objets possibles : (x du centre, y du centre, largeur, hauteur, confiance).

    `area` : partie de l'image à regarder (gauche, haut, largeur, hauteur) ; un petit ballon y est mieux vu.
    """
    left, top, width, height = area or (0, 0, image.shape[1], image.shape[0])
    view = cv2.resize(image[top : top + height, left : left + width], (SIDE, SIDE), interpolation=cv2.INTER_AREA)
    pixels = (cv2.cvtColor(view, cv2.COLOR_BGR2RGB).astype(np.float32) / 255 - MEAN) / SPREAD
    boxes, scores = _session().run(["pred_boxes", "logits"], {"pixel_values": pixels.transpose(2, 0, 1)[None]})
    found = {}
    for kind in (PERSON, BALL):
        sure = 1 / (1 + np.exp(-scores[0, :, kind]))
        best = np.argsort(-sure)[:8]
        best = best[sure[best] > 0.02]
        found[kind] = np.column_stack([boxes[0, best] * [width, height, width, height] + [left, top, 0, 0], sure[best]])
    return found
