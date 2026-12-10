-- Migration 009 — Suppression de l'ancienne table bar_config
-- (remplacée par bar_evenements.service_ouvert / message_ferme depuis 007). Idempotent.
drop table if exists bar_config;
