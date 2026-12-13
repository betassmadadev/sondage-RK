# QCM : administration (Cloudflare Workers + D1)

Création des QCM par import Excel, activation et clôture, résultats mis à jour toutes les 10 secondes, export CSV, gestion de l'équipe.
Cette interface utilise la même base D1 que `qcm-cloudflare`.

- Tout le monde se connecte avec Google. `OWNER_EMAIL` n'est lu qu'une fois : à la première connexion de cette adresse, elle devient super admin (propriétaire). Ensuite le secret est ignoré.
- Seuls les super admins ajoutent ou retirent les administrateurs et nomment d'autres super admins (onglet Équipe). Un super admin ne peut être retiré par personne : il peut seulement se retirer le titre lui-même, s'il en reste un autre.
- Les rôles sont relus en base à chaque requête : un administrateur retiré perd l'accès immédiatement.
- `public/modele-qcm.xlsx` : le modèle Excel proposé au téléchargement.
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
- **Illustration** : cliquez sur l'image d'un profil pour choisir une illustration 3D (Fluent Emoji), ou collez n'importe quel emoji. L'éditeur indique si l'illustration 3D existe ; sinon, l'emoji simple sera affiché.
- Les fichiers `/bilan/...` (illustrations, graphique) viennent du site public par la liaison `SITE_PUBLIC` : rien à copier ici.

