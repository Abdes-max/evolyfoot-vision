# Application mobile EvolyFoot Vision

Application iPhone et Android (Expo 57), sur le modèle d'EvolyFoot Coach et Player. Elle utilise l'API de
`vision.evolyfoot.com` avec les mêmes comptes que le site.

    npm ci
    npm run typecheck && npm run lint && npm run build

La caméra guidée contient du code natif : elle ne marche pas dans Expo Go, il faut l'APK d'essai du workflow
`Mobile` (artefact `evolyfoot-vision-apk`) ou une compilation locale. `EXPO_PUBLIC_API_URL` change l'adresse de l'API.

## Organisation

- `vision/` : tout le produit (écrans, caméra, client de l'API). N'importe rien d'autre dans ce dépôt.
- `app/` et `lib/` : ce qui est propre à cette application (navigation, connexion, jeton dans le trousseau).

## TestFlight et Google Play

Chaque changement de `mobile/` sur `main` part sur TestFlight et sur la piste de test interne de Google Play
(`.github/workflows/mobile.yml`). Mise en place faite le 25 décembre 2026 avec les mêmes comptes qu'EvolyFoot ; pour mémoire :

1. **Apple Developer** : créer l'App ID `com.evolyfoot.vision`, puis un profil « App Store Connect » pour cet App ID, avec
   le certificat de distribution déjà utilisé par EvolyFoot.
2. **App Store Connect** : créer l'application « EvolyFoot Vision » (même identifiant), puis s'ajouter comme testeur interne.
3. **Play Console** : créer l'application « EvolyFoot Vision », donner au compte de service d'EvolyFoot le droit de la
   publier, et ajouter les testeurs internes. La caméra et le micro demandent une adresse de politique de confidentialité.
4. **Secrets de ce dépôt** (Settings, Secrets and variables, Actions), mêmes noms et valeurs que ceux d'EvolyFoot :
   `IOS_DIST_CERTIFICATE_P12_BASE64`, `IOS_DIST_CERTIFICATE_PASSWORD`, `APPLE_TEAM_ID`, `APP_STORE_CONNECT_KEY_ID`,
   `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_API_KEY_BASE64`, `ANDROID_KEYSTORE_BASE64`,
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`.
   Un seul est nouveau : `IOS_VISION_PROVISIONING_PROFILE_BASE64`, le profil de l'étape 1 encodé en base64.

GitHub ne permet pas de relire un secret : il faut repartir des fichiers d'origine.

## Intégrer à EvolyFoot

1. Copier `vision/` et `assets/bip.wav`, et ajouter au projet les dépendances natives que `vision/` importe.
2. Remplacer `vision/theme.ts` par une réexportation de `@evolyfoot/design-tokens`.
3. Entourer les écrans de `VisionProvider` (adresse de l'API, jeton, action à la déconnexion). Chaque écran reçoit
   sa navigation en paramètres : les fichiers de `app/` montrent comment les brancher.
4. Donner à l'écran de la caméra `orientation: "landscape"`, et `"orientation": "default"` dans `app.json`.

Reste à décider à ce moment-là : comment un compte EvolyFoot obtient un jeton Vision. Les deux services ont
aujourd'hui des comptes séparés.
