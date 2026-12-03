-- Migration 13: an index for reading a conference's notices.
-- Notices and committee notes share the table mensajes. The list of notices (notices.list) is read
-- by every screen that shows them, again each time a phone wakes up, and filtered by tipo_aviso,
-- which no index held: each read went through every note of the conference, and a conference
-- collects tens of thousands over its days. With 100,000 notes the read took 12 ms instead of
-- 1.3 ms (docs/RESULTADOS_CARGA.md, «Optimización de diciembre de 2026»).
-- Rollback to schema 12: DELETE FROM openmun_schema_versions WHERE version=13 and start the previous
-- release; the index can stay (it changes no result) or go with DROP INDEX mensajes_avisos.
CREATE INDEX IF NOT EXISTS mensajes_avisos ON mensajes(conferencia_id, creado_en DESC, id DESC)
  WHERE tipo_aviso IS NOT NULL;
