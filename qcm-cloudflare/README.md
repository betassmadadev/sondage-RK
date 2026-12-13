# QCM étude de marché (Cloudflare Pages + D1)

Contenu : `public/` (le site), `functions/api/` (réception et export des réponses), `schema.sql` (la table D1).

## Mise en ligne (une seule fois)

1. Installer Wrangler et se connecter : `npm i -g wrangler` puis `wrangler login`
2. Créer la base : `wrangler d1 create qcm-marche`
   Copier le `database_id` affiché dans `wrangler.toml`.
3. Créer la table : `wrangler d1 execute qcm-marche --remote --file=schema.sql`
4. Créer le projet et publier : `wrangler pages deploy public --project-name=qcm-marche`
5. Ajouter deux secrets au projet :
   - `wrangler pages secret put ADMIN_TOKEN --project-name=qcm-marche` (un mot de passe long, pour télécharger les réponses)
   - `wrangler pages secret put IP_SALT --project-name=qcm-marche` (une chaîne aléatoire, pour masquer les adresses IP)
6. Republier (étape 4) pour que la liaison D1 et les secrets soient pris en compte.

Si le projet est relié à GitHub : dossier de sortie = `public`, et dans Cloudflare > projet > Settings > Bindings, ajouter une base D1 avec le nom de variable `DB`.

## Récupérer les réponses

Ouvrir `https://VOTRE-SITE.pages.dev/api/export?token=VOTRE_ADMIN_TOKEN` : un fichier CSV s'ouvre dans Excel.
Ajouter `&format=json` pour le format JSON.

## Anti-doublons

- Chaque appareil reçoit un identifiant aléatoire gardé dans le navigateur : une seule réponse par identifiant est enregistrée.
- Garde-fou large : 10 envois par heure et par connexion maximum (modifiable dans `functions/api/submit.js`).
- Une personne qui change de navigateur ou vide ses données peut répondre de nouveau : le filtre limite les doublons, il ne les supprime pas tous.
- Aucune adresse IP n'est stockée en clair.
