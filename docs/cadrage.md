# EvolyFoot Vision : cadrage (nom provisoire)

Version du 24 décembre 2026. Les seuils et choix marqués « à valider » sont des propositions.

## Promesse

Filmer quelques exercices au téléphone, obtenir des mesures fiables avant la fin de la séance,
et savoir quoi travailler ensuite.

## Un projet autonome, intégrable

- Il fonctionne seul : son code, ses commandes et ses résultats ne dépendent pas d'EvolyFoot.
- Il s'intègre par des fichiers simples : `mesures.json` et `conseil.json` en sortie, catalogue
  d'exercices JSON en entrée. Une API viendra quand une application en aura besoin.
- EvolyFoot est la première intégration envisagée, pas une condition pour avancer. Le catalogue
  fourni est une copie de 13 de ses exercices, remplaçable avec `--exercices`.

## Ce qu'on reprend

| De JuniStat | De CUJU | Ce qu'on ajoute |
|---|---|---|
| L'éducateur filme son groupe | Le joueur se filme seul, guidé par l'app | Résultat pendant la séance (JuniStat annonce un jour, parfois cinq) |
| Téléphone, trépied, plots | Batterie courte et identique pour tous | Vidéo annotée qui montre comment la mesure est obtenue |
| Mesures détaillées, historique | Classements, défis, tournois | Conseil et exercices proposés après la mesure |
| Accès des parents | Visibilité auprès des clubs | Indice de confiance, et refus d'une vidéo mal filmée |

## Deux modes, un seul moteur d'analyse

- **Mode Coach (V1)** : le groupe passe à tour de rôle, le coach choisit le joueur avant chaque
  passage. Aucune reconnaissance faciale n'est nécessaire.
- **Mode Joueur (V2)** : défis à la maison, avec l'accord d'un parent. Résultats marqués
  « non supervisés » et jamais mélangés aux tests du coach.

## Exercices de la V1

| Exercice | Mesures | Aspect EvolyFoot | Difficulté |
|---|---|---|---|
| Sprint 15 m | Temps à 10 m et 15 m, vitesse maximale, vitesse de départ, réaction | Vitesse | Faible |
| Slalom avec ballon | Temps, plots touchés, nombre de touches | Technique | Moyenne |
| Aller-retour avec ballon | Temps total, durée du demi-tour | Technique | Moyenne |
| Jonglage 30 s | Touches, série maximale, pied utilisé | Technique | Moyenne |
| Passes contre un mur 30 s | Passes réussies, pied utilisé | Passe | Élevée |

Prototype : **sprint 15 m et slalom seulement**. Puissance instantanée du tir écartée : ballon trop flou
sur un téléphone courant. Tir ajouté ensuite (demande de l'utilisateur, 26 décembre 2026) : précision et vitesse **moyenne**. Tactique et mental ne se mesurent pas avec des ateliers.

## Mesures et fiche de résultats

Présentation inspirée de JuniStat : une carte par famille, puis chaque mesure avec sa valeur
réelle. La barre arrive en V1, la note sur 100 est arrivée ensuite (voir plus bas).

| Famille | Mesure | Unité | Exercice | Étape |
|---|---|---|---|---|
| Vitesse | Temps à 10 m, temps à 15 m | s | Sprint 15 m | Prototype |
| Vitesse | Vitesse maximale | m/s | Sprint 15 m | Prototype |
| Vitesse | Vitesse de départ (moyenne sur 0-5 m, à valider) | m/s | Sprint 15 m | Prototype |
| Agilité | Réaction | s | Sprint 15 m | Prototype |
| Conduite | Temps du slalom | s | Slalom | Prototype |
| Conduite | Plots déplacés | nombre | Slalom | Prototype |
| Conduite | Touches | nombre | Slalom | Plus tard |
| Conduite | Répartition des touches pied droit / gauche | % | Slalom | V1 |
| Conduite | Temps total de l'aller-retour | s | Aller-retour | V1 |
| Agilité | Changement de direction (demi-tour) | s | Aller-retour | V1 |
| Technique | Touches, série maximale, par pied | nombre | Jonglage | V1 |
| Passe | Passes réussies, par pied | nombre | Mur | V1 |
| Vitesse | Fréquence des appuis | appuis en 10 s | Échelle de rythme | Plus tard |
| Agilité | Coordination, équilibre | à définir | Échelle, saut | Plus tard |

**Lien avec les aspects EvolyFoot** : Vitesse -> Vitesse ; Conduite et Technique -> Technique ;
Passe -> Passe. Agilité n'a pas d'équivalent et reste affichée seule. Tir -> Tir, pour la précision. Physique, tactique
et mental restent évalués par le coach.

**Notes sur 100** (décision de l'utilisateur, 26 décembre 2026) : six axes mesurés par la vidéo, vitesse, accélération, agilité,
conduite, technique et passe ; puis un septième, le tir, et un huitième, le physique. Calcul et barème dans `src/evolyvision/scores.py`.
- Barème provisoire par catégorie. Vitesse et accélération des U12-U13 : 50 et 90 sont les 10 % les plus lents et les plus
  rapides des jeunes talents allemands U12 (DFB, printemps 2015, à 10 m et 20 m). Autres âges et exercices avec ballon :
  estimations de Claude. Chronométrage différent (cellules au DFB, premier mouvement ici) : nos temps sont sans doute plus longs.
- Seuls les tests « sûrs » comptent. Le meilleur passage d'une même période de 28 jours fait la note.
- Un axe non testé reste vide, jamais 0. Note globale : moyenne, à partir de 4 axes. Saisons d'août à juillet.
- À remplacer par nos propres repères quand l'échantillon suffit (au moins 100 joueurs par âge, à valider).
  Les valeurs des visuels JuniStat ne servent pas de barème.

## Protocole de tournage (à valider sur le terrain)

- Téléphone horizontal sur trépied, fixe, de côté, tout le parcours visible.
- 1080p à 60 images/s : une image toutes les 17 ms environ.
- Un seul joueur dans la zone, ballon contrasté, deux passages par joueur.
- Sprint : quatre plots alignés à 0, 5, 10 et 15 m, mesurés au mètre ruban, pour convertir les
  pixels en mètres. Couleur vive qui tranche avec le sol (orange sur gazon), pas de plot blanc ni vert. Au moins 3 m
  filmés après l'arrivée.
- Le joueur court sur la ligne des plots, à 25 cm au plus. Sur nos essais de synthèse (caméra à
  14 m), un décalage de 50 cm fausse le temps à 15 m de 0,05 s, et de 1 m de 0,10 s.
- Joueur immobile au moins 2 s avant le départ ; aucune autre personne sur le parcours.
- Aller-retour avec ballon : mêmes quatre plots que le sprint, 3 m filmés avant le plot de départ. Départ immobile au plot
  0, ballon au pied ; contourner le plot 15 m ; franchir le plot 0 sans ralentir. Temps total du premier mouvement au
  retour à 0 m. Demi-tour : du plot 10 m à l'aller au plot 10 m au retour, comme dans le test « 505 » (à valider par un éducateur).
  Le ballon n'est pas suivi : le coach refait le passage s'il s'échappe.
- Plots posés sur la caméra du téléphone, au choix : repères prédéfinis, ou quatre croix placées au doigt une fois par séance.
  Le repérage automatique affine ces croix ; s'il trouve les plots ailleurs, le test est « à vérifier ».
- Passes contre un mur : sans plots. Ligne à 3 m du mur, mesurée au mètre ruban ; téléphone de côté à 6 m, mur d'un côté de
  l'image et joueur de l'autre. Ballon posé et immobile 2 s sur la ligne : il donne l'échelle et la place du mur. 30 s comptées
  depuis la première passe. Une passe compte quand le mur la renvoie ; la distance du joueur pendant le test n'est pas contrôlée.
  Distance de 3 m à valider par un éducateur ; le pied utilisé n'est pas encore reconnu.
- Tir : trois exercices de 3 tirs, pied fort, pied faible, après 5 m de conduite. Téléphone 5 m derrière la ligne de tir, 3 m sur le
  côté (plus près de l'axe, le joueur cache le ballon) et 1,5 m de haut. Les 4 coins du but et une marque au sol face au milieu du
  but se placent à la main. But de foot à 8 (6 × 2,1 m) à 8, 10 et 12 m en U8-U9, U10-U11 et U12-U13 ; but de foot à 11
  (7,32 × 2,44 m) à 16 m en U14-U15. Distances et points par zone à valider par un éducateur. Une mauvaise distance de tir ne se
  voit presque pas à l'analyse ; un but d'une autre taille, oui. Note : précision 70 %, vitesse 30 %, barème estimé.
- Parcours complet : un téléphone 12 m derrière la marque de tir, 3 m à gauche, à 1,7 m de haut au moins (2,5 m : profondeur presque
  deux fois plus précise). Slalom de 5 plots tous les 2 m, 2 m derrière la marque, centré sur le but ; porte de 1,5 m, 6 m devant
  le premier plot. Sprint sans ballon côté but, slalom retour avec ballon, passe dans la porte, tir d'un second ballon. Chrono du
  premier mouvement à la frappe du tir ; +1 s par plot déplacé, +2 s si la passe manque la porte, +1 s par point de tir manquant
  sur 3. Neuf repères placés à la main. Barème estimé.
- Jonglage : sans plots. Téléphone à 4 m, à hauteur de hanche, joueur de profil et visible en entier, 1 m libre autour.
  Ballon lâché des mains au bip ; 30 s comptées depuis la première touche. Ballon tombé : repris à la main, la série repart
  de zéro. Toute touche compte (pied, cuisse, tête) ; le pied utilisé n'est pas encore reconnu.
- Slalom : cinq plots tous les 2 m (0 à 8 m), aller-retour (demande de l'utilisateur, 26 décembre 2026), téléphone à 14 m face au plot
  du milieu, 3 m filmés avant le premier plot. Départ immobile 2 s, 1 m avant le premier plot, toujours du même côté ; passer d'un
  côté puis de l'autre, contourner le dernier plot, revenir en slalomant et dépasser le premier sans ralentir. Temps du premier
  mouvement au retour au premier plot, à 0,15 s près car le joueur passe à côté de la ligne. Un plot qui n'est plus à sa place après
  le passage compte comme déplacé. Touches et plots sautés ne sont pas détectés. Un ancien test en aller simple n'est jamais comparé.
- Départ du sprint au bip, émis près du téléphone et enregistré dans la vidéo. Le chrono part au premier mouvement ; la réaction
  (du bip au premier mouvement) est affichée à part.

## Affichage des résultats

1. Progression du joueur par rapport à lui-même : toujours en premier.
2. Position dans son groupe : visible du coach seulement par défaut.
3. Comparaison par âge : seulement quand nous aurons assez de données propres. Calculée dans
   EvolyFoot, seul à connaître l'âge du joueur.
4. Classement entre clubs et visibilité recruteurs : V3, sur accord explicite, hors U10-U13
   par défaut.

Pas de « score de talent » : aucune donnée ne permet aujourd'hui de le justifier.
Les mesures ne remplacent pas la note 0-10 du coach (`PlayerEvaluationRecord`) ; elles
s'affichent à côté, dans un type d'enregistrement distinct.

## Architecture

    Téléphone -> API -> file d'attente -> analyse Python -> mesures + vidéo annotée -> application

- **Sprint** : OpenCV seul. Caméra fixe et joueur unique permettent de le repérer par différence
  avec le décor. Plots repérés par leur couleur, leur alignement et leur
  espacement ; pointage à la main en secours.
- **Slalom et suite** : RF-DETR (joueur, ballon, plots), estimation de pose si nécessaire.
  Licence de chaque modèle et jeu de données vérifiée avant usage ; pas de YOLO sous AGPL.
- **Prototype** : simple commande qui prend une vidéo et rend un JSON et une vidéo annotée.
- **Application (première version)** : pages web React pour téléphone, API FastAPI et base SQLite, sur
  une seule machine. Sprint et aller-retour avec ballon. Un compte par éducateur, qui ne voit que ses joueurs.
- **Machine** : le VPS (4 cœurs, sans GPU) sert aux essais ; temps de calcul à mesurer.
- **Application hôte (EvolyFoot ou autre)** : échange par API avec un identifiant opaque. L'éducateur peut importer son
  équipe d'EvolyFoot Coach avec un code à usage unique : prénom, nom, poste, numéro et pied fort, à sa demande. Jamais
  de photo, de date de naissance ni de contact.

## Conseil au coach

- Le code calcule les écarts entre deux tests. Sous la précision de la mesure : « stable ».
- Par défaut, des règles choisissent une priorité et un ou deux exercices : gratuit, sans réseau,
  relisible par un éducateur (`advice.py`).
- Chaque exercice du catalogue porte les qualités qu'il travaille (départ, vitesse, réaction,
  appuis, freinage, ballon). Classement proposé, **à valider par un éducateur**.
- Les exercices déjà proposés passent après les autres : les 13 finissent par servir.
- Aucun exercice U10-U11 ne travaille la réaction : on ajoute un départ au signal.
- En option, une IA de texte (API Claude) rédige le conseil à partir des seuls chiffres, de la
  catégorie et du catalogue. Une IA locale pourra la remplacer si le besoin apparaît.
- Sans référence par âge, on ne juge pas le niveau : on parle d'évolution.
- Un sprint « à vérifier » ne donne pas de conseil. Une réponse de l'IA citant un nombre
  décimal absent des mesures est rejetée. Le coach valide toujours.
- Avant tout usage réel de l'option IA : informer les familles et vérifier le cadre du sous-traitant (le modèle
  utilisé impose une conservation des données de 30 jours).

## Mineurs et données personnelles

- Prototype : adultes volontaires uniquement.
- Avant le premier mineur : avis juridique, analyse d'impact, accord parental enregistré.
- Vidéo brute supprimée après analyse par défaut ; suppression complète à la demande.
- Aucune réutilisation pour entraîner un modèle sans accord séparé.

## Critères de réussite du prototype (à valider)

| Critère | Seuil |
|---|---|
| Écart moyen sur les temps à 10 m et 15 m, contre lecture manuelle image par image | 0,05 s au plus |
| Écart moyen sur la réaction, même référence | 0,05 s au plus |
| Écart moyen sur la vitesse de départ, même référence | 5 % au plus |
| Écart moyen sur la vitesse maximale, contre un radar ou des cellules | 5 % au plus |
| Écart moyen sur les touches du slalom, comptées à la main | 1 au plus |
| Écart moyen sur le temps du slalom, contre lecture manuelle image par image | 0,15 s au plus |
| Vidéos conformes analysées sans correction | 90 % |
| Résultat après un passage | moins de 60 s |
| Groupe de 12 joueurs, 2 exercices | moins de 30 min |

Base de test : au moins 5 adultes, 2 exercices, 4 passages chacun, soit 40 vidéos.
Sans radar ni cellules, la vitesse maximale est affichée comme « estimation ».
Une mesure secondaire trop imprécise est retirée de la fiche. Si les temps du sprint ou du slalom
n'atteignent pas la précision voulue après correction du protocole, on s'arrête et on étudie un partenariat avec JuniStat.

## Étapes

1. Tourner 2 ou 3 sprints d'essai et construire l'analyse du sprint, avec la fiche « Vitesse ».
2. Fixer le tracé du slalom, construire son analyse, puis tourner les 40 vidéos et mesurer
   les écarts.
3. Décider : continuer, corriger le protocole ou arrêter.
4. Mode Coach autonome, avec les cinq exercices ; intégration à EvolyFoot quand il est stable.
5. Mode Joueur et défis, puis visibilité auprès des clubs.

## Sources

- https://junistat.com/clubs/ et https://junistat.com/faq/
- https://cuju.pro/
- https://roboflow.com/model-licenses
