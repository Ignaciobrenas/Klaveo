-- Migracion 001: Esquema completo inicial de Klaveo con seguridad a nivel de fila (RLS)
-- Todas las columnas con sufijo _enc contienen texto cifrado producido en el cliente (zero-knowledge).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Usuarios y material criptografico envuelto
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  auth_hash TEXT NOT NULL,
  kdf_params JSONB NOT NULL,
  protected_user_key TEXT NOT NULL,
  public_key TEXT NOT NULL,
  protected_private_key TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Dispositivos y sesiones con rotacion de token de refresco
CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  last_ip TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  replaced_by UUID REFERENCES sessions(id),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Segundo factor de autenticacion (TOTP, WebAuthn y codigos de recuperacion)
CREATE TABLE IF NOT EXISTS two_factor (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('totp', 'webauthn', 'recovery')),
  secret_enc TEXT NOT NULL,
  enabled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Organizaciones, miembros, colecciones y grupos
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  billing_email TEXT NOT NULL,
  policies JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS org_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'manager', 'member', 'auditor')),
  status TEXT NOT NULL CHECK (status IN ('invited', 'accepted', 'confirmed', 'revoked')),
  org_key_enc TEXT,
  recovery_enrolled BOOLEAN NOT NULL DEFAULT FALSE,
  recovery_key_enc TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, email)
);

CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name_enc TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  external_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES org_members(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, member_id)
);

-- Carpetas y elementos cifrados de la boveda
CREATE TABLE IF NOT EXISTS folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name_enc TEXT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ciphers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('login', 'card', 'identity', 'note')),
  key_enc TEXT NOT NULL,
  data_enc TEXT NOT NULL,
  favorite BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  revision BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cipher_folders (
  cipher_id UUID NOT NULL REFERENCES ciphers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  PRIMARY KEY (cipher_id, user_id)
);

CREATE TABLE IF NOT EXISTS collection_ciphers (
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  cipher_id UUID NOT NULL REFERENCES ciphers(id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, cipher_id)
);

CREATE TABLE IF NOT EXISTS collection_members (
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES org_members(id) ON DELETE CASCADE,
  permission TEXT NOT NULL CHECK (permission IN ('view', 'view_hidden', 'edit', 'manage')),
  PRIMARY KEY (collection_id, member_id)
);

CREATE TABLE IF NOT EXISTS attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cipher_id UUID NOT NULL REFERENCES ciphers(id) ON DELETE CASCADE,
  file_name_enc TEXT NOT NULL,
  size BIGINT NOT NULL,
  storage_key TEXT NOT NULL,
  key_enc TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Envios temporales (Sends), acceso de emergencia, auditoria, SSO y SCIM
CREATE TABLE IF NOT EXISTS sends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('text', 'file')),
  data_enc TEXT NOT NULL,
  password_hash TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  max_access INTEGER NOT NULL DEFAULT 5,
  access_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grantor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grantee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  grantee_email TEXT NOT NULL,
  wait_days INTEGER NOT NULL DEFAULT 7,
  status TEXT NOT NULL CHECK (status IN ('invited', 'accepted', 'confirmed', 'recovery_initiated', 'recovery_approved', 'revoked')),
  key_enc TEXT,
  requested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip TEXT,
  device TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sso_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  protocol TEXT NOT NULL CHECK (protocol IN ('oidc', 'saml')),
  settings_enc TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scim_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indices de rendimiento por usuario, organizacion, revision y papelera
CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_folders_user_rev ON folders(user_id, revision);
CREATE INDEX IF NOT EXISTS idx_ciphers_user_rev ON ciphers(user_id, revision);
CREATE INDEX IF NOT EXISTS idx_ciphers_org_rev ON ciphers(org_id, revision);
CREATE INDEX IF NOT EXISTS idx_ciphers_deleted ON ciphers(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_org_members_org_user ON org_members(org_id, user_id);
CREATE INDEX IF NOT EXISTS idx_events_org_created ON events(org_id, created_at DESC);

-- Segunda barrera de aislamiento multi-organizacion mediante Row-Level Security (RLS)
ALTER TABLE ciphers ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS klaveo_ciphers_isolation ON ciphers;
CREATE POLICY klaveo_ciphers_isolation ON ciphers
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR user_id::text = current_setting('app.current_user_id', true)
    OR org_id IN (
      SELECT org_id FROM org_members
      WHERE user_id::text = current_setting('app.current_user_id', true)
        AND status = 'confirmed'
    )
  );

DROP POLICY IF EXISTS klaveo_collections_isolation ON collections;
CREATE POLICY klaveo_collections_isolation ON collections
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR org_id IN (
      SELECT org_id FROM org_members
      WHERE user_id::text = current_setting('app.current_user_id', true)
        AND status = 'confirmed'
    )
  );

DROP POLICY IF EXISTS klaveo_events_isolation ON events;
CREATE POLICY klaveo_events_isolation ON events
  USING (
    current_setting('app.current_user_id', true) IS NULL
    OR org_id IN (
      SELECT org_id FROM org_members
      WHERE user_id::text = current_setting('app.current_user_id', true)
        AND status = 'confirmed'
        AND role IN ('owner', 'admin', 'auditor')
    )
  );
