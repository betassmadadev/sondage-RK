-- Migration 0001 : création des tables (état de départ).
-- Tables : admins (équipe et rôles), questionnaires, questions, reponses.
-- Peut être exécutée sans risque plusieurs fois (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS admins (
  email TEXT PRIMARY KEY,
  added_at INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin'
);
CREATE TABLE IF NOT EXISTS questionnaires (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  titre TEXT NOT NULL,
  statut TEXT NOT NULL DEFAULT 'brouillon',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  questionnaire_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  texte TEXT NOT NULL,
  multiple INTEGER NOT NULL DEFAULT 0,
  autre INTEGER NOT NULL DEFAULT 0,
  options TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_questions_qcm ON questions (questionnaire_id, position);
CREATE TABLE IF NOT EXISTS reponses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  questionnaire_id INTEGER NOT NULL,
  device_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  UNIQUE (questionnaire_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_reponses_ip ON reponses (ip_hash, created_at);
