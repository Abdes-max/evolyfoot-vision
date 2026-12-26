"""Commandes : reperes (pointer les plots), sprint (analyser), conseil (exercices proposés), bip (son de départ),
serveur (application web), restaurer (remettre une sauvegarde)."""

import argparse
import json
import os
import random
import sys
import wave
from pathlib import Path

import cv2
import numpy as np

from .advice import CATEGORIES, AdviceError, advise, build_request
from .audio import make_beep
from .backup import backups, lock, restore
from .render import write_annotated, write_card
from .sprint import SprintResult, analyse_sprint
from .video import VideoError, read_frames


def _cones(text: str) -> list[tuple[float, float]]:
    try:
        cones = [tuple(map(float, part.split(","))) for part in text.split()]
        if len(cones) == 4 and all(len(cone) == 2 for cone in cones):
            return cones
    except ValueError:
        pass
    raise argparse.ArgumentTypeError('attendu : "x0,y0 x5,y5 x10,y10 x15,y15"')


def _landmarks(args) -> None:
    image = next(read_frames(args.video))[1].copy()
    height, width = image.shape[:2]
    for x in range(0, width, 100):
        cv2.line(image, (x, 0), (x, height), (255, 255, 255), 1)
        cv2.putText(image, str(x), (x + 3, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1, cv2.LINE_AA)
    for y in range(0, height, 100):
        cv2.line(image, (0, y), (width, y), (255, 255, 255), 1)
        cv2.putText(image, str(y), (3, y + 15), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(str(args.image), image)


def _sprint(args) -> None:
    result, track, calibration = analyse_sprint(args.video, args.plots, args.distance_bip)
    folder = args.sortie / args.video.stem
    folder.mkdir(parents=True, exist_ok=True)
    text = json.dumps(result.to_dict(), ensure_ascii=False, indent=2)
    (folder / "mesures.json").write_text(text + "\n", encoding="utf-8")
    write_card(folder / "fiche.html", result)
    write_annotated(args.video, folder / "annotee.mp4", track, calibration, result)
    print(text)


def _load(folder: Path) -> SprintResult:
    return SprintResult(**json.loads((folder / "mesures.json").read_text(encoding="utf-8")))


def _advice(args) -> None:
    current = _load(args.dossier)
    request = build_request(current, _load(args.precedent) if args.precedent else None, args.categorie,
                            args.exercices)
    if args.apercu:
        print(json.dumps(request, ensure_ascii=False, indent=2))
        return
    if args.ia:
        try:
            from .ai_advice import ask_advice
        except ImportError:
            sys.exit("Option IA non installée : pip install 'evolyvision[ia]'")
        advice = ask_advice(request)
    else:
        advice = advise(request, args.deja_faits)
    text = json.dumps(advice, ensure_ascii=False, indent=2)
    (args.dossier / "conseil.json").write_text(text + "\n", encoding="utf-8")
    write_card(args.dossier / "fiche.html", current, advice)
    print(text)


def _beep(args) -> None:
    with wave.open(str(args.fichier), "wb") as output:
        output.setparams((1, 2, 48000, 0, "NONE", ""))
        output.writeframes((make_beep(random.uniform(3, 6)) * 32767).astype(np.int16).tobytes())


def _serve(args) -> None:
    try:
        import uvicorn

        from .mailer import mailer_from_env
        from .server import create_app
    except ImportError:
        sys.exit("Application non installée : pip install 'evolyvision[app]'")
    setup_code = os.environ.get("EVOLYVISION_MOT_DE_PASSE")
    if not setup_code and args.hote not in ("127.0.0.1", "::1", "localhost"):
        sys.exit("Comptes obligatoires hors de la machine locale : définir EVOLYVISION_MOT_DE_PASSE, le code d'installation.")
    args.donnees.mkdir(parents=True, exist_ok=True)
    with lock(args.donnees):
        uvicorn.run(create_app(args.donnees, setup_code, mailer_from_env()), host=args.hote, port=args.port)


def _restore(args) -> None:
    if not args.sauvegarde:
        names = [place.name for place in backups(args.donnees)]
        print("\n".join(names) if names else "Aucune sauvegarde.")
        return
    before = restore(args.donnees, args.sauvegarde)
    print(f"Restauré : {args.sauvegarde}. État précédent gardé : {before.name}. Relancer l'application.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="evolyvision")
    commands = parser.add_subparsers(required=True)
    command = commands.add_parser("reperes", help="image quadrillée pour relever la position des plots")
    command.add_argument("video", type=Path)
    command.add_argument("image", type=Path)
    command.set_defaults(run=_landmarks)
    command = commands.add_parser("sprint", help="analyser un sprint de 15 m")
    command.add_argument("video", type=Path)
    command.add_argument("--plots", type=_cones,
                         help='pixels des plots : "x0,y0 x5,y5 x10,y10 x15,y15" ; sans cette option, ils sont repérés tout seuls')
    command.add_argument("--distance-bip", type=float, default=0.0, help="mètres entre la source du bip et le joueur")
    command.add_argument("--sortie", type=Path, default=Path("resultats"))
    command.set_defaults(run=_sprint)
    command = commands.add_parser("conseil", help="proposer une priorité et des exercices")
    command.add_argument("dossier", type=Path, help="dossier de résultats d'un sprint")
    command.add_argument("--categorie", choices=CATEGORIES, required=True)
    command.add_argument("--precedent", type=Path, help="dossier du test précédent du même joueur")
    command.add_argument("--exercices", type=Path, help="catalogue JSON à la place de celui fourni")
    command.add_argument("--deja-faits", nargs="*", default=[], metavar="ID",
                         help="exercices déjà proposés, du plus ancien au plus récent")
    command.add_argument("--ia", action="store_true", help="faire rédiger le conseil par l'API Claude (payant)")
    command.add_argument("--apercu", action="store_true", help="afficher les données du conseil, sans rien envoyer")
    command.set_defaults(run=_advice)
    command = commands.add_parser("bip", help="créer un son de départ à délai aléatoire (WAV)")
    command.add_argument("fichier", type=Path)
    command.set_defaults(run=_beep)
    command = commands.add_parser("serveur", help="lancer l'application web sur cette machine")
    command.add_argument("--donnees", type=Path, default=Path("donnees"), help="dossier des joueurs et des tests")
    command.add_argument("--hote", default="127.0.0.1", help="adresse d'écoute (publique : EVOLYVISION_MOT_DE_PASSE requis)")
    command.add_argument("--port", type=int, default=8200)
    command.set_defaults(run=_serve)
    command = commands.add_parser("restaurer", help="lister les sauvegardes, ou en remettre une à la place des données")
    command.add_argument("sauvegarde", nargs="?", help="nom de la sauvegarde ; sans lui, elles sont listées")
    command.add_argument("--donnees", type=Path, default=Path("donnees"), help="dossier des joueurs et des tests")
    command.set_defaults(run=_restore)
    args = parser.parse_args()
    try:
        args.run(args)
    except AdviceError as error:
        sys.exit(str(error))
    except (VideoError, ValueError, OSError) as error:
        sys.exit(f"{'Restauration' if args.run is _restore else 'Analyse'} refusée : {error}")


if __name__ == "__main__":
    main()
