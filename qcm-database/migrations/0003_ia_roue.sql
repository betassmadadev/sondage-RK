-- Migration 0003 : roue des modèles IA (Workers AI) de l'administration.
-- Mémorise les modèles mis en pause (quota atteint, modèle payant, saturé...) pour passer directement au suivant.
-- Ajout seul : sans risque pour l'ancien code. Peut être exécutée plusieurs fois (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS ia_roue (
  modele TEXT PRIMARY KEY,
  pause_jusqua INTEGER NOT NULL,
  raison TEXT NOT NULL,
  mis_a_jour INTEGER NOT NULL
);
