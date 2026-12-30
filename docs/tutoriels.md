# Tutoriels vidéo : textes

Faits avec Synthesia le 30 décembre 2026. Le slalom a son texte dans [`tutoriel-slalom.md`](tutoriel-slalom.md).
Pour refaire une vidéo : la **consigne commune** suivie de **son épisode**, avec `web/public/tutoriel-slalom.mp4` comme modèle, puis
`web/public/<fichier>.mp4` et `.jpg` (960x540, 15 images/s). Le tutoriel du tir sert aux trois exercices de tir. Aucune mention de
l'outil à l'image.

| Épisode | Fichier | Durée visée |
|---|---|---|
| Jonglage 30 s | `tutoriel-jonglage` | 60 s |
| Passes contre un mur 30 s | `tutoriel-passes` | 60 s |
| Tir au but | `tutoriel-tir` | 70 s |
| Parcours complet | `tutoriel-parcours` | 90 s |
| Saut vertical | `tutoriel-saut` | 60 s |
| Saut en longueur sans élan | `tutoriel-saut-longueur` | 65 s |
| Sprints répétés | `tutoriel-sprints` | 65 s |
| Endurance, navette 20 m | `tutoriel-endurance` | 65 s |

## Sous-titres

Dans `web/public/tutoriels/<épisode>/` : `fr`, `en`, `es`, `de` en `.vtt`, à corriger à la main au besoin. Le site les ajoute à
`tutoriel-<épisode>.mp4` ; l'application mobile lit `master.m3u8`, qui réunit la même vidéo découpée (`video.mp4`) et les sous-titres.
La langue est celle de l'application, donc celle du navigateur ou du téléphone sans autre choix. En français, ils sont coupés au départ.
Une vidéo refaite demande de refaire le calage et `video.mp4` (ffmpeg, `-c copy -f hls -hls_segment_type fmp4 -hls_flags single_file`).

## Consigne commune

Nouvel épisode d'une série de tutoriels en français (France), 16:9, pour des éducateurs de football amateur. Reprendre à l'identique
la vidéo jointe : même présentateur, même intro et même conclusion, même fond, même voix (Guillaume), même musique, mêmes polices,
couleurs et schémas.

Présentateur dans la première et la dernière scène seulement ; les autres sont des schémas animés, sans séquence générée. Le joueur est
une silhouette d'adulte. Aucun enfant, aucune marque, ni carton de fin ni générique. **Tout texte posé sur le terrain, le mur ou les
arbres est sur un panneau clair : jamais de texte noir sur fond sombre.**

Le texte de la voix est exact, à ne pas reformuler. Les distances, les côtés (gauche, droite), l'ordre des étapes et le sens du trajet
doivent être exacts : c'est un protocole de mesure.

## Jonglage 30 s

Titre : « Filmer un jonglage de 30 secondes ».

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment filmer trente secondes de jonglage, avec un simple téléphone. »
2. Vue de côté, téléphone sur trépied à hauteur de hanche, flèche marquée 4 m jusqu'au joueur vu de profil : « Posez le téléphone sur un
   trépied, à l'horizontale, à quatre mètres du joueur et à hauteur de hanche. Le joueur se place de profil. Pas besoin de plots. »
3. Écran de téléphone, joueur en entier, « 1 m » au-dessus de la tête et de chaque côté, 1080p et 60 images/s : « Filmez en mille
   quatre-vingts p, à soixante images par seconde. Le joueur est visible en entier, avec un mètre libre au-dessus de sa tête et de chaque côté. »
4. Silhouette immobile, ballon dans les mains ; bip, le ballon tombe vers le pied, un chronomètre de 30 s démarre à la première touche :
   « Lancez l'enregistrement, puis le bip. Le joueur lâche le ballon et jongle. Les trente secondes partent de la première touche. »
5. Le ballon tombe, le joueur le reprend à la main ; compteurs « Touches » qui continue et « Série » qui revient à 0 : « Si le ballon
   tombe, il le reprend à la main et continue. Le total des touches est gardé, seule la série repart de zéro. »
6. Ballon sous une ligne pointillée à hauteur de tête, joueur sur place : « Il garde le ballon sous la hauteur de sa tête, et reste
   toujours à la même distance du téléphone. »
7. Présentateur, trois points : « Joueur en entier », « Téléphone fixe », « Ballon sous la tête » : « Un joueur, un ballon, un
   téléphone qui ne bouge pas. C'est prêt ! »

## Passes contre un mur 30 s

Titre : « Filmer des passes contre un mur ».

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment filmer trente secondes de passes contre un mur, avec un simple téléphone. »
2. Vue de dessus, mur, ligne au sol parallèle au mur, flèche marquée 3 m : « Tracez une ligne au sol à trois mètres du mur. Mesurez avec un
   mètre ruban : cette distance sert à l'analyse. »
3. Vue de dessus, téléphone sur trépied de côté, face au milieu entre la ligne et le mur, flèche marquée 6 m ; il regarde
   parallèlement au mur : « Posez le téléphone sur un trépied, à l'horizontale, sur le côté, à six mètres, face au milieu entre le
   joueur et le mur. »
4. Écran de téléphone, mur d'un côté, joueur en entier de l'autre, 1080p et 60 images/s : « Filmez en mille quatre-vingts p, à soixante
   images par seconde. On voit le mur d'un côté, et le joueur en entier de l'autre. »
5. Ballon posé sur la ligne, joueur derrière, compteur « 2 s immobile », puis bip : « Le ballon est posé sur la ligne, immobile pendant deux
   secondes, le joueur juste derrière. Lancez l'enregistrement, puis le bip. »
6. Passes au sol, rebonds, compteur « Passes » qui augmente à chaque rebond sur le mur, pieds derrière la ligne : « Il enchaîne les
   passes au sol, avec ou sans contrôle, en restant derrière la ligne. Les trente secondes partent de la première passe. »
7. Présentateur, trois points : « Ligne à 3 m », « Un seul ballon », « Derrière la ligne » : « Un seul ballon dans l'image, et si le joueur
   dépasse la ligne, on recommence. C'est prêt ! »

## Tir au but

Titre : « Filmer des tirs au but ». Un seul tutoriel pour les trois exercices : pied fort, pied faible, après conduite.

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment filmer trois tirs au but, avec un simple téléphone. »
2. Vue de dessus, but sans gardien et ligne de tir ; tableau « U8-U9 : 8 m, U10-U11 : 10 m, U12-U13 : 12 m, but à 8 » et « U14-U15 : 16 m, but
   à 11 » : « Mesurez la distance de tir selon la catégorie : huit mètres en U8 U9, dix en U10 U11, douze en U12 U13, et seize en U14
   U15, avec un grand but. »
3. Vue de dessus, plot plat sur la ligne, face au milieu du but ; trois ballons sur la ligne, écart « 50 cm » : « Posez un plot plat sur
   la ligne, face au milieu du but. Il reste en place. Puis alignez trois ballons sur la ligne, à cinquante centimètres l'un de l'autre. »
4. Vue de dessus, téléphone derrière la ligne : flèches « 5 m derrière » et « 3 m sur le côté », hauteur « 1,5 m » : « Placez le téléphone
   cinq mètres derrière la ligne de tir, trois mètres sur le côté, à un mètre cinquante de haut. »
5. Écran de téléphone, but entier avec « 2 m » de chaque côté, 1080p et 60 images/s : « Filmez en mille quatre-vingts p, à soixante images
   par seconde. Le but entier est visible, avec deux mètres de chaque côté, et sans gardien. »
6. Bip, trois tirs l'un après l'autre, « 3 s » entre deux ; puis variante « Après conduite », départ 5 m derrière la ligne, tir avant de
   la franchir, « 3 passages » : « Après le bip, le joueur attend deux secondes, puis tire les trois ballons, en laissant trois
   secondes entre chaque. Pour le tir après conduite, il part cinq mètres derrière la ligne, et tire avant de la dépasser. »
7. But vu de face en zones : centre « 1 », côtés « 2 », près des poteaux « 3 », dehors « 0 » : « Un point au centre, deux sur un côté, trois
   près d'un poteau. »
8. Présentateur, trois points : « Distance mesurée », « But entier visible », « Téléphone fixe » : « Une distance juste, un but bien
   visible, un téléphone qui ne bouge pas. C'est prêt ! »

## Parcours complet

Titre : « Filmer le parcours complet ». Toutes les vues de dessus gardent la même orientation : **but en haut, téléphone en bas**, gauche et
droite vues du téléphone. Plan, en mètres depuis la marque de tir (x vers la droite, y vers le but), pour les U10-U11 :

| Élément | x | y |
|---|---|---|
| Milieu du but (6 m de large) | 0 | 10 (8 en U8-U9, 12 en U12-U13, 16 en U14-U15) |
| Marque de tir, avec un ballon | 0 | 0 |
| Plots du slalom, du premier au dernier | -4, -2, 0, 2, 4 | -2 |
| Départ du joueur | -5 | -2 |
| Premier ballon | juste à droite du dernier plot | -2 |
| Porte de passe : 2 plots écartés de 1,5 m | juste à gauche du premier plot | 4 |
| Téléphone | -3 | -12 |

1. Présentateur, titre à l'écran : « Bonjour coach ! Sprint, slalom, passe et tir : voici comment filmer le parcours complet, avec un seul téléphone. »
2. Vue de dessus, but, puis marque de tir et sa distance selon la catégorie : « Commencez par la marque de tir, face au milieu du but :
   huit mètres en U8 U9, dix en U10 U11, douze en U12 U13, seize en U14 U15. »
3. Les cinq plots apparaissent de gauche à droite, « 2 m » entre deux plots et « 2 m » jusqu'à la marque : « Deux mètres derrière la marque,
   alignez cinq plots, un tous les deux mètres, centrés sur le but. Le premier est à gauche. »
4. La porte apparaît, « 6 m » et « 1,5 m », puis les deux ballons : « Six mètres devant le premier plot, juste à sa gauche, placez une
   porte d'un mètre cinquante. Posez un ballon à droite du dernier plot, et un autre sur la marque de tir. »
5. Le téléphone apparaît, « 12 m derrière la marque », « 3 m à gauche », « 1,7 m de haut au moins » ; puis écran de téléphone où tout est
   visible, 1080p et 60 images/s : « Placez le téléphone douze mètres derrière la marque de tir, trois mètres à gauche, le plus haut possible.
   Filmez en mille quatre-vingts p, à soixante images par seconde. Le but, les plots et la porte sont tous visibles. »
6. Joueur 1 m à gauche du premier plot, « 2 s immobile », bip ; il longe les plots **côté but**, sans ballon, vers la droite : « Le
   joueur attend immobile, un mètre à gauche du premier plot. Au bip, il sprinte sans ballon le long des plots, côté but. »
7. Il contourne le dernier plot, prend le ballon et revient en slalom vers la gauche : « Il contourne le dernier plot, prend le ballon, et
   revient en slalom. »
8. Passe au sol dans la porte, puis course vers la marque et tir du second ballon ; le chronomètre s'arrête à la frappe : « Il passe au
   sol dans la porte, puis court tirer le second ballon. Le chrono s'arrête à la frappe. »
9. Trois lignes : « Plot déplacé : +1 s », « Porte manquée : +2 s », « Point de tir manquant : +1 s » : « Chaque erreur ajoute du temps : une
   seconde par plot déplacé, deux si la passe manque la porte, et une par point de tir manquant, sur trois. »
10. Présentateur, trois points : « Distances mesurées », « Tout est visible », « Téléphone fixe » : « Mesurez bien, vérifiez que tout est dans
   l'image, et ne touchez plus au téléphone. C'est prêt ! »

## Saut vertical

Titre : « Filmer un saut vertical ».

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment filmer un saut vertical, avec un simple téléphone. »
2. Vue de côté, silhouette qui trottine puis fait de petits bonds, « Échauffement » : « Commencez par un échauffement : quelques courses et
   petits bonds. Si le joueur a mal, on arrête. »
3. Vue de côté, téléphone sur trépied à hauteur de hanche, flèche marquée 4 m jusqu'au joueur de profil : « Posez le téléphone sur un trépied,
   à l'horizontale, à quatre mètres du joueur et à hauteur de hanche. Le joueur se place de profil. »
4. Écran de téléphone, joueur en entier, « 1 m » au-dessus de la tête, pieds et sol visibles, 1080p et 60 images/s, « Pas de ralenti » :
   « Filmez en mille quatre-vingts p, à soixante images par seconde, jamais au ralenti. On voit ses pieds, le sol, et un mètre au-dessus de sa tête. »
5. Silhouette de profil, mains sur les hanches, « 2 s immobile », bip, genoux pliés puis saut sur place : « Mains sur les hanches du début à la
   fin. Après le bip, il plie les genoux, puis saute le plus haut possible, sur place. »
6. Silhouette en l'air jambes tendues, réception sur la pointe des pieds ; « 3 sauts », « 3 s immobile » entre deux : « Jambes tendues en l'air,
   il retombe sur la pointe des pieds. Il fait trois sauts, avec trois secondes immobile entre chacun. Le meilleur compte. »
7. Présentateur, trois points : « Mains sur les hanches », « Jambes tendues », « Téléphone fixe » : « Mains sur les hanches, jambes tendues, et
   un téléphone qui ne bouge pas. C'est prêt ! »

## Saut en longueur sans élan

Titre : « Filmer un saut en longueur ».

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment filmer un saut en longueur sans élan, avec un simple téléphone. »
2. Vue de côté, quatre plots alignés aux positions 0 m, 1 m, 4 m, 5 m (**écarts inégaux : 1 m, 3 m, 1 m**), zone libre entre 1 m et 4 m :
   « Alignez quatre plots : à zéro, un, quatre et cinq mètres. Mesurez avec un mètre ruban. Le sol est plat et sec, et libre entre les plots
   du milieu. »
3. Vue de dessus, téléphone sur trépied face au milieu (2,5 m), flèche perpendiculaire marquée 6 m, hauteur « genou » : « Posez le téléphone
   sur un trépied, à l'horizontale, face au milieu, à six mètres et à hauteur de genou. »
4. Écran de téléphone, les quatre plots visibles, 1080p et 60 images/s : « Filmez en mille quatre-vingts p, à soixante images par seconde. Les
   quatre plots sont visibles du début à la fin. »
5. Vue de côté, silhouette tournée vers le plot 4 m, pieds côte à côte, talons juste après le plot 1 m, « 2 s immobile », bip : « Après
   l'échauffement, le joueur se place pieds côte à côte, talons à une largeur de main du plot un mètre. Il attend deux secondes sans bouger les pieds. »
6. Saut du plot 1 m vers le plot 4 m, réception sur deux pieds, « 1 s sur place » ; mesure de la pointe des pieds au départ au talon à
   l'arrivée ; « 3 sauts » : « Il plie les genoux, lance les bras et saute le plus loin possible. Il se reçoit sur les deux pieds et reste une
   seconde sur place. Trois sauts, le meilleur compte. »
7. Présentateur, trois points : « 4 plots mesurés », « Pieds côte à côte », « Réception stable » : « S'il tombe en arrière ou pose une main, le
   saut est à refaire. C'est prêt ! »

## Sprints répétés

Titre : « Filmer des sprints répétés ».

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment filmer six sprints répétés, avec un simple téléphone. »
2. Vue de côté, quatre plots à intervalles égaux 0 m, 5 m, 10 m, 15 m, et « 3 m » libres de chaque côté : « Placez quatre plots bien alignés, un
   tous les cinq mètres, comme pour le sprint. Laissez trois mètres libres de chaque côté pour freiner. »
3. Vue de dessus, téléphone sur trépied face au milieu entre 5 m et 10 m, flèche perpendiculaire marquée 16 m : « Posez le téléphone sur un
   trépied, à l'horizontale, face au milieu, à seize mètres. C'est un peu plus loin que pour le sprint simple. »
4. Écran de téléphone, quatre plots et « 3 m » de chaque côté, 1080p et 60 images/s, « Une seule vidéo, 2 min 30 » : « Filmez en mille
   quatre-vingts p, à soixante images par seconde, les six sprints dans une seule vidéo, d'environ deux minutes trente. »
5. Sprint 1 de 0 vers 15 m, puis sprint 2 de 15 vers 0 m, « Un départ toutes les 25 s », compteur « 1/6 », « 2/6 » : « Après l'échauffement, un
   bip toutes les vingt-cinq secondes. Le premier sprint va de zéro à quinze mètres, le suivant revient, et ainsi de suite. »
6. Après l'arrivée à 15 m, la silhouette freine dans les 3 m, revient en marchant au plot 15 m, « 2 s immobile » : « Après chaque sprint, il
   freine, revient en marchant au plot d'arrivée, et attend le prochain bip, immobile. »
7. Présentateur, trois points : « À fond dès le premier », « Une seule vidéo », « Téléphone fixe » : « Il court à fond dès le premier sprint. S'il
   a mal, on arrête. C'est prêt ! »

## Endurance, navette 20 m

Titre : « Faire passer la navette de 20 m ». **Test sans vidéo** : le téléphone ne filme pas, il donne les bips.

1. Présentateur, titre à l'écran : « Bonjour coach ! Voici comment faire passer la navette de vingt mètres à tout un groupe, sans filmer. »
2. Vue de dessus, deux lignes parallèles, flèche « 20 m », « 2 m » libres derrière chacune : « Tracez deux lignes à vingt mètres l'une de l'autre,
   mesurées au mètre ruban, avec deux mètres libres derrière chacune. »
3. Téléphone relié à une enceinte, ondes sonores, silhouettes d'adultes côte à côte sur la ligne ; gourde : « Branchez une enceinte : tout le
   groupe doit entendre les bips. Prévoyez de l'eau, et cinq minutes d'échauffement. »
4. Vue de dessus, trois silhouettes vont d'une ligne à l'autre ; un pied sur la ligne au bip, puis demi-tour : « À chaque bip, chaque joueur doit
   avoir un pied sur la ligne d'en face. Il attend le bip pour repartir. »
5. Escalier de paliers, « 8,5 km/h » au départ, « + vite chaque minute », triple bip : « L'allure part de huit kilomètres et demi à l'heure, et
   monte chaque minute. Un triple bip annonce le nouveau palier. »
6. Écran de téléphone avec « Joueur 1, Joueur 2, Joueur 3 », un doigt touche « Joueur 2 » : « Le test finit quand un joueur ne peut plus
   suivre, ou manque la ligne deux fois de suite. Touchez alors son nom. »
7. Présentateur, trois points : « 20 m mesurés », « Enceinte branchée », « Santé d'abord » : « Un enfant a mal, la tête qui tourne ou veut arrêter ?
   On arrête tout de suite. En cas d'asthme ou de problème de cœur, demandez un avis médical avant. C'est prêt ! »
