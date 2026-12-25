/** Exercices de la V1 (docs/cadrage.md). `pret` : l'analyse existe ; l'identifiant est celui enregistré avec le test. */
export const EXERCICES = [
  { id: "sprint", nom: "Sprint 15 m", mesures: "Vitesse maximale, départ, réaction", pret: true, icone: "M4 40h40M8 34l4-8 4 8ZM32 34l4-8 4 8ZM8 16h22M24 9l7 7-7 7" },
  { id: "slalom", nom: "Slalom avec ballon", mesures: "Temps, plots déplacés", pret: true, icone: "M4 30c5-16 10-16 13 0s9 16 13 0 9-16 14 0M10 40h1M24 40h1M37 40h1" },
  { id: "aller-retour", nom: "Aller-retour avec ballon", mesures: "Temps total, demi-tour", pret: true, icone: "M8 14h24a9 9 0 0 1 0 18H10M17 25l-7 7 7 7" },
  { id: "jonglage", nom: "Jonglage 30 s", mesures: "Touches, plus longue série", pret: true, icone: "M24 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM24 28v6M14 30v4M34 30v4M10 42h28" },
  { id: "passes", nom: "Passes contre un mur 30 s", mesures: "Passes renvoyées par le mur", pret: true, icone: "M40 6v36M12 40a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM17 30l17-10M17 14l17 6M22 9l-6 5 5 6" },
];
export const exercice = (id: string) => EXERCICES.find((un) => un.id === id) ?? EXERCICES[0];

/** Ce qui change d'un exercice analysé à l'autre. `metres` : place des plots, vide pour un exercice sans plots.
 * `distance` : place du téléphone, 14 m face au milieu par défaut. `avant` : mètres à garder dans l'image avant le plot de départ. */
export type Reglage = { metres: number[]; distance?: string; tutoriel?: string; avant: number; apresBip: number; visible: string; consignes: string[] };
export const PASSAGES: Record<string, Reglage> = {
  sprint: {
    metres: [0, 5, 10, 15],
    tutoriel: "tutoriel-sprint",
    avant: 1,
    apresBip: 9000, // réaction, 15 m d'un enfant lent et freinage
    visible: "du départ au plot 15 m",
    consignes: ["Les 4 plots et 3 m après le dernier sont visibles.", "Le joueur reste immobile 2 s, part au bip, court le long des plots et freine après 15 m."],
  },
  slalom: {
    metres: [0, 2, 4, 6, 8],
    avant: 5.5, // plots au milieu de l'image
    apresBip: 18000, // 9 m de slalom d'un enfant lent
    visible: "du départ jusqu'après le dernier plot",
    consignes: [
      "Les 5 plots, 2 m avant le premier et 2 m après le dernier sont visibles.",
      "Le joueur attend immobile 2 s, 1 m avant le premier plot, ballon au pied, et part au bip.",
      "Il passe d'un côté puis de l'autre de chaque plot et dépasse le dernier sans ralentir.",
      "Il commence toujours du même côté : c'est nécessaire pour comparer deux tests.",
      "Si le ballon s'échappe ou si un plot est sauté, refais le passage : l'analyse ne le voit pas.",
    ],
  },
  jonglage: {
    metres: [],
    distance: "4 m du joueur, à hauteur de hanche",
    avant: 0,
    apresBip: 35000, // la première touche, puis 30 s
    visible: "du début à la fin",
    consignes: [
      "Le joueur est visible en entier, de profil, avec 1 m libre au-dessus de sa tête et de chaque côté.",
      "Au bip, il lâche le ballon des mains et jongle : les 30 s partent de la première touche.",
      "Si le ballon tombe, il le reprend à la main, le lâche et continue : seule la série repart de zéro.",
      "Il reste à la même distance du téléphone et garde le ballon sous la hauteur de sa tête.",
    ],
  },
  passes: {
    metres: [],
    distance: "6 m, face au milieu entre le joueur et le mur",
    avant: 0,
    apresBip: 36000, // la première passe, puis 30 s
    visible: "du début à la fin",
    consignes: [
      "Ligne au sol à 3 m du mur, mesurée au mètre ruban. Le mur d'un côté de l'image, le joueur en entier de l'autre.",
      "Ballon posé sur la ligne et immobile 2 s, joueur derrière. Il passe au bip.",
      "Passes au sol contre le mur, contrôle ou remise directe au choix : les 30 s partent de la première.",
      "Le joueur reste derrière la ligne. S'il s'avance, refais le passage : l'analyse ne le voit pas.",
      "Un seul ballon dans l'image.",
    ],
  },
  "aller-retour": {
    metres: [0, 5, 10, 15],
    tutoriel: "tutoriel-aller-retour",
    avant: 3,
    apresBip: 22000, // 30 m ballon au pied d'un enfant lent
    visible: "du départ jusqu'au retour au plot 0 m",
    consignes: [
      "Les 4 plots et 3 m avant le plot de départ sont visibles.",
      "Le joueur attend immobile 2 s au plot 0 m, ballon au pied, et part au bip.",
      "Il longe les plots, contourne celui de 15 m et revient en franchissant le plot 0 m sans ralentir.",
      "Si le ballon s'échappe, refais le passage : l'analyse suit le joueur, pas le ballon.",
    ],
  },
};

/** « 0, 5, 10 et 15 » */
export const enumere = (metres: number[]) => `${metres.slice(0, -1).join(", ")} et ${metres.at(-1)}`;
