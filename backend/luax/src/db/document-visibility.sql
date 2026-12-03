-- Migration 12: who sees each committee document, several study guides, conference rules and committee
-- rules, and the Mesa's correction as a new version of the position paper.
--   · publico: a study guide is public (its committee reads it) or private (only the Mesa and the
--     organization); a position paper is public (its whole committee) or private (the Mesa, the
--     organization and its own delegation). Guides were readable by the whole conference, so the
--     existing ones start public; papers were private and stay so.
--   · guia: several per committee (the one-guide index goes).
--   · normas: one file for the whole conference (no committee), uploaded by the organization.
--   · normas_comite: at most one file of special rules per committee (organization or chairs).
--   · correccion goes: the Mesa's corrected file now replaces the paper itself, so each delegation has
--     one file. An existing correction becomes the paper's newest version; the paper's previous file
--     is then named by no row and the hourly sweep deletes it.
-- Rollback to schema 11: delete the 'normas' and 'normas_comite' rows and all but one guide per
-- committee, recreate documentos_una_guia (see documents.sql), DELETE FROM openmun_schema_versions
-- WHERE version=12 and start the previous release. It ignores publico (all guides become visible to
-- the conference again) and every paper keeps its newest file.
ALTER TABLE documentos ADD COLUMN publico boolean NOT NULL DEFAULT false;
UPDATE documentos SET publico = true WHERE tipo = 'guia';

-- The correction's file, name and uploader become the paper's; the paper counts one more version
-- and stays reviewed. Its feedback (comentario) is kept.
WITH correction AS (DELETE FROM documentos WHERE tipo = 'correccion' RETURNING *)
UPDATE documentos AS paper SET archivo = correction.archivo, nombre_archivo = correction.nombre_archivo,
  mime = correction.mime, tamano = correction.tamano, sha256 = correction.sha256, version = paper.version + 1,
  estado = 'revisado', subido_por_rol = correction.subido_por_rol, subido_por = correction.subido_por,
  subido_en = correction.subido_en, actualizado_en = greatest(paper.actualizado_en, correction.actualizado_en)
FROM correction
WHERE paper.tipo = 'posicion' AND paper.comite_id = correction.comite_id AND lower(paper.pais) = lower(correction.pais);

ALTER TABLE documentos DROP CONSTRAINT documentos_tipo_check, DROP CONSTRAINT documentos_check;
ALTER TABLE documentos ALTER COLUMN comite_id DROP NOT NULL;
ALTER TABLE documentos ADD CONSTRAINT documentos_tipo_check
  CHECK (tipo IN ('guia', 'posicion', 'resolucion', 'normas', 'normas_comite'));
ALTER TABLE documentos ADD CONSTRAINT documentos_forma_check CHECK (COALESCE(CASE tipo
  WHEN 'guia' THEN comite_id IS NOT NULL AND pais IS NULL AND estado IS NULL
  WHEN 'posicion' THEN comite_id IS NOT NULL AND pais IS NOT NULL AND estado IN ('pendiente', 'revisado', 'aprobado')
  WHEN 'resolucion' THEN comite_id IS NOT NULL AND titulo IS NOT NULL AND estado IN ('borrador', 'aprobada')
  WHEN 'normas' THEN comite_id IS NULL AND pais IS NULL AND estado IS NULL
  WHEN 'normas_comite' THEN comite_id IS NOT NULL AND pais IS NULL AND estado IS NULL
END, false));

DROP INDEX documentos_una_guia;
DROP INDEX documentos_una_correccion;
CREATE UNIQUE INDEX documentos_unas_normas ON documentos(conferencia_id) WHERE tipo = 'normas';
CREATE UNIQUE INDEX documentos_unas_normas_comite ON documentos(comite_id) WHERE tipo = 'normas_comite';
