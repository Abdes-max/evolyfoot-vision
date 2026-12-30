import { t } from "./langue";
const TIR = "M6 28V8h36v20M24 44a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM28 33l8-15m-6 2 6-2 1 6";
/** Exercices de la V1 (docs/cadrage.md). `pret` : l'analyse existe ; l'identifiant est celui enregistré avec le test. */
export const EXERCICES = [
  { id: "sprint", nom: t("Sprint 15 m"), mesures: t("Vitesse maximale, départ, réaction"), objectif: t("Montre si le joueur démarre vite et jusqu'à quelle vitesse il monte. Compte pour les notes de vitesse et d'accélération."), pret: true, icone: "M4 40h40M8 34l4-8 4 8ZM32 34l4-8 4 8ZM8 16h22M24 9l7 7-7 7" },
  { id: "slalom", nom: t("Slalom avec ballon"), mesures: t("Temps, plots déplacés"), objectif: t("Montre si le joueur garde le ballon près du pied en changeant de direction."), pret: true, icone: "M4 30c5-16 10-16 13 0s9 16 13 0 9-16 14 0M10 40h1M24 40h1M37 40h1" },
  { id: "aller-retour", nom: t("Aller-retour avec ballon"), mesures: t("Temps total, demi-tour"), objectif: t("Montre la conduite de balle en vitesse et la qualité du demi-tour."), pret: true, icone: "M8 14h24a9 9 0 0 1 0 18H10M17 25l-7 7 7 7" },
  { id: "jonglage", nom: t("Jonglage 30 s"), mesures: t("Touches, plus longue série"), objectif: t("Montre le toucher de balle et la régularité du joueur."), pret: true, icone: "M24 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM24 28v6M14 30v4M34 30v4M10 42h28" },
  { id: "passes", nom: t("Passes contre un mur 30 s"), mesures: t("Passes renvoyées par le mur"), objectif: t("Montre la qualité de la passe et du contrôle, répétés à un bon rythme."), pret: true, icone: "M40 6v36M12 40a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM17 30l17-10M17 14l17 6M22 9l-6 5 5 6" },
  { id: "tir-fort", nom: t("Tir, pied fort"), mesures: t("3 tirs : précision, vitesse"), objectif: t("Montre la précision et la force du tir, du meilleur pied."), pret: true, icone: TIR },
  { id: "tir-faible", nom: t("Tir, pied faible"), mesures: t("3 tirs : précision, vitesse"), objectif: t("Montre l'écart avec le pied fort : un joueur à l'aise des deux pieds a plus de solutions."), pret: true, icone: TIR },
  { id: "tir-conduite", nom: t("Tir après conduite"), mesures: t("3 tirs : précision, vitesse"), objectif: t("Montre si le joueur reste précis quand il tire en mouvement, comme en match."), pret: true, icone: TIR },
  { id: "saut", nom: t("Saut vertical"), mesures: t("Hauteur de 3 sauts"), objectif: t("Montre la puissance des jambes. Compte pour la note physique, sans ballon."), pret: true, icone: "M10 42h28M24 34V8m-9 9 9-9 9 9M14 34l4-6M34 34l-4-6" },
  { id: "saut-longueur", nom: t("Saut en longueur sans élan"), mesures: t("Longueur de 3 sauts"), objectif: t("Montre la puissance des jambes vers l'avant. Compte pour la note physique, sans ballon."), pret: true, icone: "M4 40h40M10 34C16 10 30 10 36 34m-8-5 8 5 4-9M10 40v-4M36 40v-4" },
  { id: "sprints", nom: t("Sprints répétés"), mesures: t("6 sprints de 15 m, temps et ralentissement"), objectif: t("Montre si le joueur reste rapide quand il répète les efforts, comme en match. Compte pour la note physique, sans ballon."), pret: true, icone: "M6 14h30m-7-6 7 6-7 6M42 34H12m7-6-7 6 7 6" },
  { id: "endurance", nom: t("Endurance, navette 20 m"), mesures: t("Navettes terminées, sans vidéo"), objectif: t("Montre combien de temps le joueur tient quand l'allure monte. Tout le groupe passe ensemble. Compte pour la note physique."), pret: true, icone: "M8 8v32M40 8v32M14 18h20m-6-6 6 6-6 6M34 32H14m6-6-6 6 6 6" },
  { id: "parcours", nom: t("Parcours complet"), mesures: t("Sprint, slalom, passe et tir enchaînés"), objectif: t("Réunit tout en un seul passage : courir, conduire, passer et tirer sans pause. Sa note reste à part, à côté du profil."), pret: true, icone: "M12 42V8h22l-6 7 6 7H12M6 42h12" },
];
export const exercice = (id: string) => EXERCICES.find((un) => un.id === id) ?? EXERCICES[0];

/** Ce qui change d'un exercice analysé à l'autre. `metres` : place des plots, vide pour un exercice sans plots. `reperes` : autres points à placer à la main.
 * `distance` : place du téléphone, 14 m face au milieu par défaut. `departs` : nombre de bips, un toutes les 25 s. `avant` : mètres à garder dans l'image avant le plot de départ. */
export type Reglage = { metres: number[]; reperes?: string[]; distance?: string; tutoriel?: string; avant: number; apresBip: number; visible: string; consignes: string[]; sansVideo?: boolean; champ?: number; departs?: number };
const LIGNE_TIR = t("But de foot à 8 (6 × 2,1 m) : tir à 8 m en U8-U9, 10 m en U10-U11, 12 m en U12-U13. But de foot à 11 (7,32 × 2,44 m) : 16 m en U14-U15.");
/** Un tir : 3 ballons, le but et la marque de tir placés à la main. */
const tir = (consignes: string[]): Reglage => ({
  metres: [],
  tutoriel: "tutoriel-tir",
  reperes: [t("bas gauche"), t("haut gauche"), t("haut droit"), t("bas droit"), t("marque de tir")],
  distance: t("5 m derrière la ligne de tir et 3 m sur le côté, à 1,5 m de haut"),
  avant: 0,
  apresBip: 32000, // 3 tirs, au rythme d'un enfant
  visible: t("du début à la fin"),
  consignes: [
    LIGNE_TIR,
    t("Un plot plat sur la ligne de tir, face au milieu du but : c'est la marque de tir. Il reste en place."),
    ...consignes,
    t("Le but entier est visible, avec 2 m de chaque côté. Pas de gardien."),
    t("Points par tir : 1 au centre, 2 sur un côté, 3 près d'un poteau, 0 hors du but."),
  ],
});
const ARRETES = t("3 ballons posés sur la ligne, à 50 cm l'un de l'autre. Il laisse 3 s entre deux tirs.");
export const PASSAGES: Record<string, Reglage> = {
  sprint: {
    metres: [0, 5, 10, 15],
    tutoriel: "tutoriel-sprint",
    avant: 1,
    apresBip: 9000, // réaction, 15 m d'un enfant lent et freinage
    visible: t("du départ au plot 15 m"),
    consignes: [t("Les 4 plots et 3 m après le dernier sont visibles."), t("Le joueur reste immobile 2 s, part au bip, court le long des plots et freine après 15 m.")],
  },
  slalom: {
    tutoriel: "tutoriel-slalom",
    metres: [0, 2, 4, 6, 8],
    avant: 5.5, // plots au milieu de l'image
    apresBip: 34000, // 18 m de slalom d'un enfant lent
    visible: t("du départ jusqu'au retour au premier plot"),
    consignes: [
      t("Les 5 plots, 3 m avant le premier et 2 m après le dernier sont visibles."),
      t("Le joueur attend immobile 2 s, 1 m avant le premier plot, ballon au pied, et part au bip."),
      t("Il passe d'un côté puis de l'autre de chaque plot, contourne le dernier, revient en slalomant et dépasse le premier sans ralentir."),
      t("Il commence toujours du même côté : c'est nécessaire pour comparer deux tests."),
      t("Si le ballon s'échappe ou si un plot est sauté, refais le passage : l'analyse ne le voit pas."),
    ],
  },
  jonglage: {
    tutoriel: "tutoriel-jonglage",
    metres: [],
    distance: t("4 m du joueur, à hauteur de hanche"),
    avant: 0,
    apresBip: 35000, // la première touche, puis 30 s
    visible: t("du début à la fin"),
    consignes: [
      t("Le joueur est visible en entier, de profil, avec 1 m libre au-dessus de sa tête et de chaque côté."),
      t("Au bip, il lâche le ballon des mains et jongle : les 30 s partent de la première touche."),
      t("Si le ballon tombe, il le reprend à la main, le lâche et continue : seule la série repart de zéro."),
      t("Il reste à la même distance du téléphone et garde le ballon sous la hauteur de sa tête."),
    ],
  },
  saut: {
    tutoriel: "tutoriel-saut",
    metres: [],
    distance: t("4 m du joueur, à hauteur de hanche"),
    avant: 0,
    apresBip: 20000, // 3 sauts, 3 s de pause entre chaque
    visible: t("du début à la fin"),
    consignes: [
      t("Échauffement d'abord : quelques courses et petits bonds. On arrête dès que le joueur a mal ou le demande."),
      t("Le joueur est visible en entier, de profil, avec 1 m libre au-dessus de sa tête. Les pieds et le sol se voient bien."),
      t("Mains sur les hanches du début à la fin. Il plie les genoux, puis saute le plus haut possible, sur place."),
      t("Jambes tendues en l'air : il retombe sur la pointe des pieds, puis amortit."),
      t("3 sauts, avec 3 s immobile entre chacun. Le meilleur compte."),
      t("Vidéo à vitesse normale, jamais au ralenti."),
    ],
  },
  "saut-longueur": {
    tutoriel: "tutoriel-saut-longueur",
    metres: [0, 1, 4, 5],
    distance: t("6 m, face au milieu, à hauteur de genou"),
    avant: 1.5, // plots au milieu de l'image
    champ: 8, // largeur filmée à 6 m
    apresBip: 32000, // 3 sauts, avec le retour à sa place
    visible: t("du début à la fin"),
    consignes: [
      t("Échauffement d'abord : quelques courses et petits bonds. On arrête dès que le joueur a mal ou le demande."),
      t("Sol plat et sec, ni glissant ni dur. Les 3 m entre les plots 1 m et 4 m sont libres."),
      t("Le joueur se place sur la ligne des plots, pieds côte à côte, talons à une largeur de main du plot 1 m."),
      t("Il attend 2 s sans bouger les pieds, plie les genoux, lance les bras et saute le plus loin possible vers le plot 4 m."),
      t("Il se reçoit sur les deux pieds et reste 1 s sur place. S'il tombe en arrière ou pose une main, le saut est à refaire."),
      t("3 sauts : il revient en marchant à sa place entre chacun. Le meilleur compte, de la pointe des pieds au talon."),
      t("Des chaussures d'une autre couleur que le sol se mesurent mieux."),
    ],
  },
  sprints: {
    tutoriel: "tutoriel-sprints",
    metres: [0, 5, 10, 15],
    distance: t("16 m, face au milieu"),
    avant: 3,
    champ: 21, // 3 m de chaque côté pour freiner
    departs: 6,
    apresBip: 9000, // après le dernier bip
    visible: t("du premier départ à la dernière arrivée"),
    consignes: [
      t("Échauffement d'abord : quelques courses de plus en plus rapides. On arrête dès que le joueur a mal, se sent mal ou le demande."),
      t("Les 4 plots et 3 m de chaque côté sont visibles et libres."),
      t("6 sprints à fond de 15 m, un départ toutes les 25 s : le premier de 0 à 15 m, le suivant de 15 à 0 m, et ainsi de suite."),
      t("Après chaque sprint, il freine, revient en marchant au plot d'arrivée et y attend le prochain départ, immobile 2 s."),
      t("Il court à fond dès le premier : s'il garde des forces pour la fin, le test ne montre rien."),
      t("Filme les 6 sprints en une seule vidéo, d'environ 2 min 30, sans déplacer le téléphone."),
    ],
  },
  endurance: {
    tutoriel: "tutoriel-endurance",
    metres: [],
    avant: 0,
    apresBip: 0,
    visible: "",
    sansVideo: true,
    consignes: [
      t("Deux lignes à 20 m l'une de l'autre, mesurées au mètre ruban, avec 2 m libres derrière chacune."),
      t("Échauffement de 5 minutes. Sol sec, pas de forte chaleur, eau à portée de main."),
      t("À chaque bip, le joueur doit avoir un pied sur la ligne d'en face. Il attend le bip pour repartir."),
      t("L'allure part de 8,5 km/h et monte chaque minute : un triple bip annonce le nouveau palier."),
      t("Le test finit quand le joueur ne peut plus suivre, ou manque la ligne deux fois de suite. Touche alors son nom."),
      t("On arrête tout de suite un enfant qui a mal, la tête qui tourne ou qui le demande. À éviter en cas d'asthme ou de problème de cœur sans avis médical."),
      t("Branche une enceinte : tout le groupe doit entendre les bips."),
    ],
  },
  passes: {
    tutoriel: "tutoriel-passes",
    metres: [],
    distance: t("6 m, face au milieu entre le joueur et le mur"),
    avant: 0,
    apresBip: 36000, // la première passe, puis 30 s
    visible: t("du début à la fin"),
    consignes: [
      t("Ligne au sol à 3 m du mur, mesurée au mètre ruban. Le mur d'un côté de l'image, le joueur en entier de l'autre."),
      t("Ballon posé sur la ligne et immobile 2 s, joueur derrière. Il passe au bip."),
      t("Passes au sol contre le mur, contrôle ou remise directe au choix : les 30 s partent de la première."),
      t("Le joueur reste derrière la ligne. S'il s'avance, refais le passage : l'analyse ne le voit pas."),
      t("Un seul ballon dans l'image."),
    ],
  },
  "tir-fort": tir([ARRETES, t("Le joueur attend 2 s, puis tire les 3 ballons du pied fort.")]),
  "tir-faible": tir([ARRETES, t("Le joueur attend 2 s, puis tire les 3 ballons du pied faible.")]),
  "tir-conduite": tir([t("Le joueur attend 2 s, part 5 m derrière la ligne, ballon au pied, et tire avant de la dépasser. 3 passages, du pied de son choix.")]),
  parcours: {
    tutoriel: "tutoriel-parcours",
    metres: [],
    reperes: [t("bas gauche"), t("haut gauche"), t("haut droit"), t("bas droit"), t("marque de tir"), t("plot gauche de la porte"), t("plot droit de la porte"), t("premier plot du slalom"), t("dernier plot du slalom")],
    distance: t("12 m derrière la marque de tir et 3 m sur la gauche, le plus haut possible (1,7 m au moins)"),
    avant: 0,
    apresBip: 32000, // tout le parcours d'un enfant lent
    visible: t("du début à la fin"),
    consignes: [
      LIGNE_TIR,
      t("Slalom : 5 plots tous les 2 m, 2 m derrière la marque de tir, du premier à gauche au dernier à droite, centrés sur le but."),
      t("Porte de passe : 2 plots écartés de 1,5 m, 6 m devant le premier plot et juste à sa gauche."),
      t("Un ballon à droite du dernier plot, un autre sur la marque de tir."),
      t("Le joueur attend immobile 2 s, 1 m à gauche du premier plot, puis court sans ballon le long des plots, côté but."),
      t("Il contourne le dernier plot, prend le ballon, revient en slalom, passe au sol dans la porte, puis court tirer le second ballon."),
      t("Le chrono s'arrête à la frappe du tir. Pénalités : 1 s par plot déplacé, 2 s si la passe manque la porte, 1 s par point de tir manquant sur 3."),
    ],
  },
  "aller-retour": {
    metres: [0, 5, 10, 15],
    tutoriel: "tutoriel-aller-retour",
    avant: 3,
    apresBip: 22000, // 30 m ballon au pied d'un enfant lent
    visible: t("du départ jusqu'au retour au plot 0 m"),
    consignes: [
      t("Les 4 plots et 3 m avant le plot de départ sont visibles."),
      t("Le joueur attend immobile 2 s au plot 0 m, ballon au pied, et part au bip."),
      t("Il longe les plots, contourne celui de 15 m et revient en franchissant le plot 0 m sans ralentir."),
      t("Si le ballon s'échappe, refais le passage : l'analyse suit le joueur, pas le ballon."),
    ],
  },
};

/** « 0, 5, 10 et 15 » */
export const enumere = (metres: number[]) => t("{0} et {1}", metres.slice(0, -1).join(", "), metres.at(-1)!);
