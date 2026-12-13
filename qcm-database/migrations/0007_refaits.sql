-- Migration 0007 : sondages refaits.
-- Un appareil qui a déjà répondu peut refaire le sondage (et revoir son bilan), mais sa nouvelle réponse
-- n'est pas comptée dans les résultats : on compte seulement combien de fois il l'a refait.
-- Ajout seul : sans risque pour l'ancien code. Peut être exécutée plusieurs fois (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS refaits (
  questionnaire_id INTEGER NOT NULL,
  device_id TEXT NOT NULL,
  fois INTEGER NOT NULL DEFAULT 0,
  dernier INTEGER NOT NULL,
  PRIMARY KEY (questionnaire_id, device_id)
);
