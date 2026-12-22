-- Migration 14: an index for each foreign key that had none.
-- Deleting a committee, a conference, a profile or a cloud account makes PostgreSQL look for the rows
-- that point to it, once per deleted row, and without an index each look reads the whole table. With
-- 4,800 open sessions, deleting a committee of 200 delegations took about 80 ms and now takes 5; the
-- cost grew with the number of sessions, and the single process answers everyone else meanwhile.
-- mensajes(comite_id) is already the start of mensajes_comite_backup_id.
-- test/integrity.test.js fails if a new foreign key arrives without its index.
-- Rollback to schema 13: DELETE FROM openmun_schema_versions WHERE version=14 and start the previous
-- release; the indexes can stay (they change no result).
CREATE INDEX IF NOT EXISTS perfiles_comite ON perfiles(comite_id) WHERE comite_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS checklist_comite ON checklist_staff(comite_id) WHERE comite_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sesiones_conferencia ON sesiones(conferencia_id);
CREATE INDEX IF NOT EXISTS sesiones_comite ON sesiones(comite_id) WHERE comite_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sesiones_perfil ON sesiones(perfil_id) WHERE perfil_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sesiones_cuenta_nube ON sesiones(cuenta_nube_id) WHERE cuenta_nube_id IS NOT NULL;
