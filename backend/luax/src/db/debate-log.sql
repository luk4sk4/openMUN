-- Migration 9: write-ahead log of debate actions. Additive only: one new table.
-- A vote or a chair's action is acknowledged once it is stored here (one multi-row INSERT for every
-- action applied in the same moment), not when the debounced snapshot of the whole state is written
-- seconds later. Loading a committee replays, in order and with the shared rules, the actions newer
-- than its stored snapshot (comites.debate_revision); each snapshot write deletes the ones it covers.
-- Rollback to schema 8: DELETE FROM openmun_schema_versions WHERE version=9 and start the previous
-- release (it ignores this table); DROP TABLE acciones_debate once nothing needs it.
CREATE TABLE acciones_debate (
  comite_id varchar(64) NOT NULL REFERENCES comites(id) ON DELETE CASCADE,
  -- The revision the action produced: one per action, in the committee's order.
  revision bigint NOT NULL CHECK (revision > 0),
  -- The action as the shared rules apply it: { type, payload, id, at }.
  accion jsonb NOT NULL CHECK (jsonb_typeof(accion) = 'object'),
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comite_id, revision)
);
