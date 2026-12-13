# Base de données D1 : migrations

Une migration est un petit fichier SQL numéroté qui fait **une** évolution de la base.
Le dossier `migrations/` est l'historique complet : lire les fichiers dans l'ordre raconte comment la base est devenue ce qu'elle est.

## Règles
1. Pour changer la base, ajoutez un **nouveau** fichier avec le numéro suivant (`0002_nom_court.sql`, `0003_...`).
2. Ne modifiez jamais un fichier déjà appliqué : corrigez avec une nouvelle migration.
3. Commencez chaque fichier par un commentaire : ce qui change et pourquoi.
4. Appliquez la migration **avant** de déployer le code qui en dépend.
5. Ajoutez une ligne au journal ci-dessous.

## Appliquer une migration
- **Console Cloudflare** : Storage & Databases > D1 > votre base > Console. Collez le fichier et exécutez, dans l'ordre des numéros.
- **Ligne de commande**, depuis ce dossier : `npx wrangler d1 migrations apply qcm-etudemarcher --remote`
  Wrangler retient les fichiers déjà appliqués et n'exécute que les nouveaux. Mélangez les deux méthodes avec prudence : ne passez pas par wrangler pour un fichier déjà collé à la main sans en vérifier l'état.

## Si les tables existent déjà
Si vous aviez exécuté une ancienne version du schéma, vérifiez la table des administrateurs : `PRAGMA table_info(admins);`
Si la colonne `role` manque, exécutez d'abord : `ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';`
Le fichier 0001 peut ensuite être exécuté sans risque.

## Journal
| N° | Fichier | Contenu |
|---|---|---|
| 0001 | `0001_creation_tables.sql` | Tables `admins` (avec rôle), `questionnaires`, `questions`, `reponses` |
