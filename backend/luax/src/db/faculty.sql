-- Migration 10: faculty advisors and teams on profiles.
-- A delegation profile may name its team (school or institution). A faculty profile belongs to no
-- committee and always names its team: its personal code opens that team's performance and nothing
-- else of the conference beyond what an observer reads.
-- Rollback to schema 9 (backend stopped): DELETE FROM perfiles WHERE rol='faculty'; then drop the
-- checks added here, restore the three checks of profiles.sql, DROP the column equipo and
-- DELETE FROM openmun_schema_versions WHERE version=10 before starting the previous release.
ALTER TABLE perfiles ADD COLUMN equipo text CHECK (equipo IS NULL OR length(equipo) BETWEEN 1 AND 128);

-- The role checks of migration 6 were created without names; drop them by what they test.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.perfiles'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%rol%'
  LOOP
    EXECUTE format('ALTER TABLE public.perfiles DROP CONSTRAINT %I', item.conname);
  END LOOP;
END
$$;

ALTER TABLE perfiles
  ADD CONSTRAINT perfiles_rol CHECK (rol IN ('org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'faculty')),
  ADD CONSTRAINT perfiles_sin_comite CHECK (rol NOT IN ('org', 'faculty') OR comite_id IS NULL),
  ADD CONSTRAINT perfiles_con_comite CHECK (rol IN ('org', 'staff', 'faculty') OR comite_id IS NOT NULL),
  ADD CONSTRAINT perfiles_pais CHECK (rol = 'delegate' OR pais IS NULL),
  ADD CONSTRAINT perfiles_equipo CHECK (rol IN ('delegate', 'faculty') OR equipo IS NULL),
  ADD CONSTRAINT perfiles_equipo_faculty CHECK (rol <> 'faculty' OR equipo IS NOT NULL);
