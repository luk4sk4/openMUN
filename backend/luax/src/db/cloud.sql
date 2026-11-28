-- Migration 8: cloud saves ("Guardar en la nube"), moved here from Supabase.
-- A cloud account is a name and a password, separate from conferences: a Mesa working on its own
-- laptop keeps copies of its session under it. Its sessions live in `sesiones` like every other
-- (role 'cloud', no conference), so the realtime gateway serves them.

-- clave: the account name reduced to [a-z0-9-] exactly as the old Supabase accounts were
-- ("MUN Madrid 2026!" → "mun-madrid-2026"), so imported accounts sign in with the same name.
-- password_hash: scrypt like every PIN; an account imported from Supabase keeps its bcrypt hash
-- until its first sign-in, which replaces it with scrypt.
CREATE TABLE cuentas_nube (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clave varchar(255) NOT NULL UNIQUE CHECK (clave ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nombre varchar(255) NOT NULL CHECK (length(btrim(nombre)) > 0),
  password_hash text NOT NULL CHECK (password_hash ~ '^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$'
    OR password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'),
  creado_en timestamptz NOT NULL DEFAULT now(),
  -- Last save or deletion of one of its committees. Retention (db/cleanup.js): a save goes one year
  -- after its own last change; an account with no saves goes one year after this.
  ultimo_cambio timestamptz NOT NULL DEFAULT now()
);

-- One saved session per account and name: saving under a name already used replaces it.
CREATE TABLE comites_nube (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cuenta_id uuid NOT NULL REFERENCES cuentas_nube(id) ON DELETE CASCADE,
  nombre varchar(255) NOT NULL CHECK (length(btrim(nombre)) > 0),
  datos jsonb NOT NULL CHECK (jsonb_typeof(datos) = 'object'),
  -- Bytes of `datos` as the browser sent it, so listing never reads the documents themselves.
  tamano integer NOT NULL CHECK (tamano > 0),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, nombre)
);
CREATE INDEX comites_nube_lista ON comites_nube(cuenta_id, actualizado_en DESC);

-- A session belongs to a conference or to a cloud account, never both.
ALTER TABLE sesiones ALTER COLUMN conferencia_id DROP NOT NULL,
  ADD COLUMN cuenta_nube_id uuid REFERENCES cuentas_nube(id) ON DELETE CASCADE,
  ADD CONSTRAINT sesiones_conferencia_o_nube CHECK ((conferencia_id IS NULL) <> (cuenta_nube_id IS NULL));
