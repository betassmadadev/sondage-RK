# QCM : administration (Cloudflare Workers + D1)

Création des QCM par import Excel, activation et clôture, résultats mis à jour toutes les 10 secondes, export CSV, gestion de l'équipe.
Cette interface utilise la même base D1 que `qcm-cloudflare`.

- Tout le monde se connecte avec Google. `OWNER_EMAIL` n'est lu qu'une fois : à la première connexion de cette adresse, elle devient super admin (propriétaire). Ensuite le secret est ignoré.
- Seuls les super admins ajoutent ou retirent les administrateurs et nomment d'autres super admins (onglet Équipe). Un super admin ne peut être retiré par personne : il peut seulement se retirer le titre lui-même, s'il en reste un autre.
- Les rôles sont relus en base à chaque requête : un administrateur retiré perd l'accès immédiatement.
- `public/modele-qcm.xlsx` : le modèle Excel proposé au téléchargement (mode d'emploi, feuilles Informations, Questions et Profils, listes déroulantes, 6 exemples). L'import reconnaît les colonnes par leur titre : les anciens modèles restent acceptés.
- `public/vendor/xlsx.mini.min.js` : bibliothèque de lecture Excel (SheetJS 0.18.5), servie par le site lui-même.
- `wrangler.toml` : renseigner `PUBLIC_URL` (adresse du site public) ; le `database_id` doit être le même que côté public.
- Cloudflare : Root directory `qcm-admin`, commande de déploiement `npx wrangler deploy`.
- Secrets : `QCM_SESSION_SECRET` et `QCM_OWNER_EMAIL` dans le Worker ; `GOOGLE_OAUTH_CLIENT_ID` et `GOOGLE_OAUTH_CLIENT_SECRET` dans Cloudflare Secrets Store (voir INSTALLATION.md).

## Assistant IA (Workers AI)
Dans l'éditeur d'un brouillon, section « Bilan de fin » : **Proposer les profils et les liens** (l'IA invente 3 à 8 profils, selon les questions, et relie chaque choix) ou **Relier les choix aux profils** (profils déjà écrits). L'IA propose, l'administrateur relit et corrige, puis enregistre. Le site public ne change pas : le bilan reste calculé sur l'appareil du visiteur, sans coût IA.
- `wrangler.toml` : liaison `[ai]` (binding `AI`) et variable `IA_MODELES`.
- **Roue de modèles** : `IA_MODELES` liste les modèles du plus performant au moins performant. Si l'un échoue (quota, plan payant, saturé, introuvable, trop lent, réponse inutilisable), le suivant prend le relais. Le modèle en échec est mis en pause (table `ia_roue`, migration 0003) et revient seul ensuite. Le bouton « État de la roue IA » affiche l'état de chaque modèle.
- Quota gratuit : 10 000 neurons par jour, **commun à tous les modèles du compte**, remis à zéro à 00:00 UTC (03:00 à Madagascar). La roue protège des pannes propres à un modèle ; elle ne multiplie pas le quota. Quota épuisé : message avec l'heure de retour, et les liens se font à la main.
- Certains modèles sont réservés au plan Workers Paid : ils sont sautés automatiquement. Vérifiez les noms dans le catalogue Workers AI et adaptez `IA_MODELES` si besoin (sans toucher au code).
- Appliquer la migration 0003 avant de déployer (voir `qcm-database/README.md`) ; le code crée aussi la table au besoin.

## Profils du bilan
- Jusqu'à **8 profils** par QCM.
- **Illustration** : cliquez sur l'image d'un profil. Deux onglets :
  - **Vos illustrations** : la bibliothèque de l'équipe, gardée dans la base (table `illustrations`, migration 0004), partagée par tous les QCM. « + Ajouter des illustrations » accepte SVG, PNG, WebP et JPG (1,5 Mo au plus) ; les PNG/JPG/WebP sont réduits à 900 px et convertis en WebP avant l'envoi. Les SVG qui contiennent du code ou des liens externes sont refusés. Le × retire une image (les profils qui l'utilisaient affichent leur emoji).
  - **Illustrations 3D** : Fluent Emoji, ou n'importe quel emoji collé. L'emoji sert aussi de secours si l'illustration manque.
- **IA** : en « Proposer les profils et les liens », l'IA reçoit les noms de la bibliothèque et choisit une illustration par profil. Donnez donc des noms parlants aux images (le nom du fichier est repris, modifiable ensuite).
- **Open Doodles automatiques** : la première fois que la bibliothèque est vide, les 33 dessins Open Doodles (CC0) livrés avec le site sont chargés tout seuls, aux couleurs du site. Le bouton « Recharger Open Doodles » remet ceux qui ont été retirés.
- **✨ Choisir les illustrations** : l'IA choisit, pour les profils déjà écrits, l'image de la bibliothèque qui leur va le mieux.
- Sources conseillées : unDraw (licence libre, sans mention ; couleur réglable sur undraw.co avant téléchargement) et Open Doodles (CC0). unDraw se télécharge à la main, image par image : sa licence interdit de l'intégrer automatiquement à un site.
- Les fichiers `/bilan/...` et `/illustration/<n°>` viennent du site public par la liaison `SITE_PUBLIC` : rien à copier ici.

## Modifier un QCM (brouillon)
- **Réglages du QCM** : adresse courte (modifiable tant que le QCM est un brouillon sans réponse), clôture automatique à une date et heure (le QCM passe en « Clos » ; le réactiver efface une date passée), **zone libre** à la fin avec son texte d'invitation.
- **Zone libre** : un écran « Pour finir » après la dernière question, facultatif, 1 000 caractères au plus. Ce n'est pas une question : elle n'apparaît ni dans le nombre de questions ni dans leurs statistiques. Les messages s'affichent dans les résultats (carte « Zone libre ») et dans la colonne « Commentaire » du CSV.
- **Réglages de chaque question** : texte d'aide, question facultative, nombre maximum de réponses (questions à plusieurs réponses), texte affiché pour « Autre », choix mélangés (« Autre » reste en dernier). Tout est vérifié aussi côté serveur.
- **Gestion des questions** : plier/déplier (une par une ou toutes), monter, descendre, dupliquer, insérer une question après, supprimer. Au-delà de 6 questions, elles s'ouvrent pliées.
- Ces réglages sont dans la table `qcm_reglages` (migration 0005), les messages de la zone libre dans `commentaires`.

## Image du lien partagé
- `public/apercu.js` dessine l'image d'aperçu (1200 × 630 : logo, titre, nombre de questions, un dessin Open Doodles choisi selon l'adresse).
- Elle est envoyée au site public à chaque enregistrement d'un brouillon et à chaque activation (`PUT /api/qcm/<adresse>/apercu`, table `apercus`, migration 0006). L'éditeur en montre l'aperçu dans « Réglages du QCM ».

## Affiche A4 avec QR code
- Bouton **« Partager »** sur chaque QCM de la liste : copier le lien, voir l'affiche A4, la télécharger en PDF ou en image (PNG).
- L'affiche : `public/affiche.html?qcm=<adresse>` (réservée à l'équipe connectée ; `&telecharger=pdf|png` lance le téléchargement tout seul).
- Dans l'esprit de l'image d'aperçu : logo, titre, dessin Open Doodles, grand QR code vers `PUBLIC_URL/q/<adresse>`, repères et 3 étapes.
- Téléchargement : l'affiche est photographiée par SnapDOM (environ 290 points par pouce), puis enregistrée en PNG ou posée sur une page A4 par jsPDF. « Imprimer » reste possible (format A4, marges « Aucune », graphiques d'arrière-plan cochés).
- `public/vendor/jspdf.umd.min.js` : jsPDF 4.2.1, licence MIT.
- `public/vendor/qrcode.js` : QR Code Generator de Kazuhiko Arase (2.0.4, licence MIT), servi par le site lui-même. « QR Code » est une marque déposée de DENSO WAVE.

## Tableau de bord et résultats
- **Tableau de bord** : réponses du jour, des 7 derniers jours (comparées aux 7 d'avant), total, QCM actifs ; courbe de tous les QCM sur une période au choix ; « À surveiller » (clôtures proches, QCM actifs sans réponse, brouillons).
- **Liste** : courbe des 14 derniers jours par QCM, dernière réponse, date de clôture ; tri (récents, dernière réponse, réponses, nom) ; un bouton principal, « Partager » et le menu « ⋯ » (tester, modifier, **dupliquer**, affiche A4, activer/clôturer, supprimer).
- **Dupliquer** (`POST /api/qcm/<adresse>/dupliquer`) : copie en brouillon (questions, bilan, réglages sans date de clôture), adresse `<adresse>-copie`.
- **Période** (7 j, 30 j, 90 j, depuis le début ; retenue sur l'appareil) : `?periode=` sur `/api/qcm/<adresse>/stats` et `/api/activite`. Sur une longue période, la courbe passe par semaine puis par mois ; la moyenne par jour est affichée.
- **Résultats**, un graphique par type de question (type détecté d'après les choix, `src/api/stats.js`) :
  - choix unique : barres classées, la plus forte en ambre ; échelle ordonnée (âges, fréquences…) : colonnes dans l'ordre ;
  - échelle d'accord / satisfaction : barre divergente centrée sur le neutre ; oui / non : barre en deux parts ;
  - plusieurs réponses : % des répondants ; question facultative : taux de réponse ;
  - profils du bilan obtenus (même calcul que la page publique), mots fréquents et recherche dans la zone libre, heures de réponse (Madagascar) ;
  - « Voir le tableau » sous chaque graphique ; export **Excel** en plus du CSV.
- Couleurs des graphiques : bleu `#2b5c94` / ambre `#c87510` (clair), `#4f8be0` / `#d4881a` (sombre), validées pour le daltonisme.

## Assistant IA : méthode
- **Format imposé** : chaque demande part avec un schéma JSON (mode JSON de Workers AI). Un modèle qui ne connaît pas ce réglage est relancé sans ; la réponse est toujours vérifiée (`valider`).
- **Consignes** : attitudes d'abord, puis profils ; choix d'une même question répartis entre profils ; chaque profil relié à au moins 2 choix dans 2 questions ; choix neutres à -1 ; noms valorisants.
- **Correction automatique** : si un profil est trop peu relié, un second passage « liens » est fait avec le même modèle, et gardé s'il fait mieux.
- **Illustrations par le sens** (`src/api/sens.js`) : le modèle d'empreintes `@cf/baai/bge-m3` (multilingue) compare « nom + description » de chaque profil aux noms des images ; chaque profil reçoit l'image la plus proche, sans doublon (seuil 0,30). Les empreintes des images sont gardées dans la table `illustration_vecteurs` (créée par le code). Plus rapide, stable et presque gratuit ; le choix par un grand modèle ne sert qu'en secours.
- Conseil : des noms d'images parlants (« Méditation, calme intérieur ») donnent de meilleurs choix.

