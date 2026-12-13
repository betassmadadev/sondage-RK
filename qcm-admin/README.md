# QCM étude de marché : interface administrateur (Cloudflare Workers + D1)

Résumé des résultats mis à jour toutes les 10 secondes : total, réponses du jour, graphique sur 14 jours, détail par question, export CSV.
Cette interface lit la **même base D1** que le questionnaire (dossier voisin `qcm-cloudflare`). Elle ne reçoit aucune réponse.

## Mise en ligne

1. La base `qcm-marche` doit déjà exister (voir le README de `qcm-cloudflare`).
   Copier le même `database_id` dans `wrangler.toml`.
2. Relier le dépôt : Workers & Pages > Create > Import a repository (Git), même dépôt.
   - Root directory : `qcm-admin`
   - Build command : vide
   - Deploy command : `npx wrangler deploy`
3. Après le premier déploiement : projet > Settings > Variables and secrets, ajouter en type Secret
   `ADMIN_TOKEN` (un mot de passe long, le code d'accès des administrateurs), puis redéployer.

Adresse : `https://qcm-admin.VOTRE-COMPTE.workers.dev/`

## Sécurité

- Le code d'accès est vérifié côté serveur. C'est un code partagé par tous les administrateurs.
- Pour un accès par personne, protégez tout le site avec Cloudflare Access (Zero Trust, gratuit jusqu'à 50 personnes) : projet > Settings > Domains & Routes, puis Access.
- La page porte une balise anti-indexation pour les moteurs de recherche.
