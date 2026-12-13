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
- **À la main, Console Cloudflare** : Storage & Databases > D1 > votre base > Console. Collez le fichier et exécutez, dans l'ordre des numéros.
- **À la main, ligne de commande**, depuis ce dossier : `npx wrangler d1 migrations apply qcm-etudemarcher --remote`
  Wrangler retient les fichiers déjà appliqués et n'exécute que les nouveaux. Mélangez les deux méthodes avec prudence : ne passez pas par wrangler pour un fichier déjà collé à la main sans en vérifier l'état.

- **Automatique, à chaque déploiement** : le projet Cloudflare `qcm-admin` applique les nouvelles migrations juste avant de se déployer (voir INSTALLATION.md, étape 3). Si une migration échoue, le déploiement s'arrête et l'ancienne version reste en ligne.
  Cloudflare ne le fait pas tout seul : c'est la commande de déploiement qui l'ajoute.

**Écrire des migrations compatibles** : le site public et l'administration se déploient en même temps, donc pendant quelques secondes l'ancien code tourne sur la nouvelle base. Préférez les changements qui ajoutent (nouvelle table, nouvelle colonne avec une valeur par défaut) et évitez de renommer ou supprimer en une seule étape.
**Filet de sécurité** : D1 garde l'historique de la base et permet de la restaurer à un moment précis (onglet Time Travel de la base).

## Si les tables existent déjà
Si vous aviez exécuté une ancienne version du schéma, vérifiez la table des administrateurs : `PRAGMA table_info(admins);`
Si la colonne `role` manque, exécutez d'abord : `ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'admin';`
Le fichier 0001 peut ensuite être exécuté sans risque.

## Journal
| N° | Fichier | Contenu |
|---|---|---|
| 0001 | `0001_creation_tables.sql` | Tables `admins` (avec rôle), `questionnaires`, `questions`, `reponses` |
| 0002 | `0002_bilans.sql` | Table `bilans` (profils et liens choix → profil de chaque QCM) |
| 0003 | `0003_ia_roue.sql` | Table `ia_roue` : modèles IA mis en pause par la roue de l'administration |
| 0004 | `0004_illustrations.sql` | Table `illustrations` : bibliothèque d'images des profils (unDraw, Open Doodles…), gardées en BLOB |
| 0005 | `0005_reglages_commentaires.sql` | Tables `qcm_reglages` (clôture automatique, zone libre, réglages de chaque question) et `commentaires` (textes de la zone libre) |
| 0006 | `0006_apercus.sql` | Table `apercus` : image d'aperçu (JPEG 1200 × 630) de chaque sondage pour le partage du lien |
| 0007 | `0007_refaits.sql` | Table `refaits` : combien de fois un appareil qui avait déjà répondu a refait le sondage (réponses non comptées) |
