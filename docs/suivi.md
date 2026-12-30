# Suivi du projet

État au 26 décembre 2026. À lire en premier pour reprendre le travail ; le détail du produit est dans
[`cadrage.md`](cadrage.md), les commandes dans le [`README`](../README.md).

## Décisions prises

- Produit : mélange de CUJU et JuniStat, avec des mesures présentées comme les fiches JuniStat.
- Projet séparé d'EvolyFoot, dans son propre dépôt, mais intégrable : aucune dépendance de code.
- L'analyse vidéo est du calcul classique. L'IA ne sert qu'au conseil au coach, en option (`--ia`) ;
  par défaut, le conseil vient de règles gratuites, sur les 13 exercices.
- Premiers essais prévus avec des adultes. Le 25 décembre 2026, premières vidéos d'enfants (U8 et U10) fournies par
  l'utilisateur : accord des parents nécessaire, vidéos jamais dans Git.
- Dépôt public depuis le 25 décembre 2026. Ne jamais y ajouter de vidéo, d'image ni de résultat de
  joueur : `videos/` et `resultats/` restent exclus de Git.

## Fait

- Analyse du sprint de 15 m, fiche HTML, vidéo annotée, bip de départ, conseil au coach.
- Tests : 57 réussis en local. Sur 7 sprints de synthèse, erreur maximale de 0,023 s sur les temps
  à 10 m et 15 m.
- Première version de l'application web (`web/`, `evolyvision serveur`) : joueurs, envoi de la vidéo,
  pointage des plots, mesures, progression, conseil. Essayée dans Chromium, format téléphone, avec
  des sprints de synthèse.
- Application en ligne sur `vision.evolyfoot.com` depuis le 25 décembre 2026, avec un compte par éducateur.
  Parcours complet essayé à cette adresse avec un sprint de synthèse : 2,848 s mesurées pour 2,84 s.
- Stabilisation : l'image est recalée quand le téléphone bouge.
- Plots repérés automatiquement (`cones.py`) : couleur vive, posés sur le terrain, alignés, tous les 5 m. Sur les trois
  sprints réels, à 2 pixels près du pointage à la main. Pointage à la main gardé en secours.
- Vitesse maximale affichée en premier, en km/h, avec le temps à 15 m entre parenthèses.
- Catégories U8-U9 à U14-U15.
- Tutoriel Synthesia intégré à la page « Sprint 15 m » (version provisoire, avec logo).
- Tutoriel de l'aller-retour (Synthesia, 56 s, même présentateur et même voix), sur le site et dans l'application. Panneaux clairs
  ajoutés derrière les textes. Crédits Synthesia épuisés le 25 décembre 2026 : plus de retouche ni de nouvelle vidéo sans
  forfait payant.
- Application mobile (`mobile/`), première version : connexion par jeton, joueurs, caméra guidée (60 images/s, repères des
  4 plots, bip, arrêt automatique), envoi, plots, résultat. Parcours essayé dans Chromium avec un sprint de synthèse, sauf
  la caméra. Conçue pour être intégrée à EvolyFoot : `mobile/README.md`.
- Même rendu sur le site et l'application mobile (demande du 26 décembre 2026) : le site, affiché sur un téléphone, est le
  modèle. Couleurs, polices, ordre des cartes, textes et menu du bas sont repris dans `mobile/vision/theme.ts` et `ui.tsx` ;
  un changement d'apparence se fait des deux côtés. Propres au mobile : la caméra guidée. Propres au site : le bip de départ
  et la gestion des éducateurs.
- CI et CD écrites (`.github/workflows/`).
- Tutoriel vidéo « Filmer un sprint de 15 m » (53 s), brouillon non publié.

- Aller-retour avec ballon (`shuttle.py`), sur le site et dans l'application : temps total, demi-tour, temps à 10 m, vitesse.
  Sur 7 passages de synthèse, erreur maximale de 0,022 s. Chaque exercice a sa progression et son conseil.
- Passes contre un mur 30 s (`wall.py`), sur le site et dans l'application : ballons renvoyés par le mur. RF-DETR trouve le joueur
  et le ballon posé ; près du mur, le ballon est ensuite suivi par comparaison au décor. Essais sur vidéos fabriquées seulement :
  20 passes sur 20 en 30 s (flou, ombre, lumière qui change), 4 sur 4 avec un vrai ballon incrusté. Aucune vraie vidéo.
- Jonglage 30 s (`juggling.py`, `detection.py`), sur le site et dans l'application : touches et plus longue série. Le ballon est
  reconnu par RF-DETR nano, sur le serveur, 20 fois par seconde ; les touches sont les changements de trajectoire entre deux
  vols. Essai sur une vraie vidéo libre de droits (adulte, 14 s, 15 images/s, téléphone tenu à la main) : 19 touches sur 19
  quand le ballon est dans l'image, 18 avec un ballon de la taille prévue à 4 m, et 1 ou 2 en trop. Le pied utilisé n'est pas reconnu.
- Slalom avec ballon (`slalom.py`), sur le site et dans l'application : temps et plots déplacés. Tracé dans le cadrage, à faire
  valider par un éducateur. Pas encore de tutoriel vidéo.
- Calibrage au doigt sur la caméra mobile, gardé jusqu'à la fermeture de l'application, ou repères prédéfinis (demande de
  l'utilisateur). Vidéo déjà filmée : pointage à la main seulement si les plots ne sont pas reconnus, repris pour la suivante.
- Photo de profil de l'éducateur.
- Photo de fond sur connexion, création de compte et mot de passe oublié (`web/src/fond.jpg`, la même dans `mobile/vision/`) : une
  frappe de balle, sans visage, domaine public (CC0, https://www.rawpixel.com/image/6061909), marques floutées et teinte violette.
- Saut vertical (`jump.py`), premier des 4 tests physiques demandés, sur le site et dans l'application : hauteur de 3 sauts d'après
  le temps passé en l'air, sans plots. RF-DETR suit les pieds image par image ; genoux pliés, bras levés et ralenti sont signalés.
  Essais : 6 sauts d'une personne détourée, de 8 à 28 cm, à 60 images/s, écart de 0,3 cm au plus ; 2 vrais sauts d'adulte filmés à
  30 images/s (vidéo du domaine public), 1 à 3 cm d'écart avec la silhouette. Aucune vidéo d'enfant ni de téléphone.
  Il note le nouvel axe « Physique », au barème provisoire.
- Endurance (`endurance.py`, `navette.ts`), deuxième test physique : navettes de 20 m pour tout un groupe, sans vidéo. L'application joue les
  bips du test de Léger (8,5 km/h, puis 0,5 km/h de plus par minute), l'éducateur touche le joueur qui s'arrête, puis enregistre tout le groupe
  en une fois. À partir de U10-U11 seulement. Barème estimé, à revoir avec de vrais tests. Reste à essayer sur un vrai téléphone : le son sur
  une enceinte et l'écran qui reste allumé.
- Saut en longueur sans élan (`broad.py`), troisième test physique : 4 plots à 0, 1, 4 et 5 m, téléphone à 6 m ; longueur de 3 sauts, de la
  pointe des pieds au talon le plus en arrière. Les pieds sont ce qui diffère du sol vide, ombres écartées. Essais : sauts simulés, écart de
  3 cm au plus (biais, ombre, chaussures sombres, 30 images/s) ; montage d'une personne réelle avec des chaussures dessinées, 0,4 cm. Aucun
  vrai saut filmé trouvé : la précision réelle reste à vérifier au mètre ruban, sur 3 sauts. Barème estimé.
- Sprints répétés (`repeated.py`), quatrième test physique : 6 fois 15 m, aller puis retour, un départ toutes les 25 s ; 4 plots, téléphone
  à 16 m. Une seule vidéo d'environ 2 min 30 (180 s au plus ; les autres exercices restent à 60 s). Un premier passage rapide trouve les
  courses, puis chacune est mesurée comme un sprint ordinaire. Note : temps moyen 70 %, ralentissement entre les 2 premiers et les
  2 derniers 30 %. Essai simulé : 0,02 s d'écart. Reste à essayer sur une vraie série filmée. Barème estimé.
- Équipes : chaque joueur est dans une seule équipe, ou sans équipe. Le choix d'équipe suit l'accueil, les joueurs et le tournage.
- Création de compte par l'éducateur, avec un code d'invitation que l'administrateur crée, change ou retire dans « Gérer les
  éducateurs ». Rien ne s'enregistre avant la confirmation de l'adresse ; compte effacé après 7 jours sans confirmation.
- E-mails du compte par Brevo : confirmation d'adresse reçue pour de vrai le 25 décembre 2026.
- Résultat donné dès qu'il est calculé, vidéo annotée ensuite (720p, 30 images/s). File d'attente (`jobs.py`) : toutes les mesures
  passent avant les vidéos annotées. La vidéo d'origine est effacée une fois la vidéo annotée prête, ou au redémarrage.
- Confiance de chaque résultat : « sûr », « à vérifier », « à refaire » (`advice.confidence`). « Sûr » veut dire que rien n'a gêné
  la lecture, pas que la précision est prouvée. Jonglage : alerte si le ballon est vu moins de 70 % du temps, seuil réglé sur des
  vidéos simulées.
- Envoi et analyse suivis pendant la navigation (`suivi.tsx`, web et mobile), avec un message à la fin : vert, gris, orange ou rouge
  selon le résultat. L'application doit rester ouverte pendant l'envoi.
- Français, anglais, espagnol et allemand : site, application, réponses du serveur, conseils, e-mails et page de confidentialité.
  Le texte français sert de clé (`textes.json`) ; `tests/test_langue.py` refuse un texte sans traduction. Traductions non relues par
  des personnes dont c'est la langue. Tutoriels vidéo en français seulement.
- Notes sur 100 (`scores.py`), sur le site et dans l'application : toile de huit axes, note globale, période précédente, axe à
  travailler, courbe et saisons. Barème provisoire, voir le cadrage. La toile reste affichée, vide et expliquée, tant qu'aucun test
  ne compte. Comptent : les tests « sûrs », et les tests « à vérifier » que l'éducateur valide après avoir vu la vidéo annotée
  (décision de l'utilisateur, 26 décembre 2026). Jamais les tests « à refaire ».
- Slalom passé en aller-retour. Sur 7 passages de synthèse, erreur maximale de 0,06 s.
- Tir (`shot.py`), 7e axe : 3 exercices de 3 tirs. Sur 15 tirs de synthèse (ballon flou, air, rebonds, joueur devant), arrivée à
  13 cm près et vitesse à 6 % près ; aucun vrai tir analysé.
- Parcours complet (`circuit.py`), noté entièrement par l'application, passe et tir compris (décision de l'utilisateur, 26 décembre
  2026). Quatre scènes de synthèse : passe et points du tir justes, total à 0,1 s près, limite entre sprint et slalom à 0,2 s
  près ; aucune vraie vidéo analysée. Sa note reste à côté de la toile.
- Revue de sécurité et d'ergonomie, corrections du 26 décembre 2026. Vidéos des tests sans résultat effacées toutes les heures
  passé 24 h, versions du serveur figées avec leurs empreintes, envoi refusé sous 10 Go libres (disque partagé). Fiche du joueur en
  trois onglets (profil, évolution, tests), tests « à refaire » et « à vérifier » signalés dans toutes les listes, choix de la vidéo
  en haut de l'écran de tournage, textes des schémas agrandis. Contrôlé dans un navigateur, pas sur un vrai téléphone.
- Onglet « Exercices », sur le site et dans l'application : liste, détail (ce que l'exercice montre, mesures, tutoriel, schéma,
  consignes), puis « Tester un joueur ». Il remplace l'onglet « Filmer » (choix de l'utilisateur, 26 décembre 2026).
- Tests limités à deux processeurs sur le serveur de développement (demande de l'utilisateur, 26 décembre 2026).

## Pas encore vérifié

- Aller-retour et slalom sur une vraie vidéo : aucune n'a encore été filmée.
- Calibrage au doigt sur un vrai téléphone : essayé dans un navigateur seulement, l'alignement avec la vidéo reste à voir.
- Précision sur de vraies vidéos. Sur trois sprints réels tenus à la main à 30 images/s, un seul est mesurable (10 m en
  2,42 s, 15 m en 3,24 s, passages conformes à l'image). Les autres sont refusés : départ coupé, et second enfant sur
  le parcours. Reste à comparer avec un chronométrage indépendant.
- Conseil par l'API Claude : aucun appel réel, faute d'accès configuré.
- CD : jamais exécutée, aucun tag publié. L'état de la CI se lit dans l'onglet Actions du dépôt.
- Application mobile sur un vrai téléphone : cadence réelle, son du bip pendant l'enregistrement et sa portée jusqu'au
  joueur (environ 16 m), position des repères, envoi, affichage des images et vidéos protégées.
- Application web sur un vrai téléphone (iPhone, Android), en particulier l'envoi d'une vidéo à 60 images/s.
- Tutoriel : son, synchronisation des lèvres et foulée du coureur. Seules des images ont été contrôlées.

## À faire

- Notes sur 100 : remplacer le barème provisoire par des repères tirés de vrais tests, et faire valider les estimations par un
  éducateur. Pas encore possible : changer la catégorie d'un joueur d'une saison à l'autre.
- Tir : vraie vidéo de 5 à 10 tirs (protocole du cadrage) pour vérifier la reconnaissance du ballon devant un vrai filet.
- Parcours complet : une vraie vidéo filmée selon le protocole du cadrage, puis barème et pénalités à valider par un éducateur.
- Matchs, par étapes : courtes séquences avec un joueur suivi et les 4 coins du terrain marqués, puis match entier (carte graphique
  louée, payante : à décider). Il faut 5 min d'un vrai match filmé de haut, téléphone fixe.

1. Filmer 2 ou 3 sprints d'adultes selon le protocole du cadrage et les déposer dans `videos/`
   (dossier exclu de Git), puis lire la position des plots et lancer l'analyse.
2. Regarder le tutoriel et regrouper les corrections. Titre de la course déjà remplacé par
   « À fond, freinez après le dernier plot ».
3. Faire relire par un éducateur les étiquettes `travaille` de `src/evolyvision/exercices.json`,
   attribuées par Claude, et écrire des exercices propres aux U14-U15 : cette catégorie reprend pour
   l'instant ceux des U12-U13, et le conseil le signale au coach. Les U8-U9 partagent ceux des U10-U11 (choix de
   l'utilisateur).
4. Filmer un slalom réel, et comparer le temps et les plots déplacés à une lecture à la main.
   Filmer aussi un jonglage (téléphone à 4 m) et des passes contre un mur (à 6 m), 30 s à 60 images/s, et comparer à un compte à l'œil.
   Tutoriels : textes prêts pour le slalom ([`tutoriel-slalom.md`](tutoriel-slalom.md)), le jonglage, les passes, le tir et le parcours
   complet ([`tutoriels.md`](tutoriels.md)). À envoyer à Synthesia après un essai de chaque exercice sur le terrain ; crédits épuisés.
5. Adresse `vision` inscrite dans le Caddy commun : fait le 26 décembre 2026, vérifié après un redémarrage.
6. Sauvegarde de chaque nuit, gardée 14 jours sur le serveur, avec restauration ([`mise-en-ligne.md`](mise-en-ligne.md)). Reste à
   envoyer une copie chez un autre hébergeur, avant d'ouvrir à de vrais clubs.
7. Ouvrir l'application mobile aux testeurs. Fait le 25 décembre 2026 : application créée dans App Store Connect et dans
   Google Play, identifiant, profil, secrets, droits d'envoi limités aux tests. Premier envoi
   reçu des deux côtés, politique de confidentialité (`/confidentialite/`) déclarée dans les deux consoles.
8. Tester « Mot de passe oublié » avec un vrai e-mail (la confirmation d'adresse fonctionne).
9. Voir la charte violette et les onglets de l'application mobile sur un vrai téléphone.

## Plus tard

- Avant une sortie publique : suppression de son propre compte dans l'application, qu'Apple et Google exigent dès qu'on peut
  y créer un compte.
- Filmer un match, demandé par l'utilisateur : annoncé « Bientôt » dans l'onglet « Exercices ». Tout reste à construire :
  suivre plusieurs joueurs et le ballon, sans plots pour mesurer les distances.
- Une vidéo tutoriel par exercice d'évaluation, sur le modèle de celle du sprint de 15 m : un coureur
  ou joueur adulte réaliste, et les règles de tournage à l'écran. À faire une fois le protocole de
  l'exercice fixé et essayé sur le terrain.
- Tutoriel du sprint, course réaliste : montrer un vrai sprint, plot 15 m franchi à fond, puis
  freinage. Deux séquences générées par IA étaient trop lentes (la seconde à environ 3,3 m/s, sans
  atteindre 15 m). Piste : filmer un adulte sur le terrain. En attendant, le montage garde la
  première séquence, où la scène se termine quand le coureur est au plot 10 m.
- Retirer des deux tutoriels la mention « Made with Synthesia » (pastille en bas à droite et écran de fin), et rien d'autre :
  consigne de l'utilisateur. Le forfait gratuit l'impose : réexporter la même vidéo avec un forfait qui l'enlève.
