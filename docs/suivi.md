# Suivi du projet

État au 25 décembre 2026. À lire en premier pour reprendre le travail ; le détail du produit est dans
[`cadrage.md`](cadrage.md), les commandes dans le [`README`](../README.md).

## Décisions prises

- Produit : mélange de CUJU et JuniStat, avec des mesures présentées comme les fiches JuniStat.
- Projet séparé d'EvolyFoot, dans son propre dépôt, mais intégrable : aucune dépendance de code.
- L'analyse vidéo est du calcul classique. L'IA ne sert qu'au conseil au coach, en option (`--ia`) ;
  par défaut, le conseil vient de règles gratuites, sur les 13 exercices.
- Premiers essais avec des adultes. Dépôt à garder privé : il est prévu de filmer des mineurs.

## Fait

- Analyse du sprint de 15 m, fiche HTML, vidéo annotée, bip de départ, conseil au coach.
- Tests : 31 réussis en local. Sur 7 sprints de synthèse, erreur maximale de 0,023 s sur les temps
  à 10 m et 15 m.
- CI et CD écrites (`.github/workflows/`).
- Tutoriel vidéo « Filmer un sprint de 15 m » (53 s), fait avec Synthesia, forfait gratuit, privé :
  <https://app.synthesia.io/syren/video-edit/b01487ee-48db-4f34-88bf-c95b4da2c35d>

## Pas encore vérifié

- Précision sur de vraies vidéos : aucun sprint réel filmé.
- Conseil par l'API Claude : aucun appel réel, faute d'accès configuré.
- CI et CD sur GitHub : aucune exécution réussie. Le run 51681765870 n'a pas démarré, à cause de la
  facturation du compte GitHub.
- Tutoriel : son, synchronisation des lèvres et foulée du coureur. Seules des images ont été contrôlées.

## À faire

1. Régler « Billing & plans » sur GitHub, puis relancer la CI : `gh run rerun 51681765870`.
2. Filmer 2 ou 3 sprints d'adultes selon le protocole du cadrage et les déposer dans `videos/`
   (dossier exclu de Git), puis lire la position des plots et lancer l'analyse.
3. Regarder le tutoriel et regrouper les corrections, car les crédits Syren gratuits sont bientôt
   épuisés. Proposition en attente d'accord : remplacer « À fond jusqu'au dernier plot » par
   « À fond, freinez après le dernier plot ».
4. Faire relire par un éducateur les étiquettes `travaille` de `src/evolyvision/exercices.json`,
   attribuées par Claude.
5. Fixer le tracé du slalom avant de coder son analyse.
