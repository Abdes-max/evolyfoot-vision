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
nouveau à quelqu'un. Tant que le compte administrateur n'existe pas, toute personne qui a le code peut le créer.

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

## Pas encore en place

Sauvegarde des données et supervision.
