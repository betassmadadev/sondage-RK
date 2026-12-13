# QCM : site public (Cloudflare Workers + D1)

Affiche les QCM actifs à l'adresse `/q/<adresse-courte>` et enregistre les réponses (une seule par appareil et par QCM).
Les QCM sont créés dans l'administration (dossier `qcm-admin`), pas dans ce code.

- `public/index.html` : la page du questionnaire (charge les questions depuis la base).
- `src/` : le Worker (`/api/q/<adresse>` pour lire un QCM, `/api/submit` pour répondre).
- Les tables de la base sont décrites dans le dossier voisin `qcm-database` (migrations numérotées).
- Cloudflare : Root directory `qcm-cloudflare`, commande de déploiement `npx wrangler deploy`, secret `QCM_IP_SALT` dans le Worker (voir INSTALLATION.md).

Anti-doublons : identifiant aléatoire par appareil, plus un garde-fou de 10 envois par heure et par connexion (`src/api/submit.js`).
Les réponses sont vérifiées côté serveur contre les questions et options enregistrées. Aucune adresse IP n'est stockée en clair.
