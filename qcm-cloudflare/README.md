# QCM étude de marché : questionnaire public (Cloudflare Workers + D1)

Contenu : `public/` (le questionnaire), `src/` (le Worker qui reçoit les réponses sur `/api/submit`), `schema.sql` (la table D1).
L'interface administrateur est dans le dossier voisin `qcm-admin`, déployée séparément.

## Mise en ligne

1. Créer la base D1 : tableau de bord Cloudflare > Storage & Databases > D1 > Create, nom `qcm-marche`.
   Copier son identifiant (database ID) dans `wrangler.toml`, ligne `database_id`.
2. Créer la table : ouvrir la base > onglet Console, coller le contenu de `schema.sql` et l'exécuter.
3. Relier le dépôt : Workers & Pages > Create > Import a repository (Git).
   - Root directory : `qcm-cloudflare`
   - Build command : vide
   - Deploy command : `npx wrangler deploy`
4. Après le premier déploiement : projet > Settings > Variables and secrets, ajouter en type Secret
   `IP_SALT` (une chaîne aléatoire, pour masquer les adresses IP), puis redéployer.

## Anti-doublons

- Chaque appareil reçoit un identifiant aléatoire gardé dans le navigateur : une seule réponse par identifiant est enregistrée.
- Garde-fou large : 10 envois par heure et par connexion maximum (modifiable dans `src/api/submit.js`).
- Une personne qui change de navigateur ou vide ses données peut répondre de nouveau : le filtre limite les doublons, il ne les supprime pas tous.
- Aucune adresse IP n'est stockée en clair.
