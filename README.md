# EvolyFoot Vision (nom provisoire)

Mesure des tests techniques de football à partir d'une vidéo de téléphone.
Cadrage et protocole de tournage : [`docs/cadrage.md`](docs/cadrage.md).

**État** : sprint de 15 m, aller-retour et slalom avec ballon, validés sur vidéos de synthèse seulement. Passes contre un mur, tirs au but et parcours complet aussi. Jonglage de 30 s, essayé
en plus sur une vraie vidéo. Précision réelle non mesurée.

## Installation

    python3 -m venv .venv
    .venv/bin/pip install -e '.[dev]'

Le jonglage et les passes reconnaissent le ballon avec RF-DETR nano (Roboflow, licence Apache 2.0), exécuté sur la machine. À télécharger une fois :

    curl -sSL --create-dirs -o modele/ballon.onnx https://huggingface.co/onnx-community/rfdetr_nano-ONNX/resolve/eae21cee0687a91bcf9fa071605c48d7705d2d91/onnx/model_int8.onnx

`EVOLYVISION_MODELE` indique un autre emplacement. L'image Docker le contient déjà. Les tests n'en ont pas besoin.
Les statistiques d'usage qu'`onnxruntime` envoie par défaut à Microsoft sont coupées (`ORT_DISABLE_TELEMETRY`).

L'image Docker installe les versions figées de `requirements.txt`, avec leurs empreintes. À régénérer après un changement de
dépendance dans `pyproject.toml`, ou pour une mise à jour de sécurité (`--upgrade`), avec Python 3.12 et `pip-tools` :

    pip-compile --extra app --all-build-deps --allow-unsafe --generate-hashes --strip-extras --no-emit-index-url -o requirements.txt pyproject.toml

## Application web

    cd web && npm ci && npm run build && cd ..   # une fois, puis après chaque changement de web/
    .venv/bin/evolyvision serveur                # http://127.0.0.1:8200

Parcours : joueur, vidéo du sprint, plots repérés tout seuls (ou à toucher s'ils ne sont pas reconnus), puis mesures, vidéo annotée et conseil.
Données dans `donnees/`, exclu de Git. Quatre langues : tout nouveau texte va dans `textes.json`
(`web/src/` et `mobile/vision/`, identiques, et `src/evolyvision/`). La vidéo d'origine est supprimée une fois la vidéo annotée prête ; une vidéo
jamais analysée l'est au bout de 24 h (nettoyage toutes les heures).

Par défaut, le serveur n'écoute que sur la machine locale, sans mot de passe. Pour écouter ailleurs, il
exige `EVOLYVISION_MOT_DE_PASSE` (12 caractères au moins), un code qui ne sert qu'à créer le premier compte,
administrateur. Celui-ci crée ensuite un compte par éducateur, et chacun ne voit que ses joueurs. Toujours
derrière du HTTPS : voir
[`docs/mise-en-ligne.md`](docs/mise-en-ligne.md). Accès local depuis un ordinateur : `ssh -L 8200:127.0.0.1:8200 <serveur>`, puis http://127.0.0.1:8200.

Pour développer : `evolyvision serveur` d'un côté, `npm run dev` dans `web/` de l'autre.

## Application mobile

Application iPhone et Android avec caméra guidée à 60 images/s : [`mobile/`](mobile/README.md).

## Analyser un sprint en ligne de commande

    # Les 4 plots sont repérés tout seuls : couleur vive, alignés, tous les 5 m
    .venv/bin/evolyvision sprint videos/essai.mov

    # S'ils ne sont pas reconnus : image quadrillée pour lire leur position, puis plots 0, 5, 10 et 15 m dans cet ordre
    .venv/bin/evolyvision reperes videos/essai.mov resultats/reperes.png
    .venv/bin/evolyvision sprint videos/essai.mov --plots "x0,y0 x5,y5 x10,y10 x15,y15"

Le résultat arrive dans `resultats/<vidéo>/` : `mesures.json`, `fiche.html`, `annotee.mp4`.
`--distance-bip` retire de la réaction le temps que met le son à atteindre le joueur
(environ 3 ms par mètre).

## Conseil au coach

    # Par règles : gratuit, sans réseau
    .venv/bin/evolyvision conseil resultats/essai --categorie u12 --precedent resultats/ancien

Crée `conseil.json` et ajoute le conseil à `fiche.html`. `--deja-faits motri-u12-haies ...` évite de
reproposer les mêmes exercices. `--exercices` remplace le catalogue fourni (13 exercices).

Option `--ia` : conseil rédigé par l'API Claude, payante à l'usage. `--apercu` montre ce qui
serait envoyé, sans rien envoyer.
Accès requis : `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`

## Bip de départ

Le bip attendu est un son pur de 3 000 Hz : `evolyvision bip bip.wav` en crée un, après une
attente aléatoire de 4 à 6 s.

## Tests

    .venv/bin/pytest          # sur 2 processeurs, réglé dans pyproject.toml
    .venv/bin/ruff check .

## Livraison

- **CI** : style, tests et construction du paquet, à chaque PR et à chaque push sur `main`.
- **CD** : un tag `v0.1.0`, identique à la version de `pyproject.toml`, relance ces contrôles puis
  publie le paquet dans les Releases GitHub.
- **Image** : après une CI réussie sur `main`, l'image Docker est essayée puis publiée sur GHCR. La mise à
  jour du serveur se fait à la main.
