-- Migration 0005 : réglages des QCM et zone libre de fin.
-- qcm_reglages : un JSON par QCM (date de clôture automatique, zone libre, réglages de chaque question par position :
--   texte d'aide, question facultative, libellé du choix « Autre », nombre maximum de réponses, choix mélangés).
-- commentaires : ce que la personne écrit dans la zone libre, rattaché à sa réponse. Ce n'est pas une question :
--   les statistiques des questions ne changent pas.
-- Ajout seul : sans risque pour l'ancien code. Peut être exécutée plusieurs fois (IF NOT EXISTS).
-- Le code crée aussi ces tables au besoin.

CREATE TABLE IF NOT EXISTS qcm_reglages (
  questionnaire_id INTEGER PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS commentaires (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  questionnaire_id INTEGER NOT NULL,
  reponse_id INTEGER NOT NULL,
  texte TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_commentaires_qcm ON commentaires (questionnaire_id, id);
