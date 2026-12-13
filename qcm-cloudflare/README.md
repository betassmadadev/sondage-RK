# QCM : site public (Cloudflare Workers + D1)

Affiche les QCM actifs à l'adresse `/q/<adresse-courte>` et enregistre les réponses (une seule par appareil et par QCM).
Les QCM sont créés dans l'administration (dossier `qcm-admin`), pas dans ce code.

- `public/index.html` : la page du questionnaire (charge les questions depuis la base).
- `src/` : le Worker (`/api/q/<adresse>` pour lire un QCM, `/api/submit` pour répondre).
- `schema.sql` : les tables D1 (à exécuter une seule fois, voir INSTALLATION.md).
- Cloudflare : Root directory `qcm-cloudflare`, commande de déploiement `npx wrangler deploy`, secret `IP_SALT`.

Anti-doublons : identifiant aléatoire par appareil, plus un garde-fou de 10 envois par heure et par connexion (`src/api/submit.js`).
Les réponses sont vérifiées côté serveur contre les questions et options enregistrées. Aucune adresse IP n'est stockée en clair.
