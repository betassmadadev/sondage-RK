-- Migration 0004 : bibliothèque d'illustrations des profils (unDraw, Open Doodles, vos propres images).
-- Les images sont gardées dans la base (BLOB, 1,5 Mo au plus chacune) : pas besoin de R2.
-- Un profil de bilan pointe vers une illustration par son numéro (champ « illustration » du JSON de la table bilans).
-- Ajout seul : sans risque pour l'ancien code. Peut être exécutée plusieurs fois (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS illustrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  taille INTEGER NOT NULL,
  data BLOB NOT NULL,
  ajoute_par TEXT,
  ajoute_le INTEGER NOT NULL
);
