-- Migration 16: position papers that reached the Mesa by another route (email, on paper).
--   · documentos.recibido: the Mesa or the organization uploaded this version in the delegation's name.
--     subido_por_rol says who uploaded a file, but not whether it is the delegation's own text or the
--     Mesa's correction of it. Existing papers stay as they were: false.
-- Needs the column grant of app-grants.sql before the release starts.
-- Rollback to schema 15: DELETE FROM openmun_schema_versions WHERE version=16 and start the previous
-- release, which ignores the column.
ALTER TABLE documentos ADD COLUMN IF NOT EXISTS recibido boolean NOT NULL DEFAULT false;
