-- Migration 6: individual profiles, durable sessions and profile-only conferences.
ALTER TABLE conferencias ADD COLUMN solo_perfiles boolean NOT NULL DEFAULT false;
ALTER TABLE mensajes ALTER COLUMN emisor_id TYPE text, ALTER COLUMN destino_id TYPE text;

-- Shared chair sessions now carry their committee so two committees never share an identity.
UPDATE mensajes SET emisor_id = 'chair:' || comite_id
WHERE emisor_rol = 'chair' AND emisor_id = 'chair' AND comite_id IS NOT NULL;

CREATE TABLE perfiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conferencia_id varchar(64) NOT NULL REFERENCES conferencias(id) ON DELETE CASCADE,
  comite_id varchar(64) REFERENCES comites(id) ON DELETE CASCADE,
  rol text NOT NULL CHECK (rol IN ('org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate')),
  nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 128),
  pais text CHECK (pais IS NULL OR length(pais) BETWEEN 1 AND 128),
  codigo_hmac text NOT NULL UNIQUE,
  revocado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (rol <> 'org' OR comite_id IS NULL),
  CHECK (rol IN ('org', 'staff') OR comite_id IS NOT NULL),
  CHECK (rol = 'delegate' OR pais IS NULL)
);
CREATE INDEX perfiles_alcance ON perfiles(conferencia_id, comite_id, rol);

CREATE TABLE sesiones (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  conferencia_id varchar(64) NOT NULL REFERENCES conferencias(id) ON DELETE CASCADE,
  comite_id varchar(64) REFERENCES comites(id) ON DELETE CASCADE,
  perfil_id uuid REFERENCES perfiles(id) ON DELETE CASCADE,
  rol text NOT NULL,
  usuario_id text NOT NULL,
  pais text,
  nombre text,
  expira_en timestamptz NOT NULL
);
CREATE INDEX sesiones_expira ON sesiones(expira_en);

-- Activity tracking per statement instead of per row: a burst of hundreds of notes or an import
-- of thousands of profiles updates each conference once, not once per row.
CREATE FUNCTION touch_conference_activity_rows() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.conferencias SET ultimo_cambio = GREATEST(ultimo_cambio, statement_timestamp())
  WHERE id IN (SELECT DISTINCT conferencia_id FROM changed_rows);
  RETURN NULL;
END
$$;
DROP TRIGGER message_activity ON mensajes;
CREATE TRIGGER message_insert_activity AFTER INSERT ON mensajes REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION touch_conference_activity_rows();
CREATE TRIGGER message_update_activity AFTER UPDATE ON mensajes REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION touch_conference_activity_rows();
CREATE TRIGGER profile_insert_activity AFTER INSERT ON perfiles REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION touch_conference_activity_rows();
CREATE TRIGGER profile_update_activity AFTER UPDATE ON perfiles REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION touch_conference_activity_rows();
