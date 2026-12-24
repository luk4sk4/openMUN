-- Migration 15: sponsors and signatories of draft resolutions, and how many each committee asks for.
--   · documentos.avales: { <delegation, trimmed and in lower case>: { pais, tipo: 'patrocina'|'firma' } }.
--     A column and not a child table: renaming a delegation deletes its documents and inserts them
--     again (moveDocuments in src/services/documents.js), and a cascading key would lose every
--     signature. The delegation that uploaded the draft is its sponsor through documentos.pais, so
--     it is not repeated here and existing drafts need no backfill.
--   · comites.minimo_avales: the minimum the Mesa set; NULL is the automatic one (20 % of the
--     delegations present, rounded up, at least 1).
-- Both need the column grants of app-grants.sql before the release starts.
-- Rollback to schema 14: DELETE FROM openmun_schema_versions WHERE version=15 and start the previous
-- release, which ignores both columns (they may stay, with the signatures they hold). A later
-- migration needs them gone first: ALTER TABLE documentos DROP COLUMN avales;
-- ALTER TABLE comites DROP COLUMN minimo_avales; this deletes every signature.
ALTER TABLE documentos ADD COLUMN avales jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(avales) = 'object');
ALTER TABLE comites ADD COLUMN minimo_avales smallint CHECK (minimo_avales BETWEEN 1 AND 200);
