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
