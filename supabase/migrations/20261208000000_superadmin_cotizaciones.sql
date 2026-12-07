-- Terra · Sprint 5: logo de la marca en la base y bitácora de cotizaciones.
--
-- El logo se sube desde /superadmin y se guarda aquí (máx. ~300 KB, PNG/JPEG/WebP)
-- para no depender de Supabase Storage. Se sirve en /api/logo/<tenant>?v=<version>.

ALTER TABLE tenants ADD COLUMN logo_data BYTEA;
ALTER TABLE tenants ADD COLUMN logo_tipo VARCHAR(30)
  CHECK (logo_tipo IS NULL OR logo_tipo IN ('image/png', 'image/jpeg', 'image/webp'));
ALTER TABLE tenants ADD COLUMN logo_version INT NOT NULL DEFAULT 0;
ALTER TABLE tenants ADD CONSTRAINT logo_completo CHECK ((logo_data IS NULL) = (logo_tipo IS NULL));
ALTER TABLE tenants ADD CONSTRAINT logo_tamano CHECK (logo_data IS NULL OR octet_length(logo_data) <= 307200);

-- Cada cotización en PDF que emite un vendedor o admin. El id es el folio.
CREATE TABLE cotizaciones (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id VARCHAR(63) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    proyecto_id UUID REFERENCES proyectos(id) ON DELETE SET NULL,
    clave_terreno VARCHAR(50) NOT NULL,
    usuario_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    cliente VARCHAR(255),
    area_m2 NUMERIC(12,2) NOT NULL,
    precio_m2 NUMERIC(12,2) NOT NULL,
    total NUMERIC(14,2) NOT NULL,
    enganche_pct NUMERIC(5,2),
    meses INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_cotizaciones_tenant ON cotizaciones (tenant_id, created_at DESC);

ALTER TABLE cotizaciones ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON cotizaciones FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON cotizaciones FROM authenticated;
  END IF;
END $$;
