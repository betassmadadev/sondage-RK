# QCM : site public (Cloudflare Workers + D1)

Affiche les QCM actifs à l'adresse `/q/<adresse-courte>` et enregistre les réponses (une seule par appareil et par QCM).
Les QCM sont créés dans l'administration (dossier `qcm-admin`), pas dans ce code.

- `public/index.html` : la page du questionnaire (charge les questions depuis la base).
- `src/` : le Worker (`/api/q/<adresse>` pour lire un QCM, `/api/submit` pour répondre).
- Les tables de la base sont décrites dans le dossier voisin `qcm-database` (migrations numérotées).
- Cloudflare : Root directory `qcm-cloudflare`, commande de déploiement `npx wrangler deploy`, secret `QCM_IP_SALT` dans le Worker (voir INSTALLATION.md).

Anti-doublons : identifiant aléatoire par appareil, plus un garde-fou de 10 envois par heure et par connexion (`src/api/submit.js`).
Un appareil qui a déjà répondu peut refaire le sondage et revoir son bilan : sa nouvelle réponse n'est pas gardée, seul le nombre de fois est compté (table `refaits`, affiché dans les résultats).
Les réponses sont vérifiées côté serveur contre les questions et options enregistrées. Aucune adresse IP n'est stockée en clair.

## Bilan de fin (profils)
Calculé sur l'appareil du visiteur, rien de plus n'est envoyé.
- **Calcul** : chaque question pèse 1 point ; avec plusieurs réponses, le point est partagé entre les profils choisis. En cas d'égalité, le profil présent dans le plus de questions l'emporte, puis le plus récent. Un second profil s'affiche (« Avec une touche de… ») s'il pèse au moins la moitié du premier.
- **Graphique** : radar Chart.js à partir de 3 profils, barres pour 2.
- **Partage** : la carte du profil devient une image (SnapDOM), partagée avec le lien quand le téléphone sait partager des fichiers ; sinon bouton « Enregistrer l'image » et partage du texte.
- **Illustrations** : l'image choisie dans la bibliothèque de l'administration (`/illustration/<n°>`, lue dans la table `illustrations`) ; à défaut, l'illustration Fluent Emoji 3D de l'emoji du profil (`public/bilan/fluent/`) ; à défaut, l'emoji. Les SVG sont servis avec une politique de sécurité qui bloque tout code.
- Ces fichiers sont dans `public/bilan/` (voir `LICENCES.txt`) et ne se chargent qu'au moment du bilan, pour garder le questionnaire léger.

## Réglages du QCM (table `qcm_reglages`, écrite par l'administration)
- Date de clôture passée : le questionnaire et l'envoi répondent comme pour un QCM fermé.
- Questions facultatives, nombre maximum de réponses, texte de « Autre », choix mélangés, texte d'aide : appliqués sur la page et vérifiés dans `src/api/submit.js`.
- Zone libre : écran « Pour finir » après la dernière question ; le texte part dans `commentaire` et va dans la table `commentaires`, pas dans les réponses aux questions.

## Logo (Sondage-RK)
Piste « la case qui déborde », dessinée à la main, bleu nuit #1f3a5f et ambre #d98e1f ; nom en Caveat.
- `public/logo.svg` (sur fond clair), `public/logo-clair.svg` (sur fond foncé), `public/favicon.svg` (icône d'onglet),
  `public/favicon-32.png` et `public/apple-touch-icon.png` (180 px, écran d'accueil des téléphones). Les mêmes fichiers sont dans `qcm-admin/public/`.
- Affiché en haut de chaque écran du questionnaire et dans le pied de l'image partagée du bilan.

## Partage du lien (aperçu WhatsApp, Facebook…)
- La page `/q/<adresse>` d'un sondage actif reçoit, côté serveur (`src/api/apercu.js`, HTMLRewriter), son titre, une description et les balises `og:` / `twitter:` : ces robots ne lancent pas le JavaScript.
- `/q/<adresse>/apercu.jpg` : l'image dessinée par l'administration (table `apercus`), sinon `public/apercu.jpg`, l'image générique.

