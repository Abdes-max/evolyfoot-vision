# Mise en ligne sur vision.evolyfoot.com

L'application tourne sur le même VPS qu'EvolyFoot, dans son propre conteneur, avec ses propres données
et ses propres comptes. Rien ne change dans le dépôt, la base ni les conteneurs d'EvolyFoot.

Points communs, et ce qui protège EvolyFoot :

- **Processeur et mémoire** : 2 cœurs et 3 Go au plus, et priorité basse (`compose.yaml`).
- **Caddy**, commun à plusieurs sites : un fichier invalide couperait tous les sites. Toujours
  valider avant d'appliquer, et recharger au lieu de redémarrer.

## 1. DNS (Hostinger, domaine evolyfoot.com)

Ajouter deux enregistrements, sans toucher aux autres :

| Type | Nom      | Valeur                   |
| ---- | -------- | ------------------------ |
| A    | `vision` | celle de `evolyfoot.com` |
| AAAA | `vision` | celle de `evolyfoot.com` |

## 2. Application (en root sur le VPS)

    mkdir -p /docker/evolyfoot-vision && cd /docker/evolyfoot-vision
    curl -fsSLO https://raw.githubusercontent.com/Abdes-max/evolyfoot-vision/main/compose.yaml
    (umask 077; echo "EVOLYVISION_MOT_DE_PASSE=$(openssl rand -hex 12)" > .env)
    docker compose up -d --wait
    cat .env    # le code d'installation, demandé une seule fois pour créer le compte administrateur

Les mots de passe se changent dans l'application : « Mon compte », ou « Gérer les éducateurs » pour en donner un
nouveau à quelqu'un, ou créer le code d'invitation avec lequel les éducateurs ouvrent leur compte eux-mêmes. Tant que le compte administrateur n'existe pas, toute personne qui a le code peut le créer.

### E-mails du compte (Brevo, facultatif)

Confirmation d'adresse et mot de passe oublié passent par le relais SMTP de Brevo, avec les mêmes noms de réglages
qu'EvolyFoot, dans `/docker/evolyfoot-vision/.env` et jamais dans le dépôt :

    SMTP_HOST=smtp-relay.brevo.com
    SMTP_PORT=587
    SMTP_USER=identifiant-smtp
    SMTP_PASSWORD=cle-smtp

Expéditeur par défaut : `EvolyFoot Vision <no-reply@evolyfoot.com>` (`SMTP_FROM` pour en changer). Sans `SMTP_HOST`,
aucun e-mail ne part et l'administrateur redonne les mots de passe. Forfait gratuit : 300 e-mails par jour, partagés
avec les autres sites du compte Brevo.

## 3. Caddy (dans le dépôt qui gère le Caddy commun)

En place depuis le 26 décembre 2026 : le bloc survit aux redémarrages de Caddy.

    vision.{$EVOLYFOOT_DOMAIN} {
    	encode gzip
    	request_body {
    		max_size 500MiB
    	}
    	reverse_proxy evolyfoot-vision-app:8200
    }

Un redémarrage de Caddy coupe tous les sites quelques secondes ; un rechargement (`caddy reload`) non.

## Mettre à jour

Chaque push sur `main` publie une nouvelle image si la CI passe. Puis, sur le VPS :

    cd /docker/evolyfoot-vision && docker compose pull && docker compose up -d --wait

Une analyse en cours à ce moment-là est interrompue et doit être relancée.

## Tout retirer

`docker compose down` dans `/docker/evolyfoot-vision` (les données restent ; `down -v` les efface), puis enlever
le bloc Caddy et les deux lignes DNS.

## Sauvegardes

Chaque nuit après 2 h UTC, l'application copie sa base, les photos et les vidéos annotées dans `sauvegardes/`, au milieu de
ses données, et garde 14 jours (`backup.py`). « Mon compte » montre la date de la dernière à l'administrateur, et l'alerte
après 2 jours sans copie. Ces copies sont sur le même disque : elles réparent une erreur, pas la perte du serveur, couverte
par la sauvegarde hebdomadaire du VPS chez Hostinger (tous les sites à la fois, 2 dernières gardées).

Remettre une copie (tout Vision revient à cette date, et tout le monde doit se reconnecter) :

    cd /docker/evolyfoot-vision
    docker compose run --rm app evolyvision restaurer --donnees /donnees          # les copies disponibles
    docker compose stop app
    docker compose run --rm app evolyvision restaurer --donnees /donnees NOM
    docker compose up -d --wait

L'état d'avant est copié lui aussi, son nom s'affiche : il se remet de la même façon. Après une restauration, supprimer de
nouveau les joueurs et les comptes effacés depuis la date de la copie, surtout à la demande d'un parent.

## Pas encore en place

Copie chez un autre hébergeur (restic), à décider avant l'ouverture à de vrais clubs, et supervision.
