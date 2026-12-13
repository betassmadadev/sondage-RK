-- Migration 0006 : image d'aperçu de chaque sondage (1200 × 630), affichée par WhatsApp, Facebook, etc.
-- quand on partage le lien /q/<adresse>. Dessinée par l'administration, gardée ici en BLOB (JPEG).
-- Sans image, le site public sert l'image générique public/apercu.jpg.
-- Ajout seul : sans risque pour l'ancien code. Peut être exécutée plusieurs fois (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS apercus (
  questionnaire_id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  data BLOB NOT NULL,
  maj INTEGER NOT NULL
);
