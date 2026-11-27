-- Migration 7: committee documents (study guide, position papers and their corrections, resolutions).
-- The files live on disk under DOCUMENTS_DIR/<conferencia_id>/<archivo>; this table holds what they are,
-- who may see them and their review state. Deleting a committee or a conference removes its rows, and
-- the hourly sweep (src/services/documents.js) then deletes the files no row names any more.
CREATE TABLE documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conferencia_id varchar(64) NOT NULL REFERENCES conferencias(id) ON DELETE CASCADE,
  comite_id varchar(64) NOT NULL REFERENCES comites(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('guia', 'posicion', 'correccion', 'resolucion')),
  -- The delegation of a position paper and its correction; the submitting delegation of a resolution
  -- (null when the Mesa, Secretariat or organization uploaded it).
  pais text CHECK (pais IS NULL OR length(pais) BETWEEN 1 AND 128),
  titulo text CHECK (titulo IS NULL OR length(titulo) BETWEEN 1 AND 200),
  archivo text NOT NULL UNIQUE CHECK (archivo ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  nombre_archivo text NOT NULL CHECK (length(nombre_archivo) BETWEEN 1 AND 120),
  mime text NOT NULL,
  tamano bigint NOT NULL CHECK (tamano > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  estado text,
  comentario text CHECK (comentario IS NULL OR length(comentario) <= 4000),
  subido_por_rol text NOT NULL,
  subido_por text NOT NULL,
  subido_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (COALESCE(CASE tipo
    WHEN 'guia' THEN pais IS NULL AND estado IS NULL
    WHEN 'posicion' THEN pais IS NOT NULL AND estado IN ('pendiente', 'revisado', 'aprobado')
    WHEN 'correccion' THEN pais IS NOT NULL AND estado IS NULL
    WHEN 'resolucion' THEN titulo IS NOT NULL AND estado IN ('borrador', 'aprobada')
  END, false))
);

-- One study guide per committee, one position paper and one correction per delegation.
CREATE UNIQUE INDEX documentos_una_guia ON documentos(comite_id) WHERE tipo = 'guia';
CREATE UNIQUE INDEX documentos_una_posicion ON documentos(comite_id, lower(pais)) WHERE tipo = 'posicion';
CREATE UNIQUE INDEX documentos_una_correccion ON documentos(comite_id, lower(pais)) WHERE tipo = 'correccion';
-- One approved resolution per committee. A partial unique index checked at the end of the statement
-- (deferred), so approving one draft and returning the previous one to draft is a single UPDATE: an
-- immediate unique index would refuse it whenever the new row happened to be written first.
ALTER TABLE documentos ADD CONSTRAINT documentos_una_resolucion_aprobada
  EXCLUDE USING btree (comite_id WITH =) WHERE (tipo = 'resolucion' AND estado = 'aprobada')
  DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX documentos_comite ON documentos(comite_id, tipo);
CREATE INDEX documentos_conferencia ON documentos(conferencia_id);
CREATE INDEX documentos_borradores ON documentos(actualizado_en) WHERE tipo = 'resolucion' AND estado = 'borrador';

-- Uploads, replacements and reviews count as conference activity (the one-year retention).
CREATE TRIGGER document_activity AFTER INSERT OR UPDATE ON documentos
FOR EACH ROW EXECUTE FUNCTION touch_conference_activity();
