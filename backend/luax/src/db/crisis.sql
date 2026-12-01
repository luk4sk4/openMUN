-- Migration 11: the crisis room on the server. Additive only: three new tables.
-- Until now each browser kept its own crisis events and simulated clock (localStorage) and only a
-- new alert crossed the room. The server now holds one crisis per committee: events, prepared
-- events, the clock, what is on screen and who received each event (comites_crisis.estado, see
-- src/realtime/handlers/crisis.js). Delegations' replies are messages and go one calendar month
-- after they were sent, like notes (src/db/cleanup.js). Images go with their committee.
-- Rollback to schema 10: DELETE FROM openmun_schema_versions WHERE version=11 and start the previous
-- release (it ignores these tables); DROP TABLE crisis_respuestas, crisis_imagenes, comites_crisis
-- once nothing needs them.
CREATE TABLE comites_crisis (
  comite_id varchar(64) PRIMARY KEY REFERENCES comites(id) ON DELETE CASCADE,
  estado jsonb NOT NULL CHECK (jsonb_typeof(estado) = 'object'),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE crisis_respuestas (
  id bigserial PRIMARY KEY,
  comite_id varchar(64) NOT NULL REFERENCES comites(id) ON DELETE CASCADE,
  suceso_id text NOT NULL CHECK (length(suceso_id) BETWEEN 1 AND 64),
  pais text NOT NULL CHECK (length(pais) BETWEEN 1 AND 128),
  texto text NOT NULL CHECK (length(texto) BETWEEN 1 AND 1000),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crisis_respuestas_comite ON crisis_respuestas(comite_id, creado_en);

CREATE TABLE crisis_imagenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comite_id varchar(64) NOT NULL REFERENCES comites(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  datos bytea NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 1048576),
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crisis_imagenes_comite ON crisis_imagenes(comite_id);
