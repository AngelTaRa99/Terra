-- Terra · script único de migraciones para el SQL Editor de Supabase.
-- Generado por scripts/db/build-migrations-bundle.sh; no editar a mano.
-- Seguro de repetir: cada migración se omite si ya está en
-- supabase_migrations.schema_migrations (mismo formato que usa `supabase db push`).

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text NOT NULL PRIMARY KEY,
  statements text[],
  name text
);
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements text[];
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name text;

-- ============ 20261204000000_init ============
DO $run$
DECLARE v_done boolean := false; v_sql text := $terra_m1$
-- Terra · esquema inicial (Sprint 1)
-- Aislamiento lógico por tenant_id. Todo acceso pasa por el servidor de Next.js
-- (conexión Postgres directa); RLS queda activado sin políticas para que las
-- llaves públicas de Supabase (anon/authenticated) no expongan nada.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE usuario_rol AS ENUM ('superadmin', 'admin', 'vendedor');
CREATE TYPE terreno_estado AS ENUM ('libre', 'en_visita', 'apartado', 'vendido');
CREATE TYPE lead_estado AS ENUM ('nuevo', 'contactado', 'descartado', 'convertido');

-- 1. TENANTS (reemplaza src/config/tenant.ts)
CREATE TABLE tenants (
    id VARCHAR(63) PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]*$'),
    nombre VARCHAR(255) NOT NULL,
    dominio VARCHAR(255) UNIQUE CHECK (dominio = lower(dominio)),
    tema JSONB NOT NULL DEFAULT '{"primary": "#059669", "secondary": "#0284c7",
        "accent": "#d97706", "mapBackground": "#F3F4F6"}'::jsonb,
    logo_url TEXT,
    email_contacto VARCHAR(255) NOT NULL,
    whatsapp VARCHAR(30),
    visita_timeout_min INT NOT NULL DEFAULT 30 CHECK (visita_timeout_min >= 0),
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. USUARIOS
CREATE TABLE usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(63) REFERENCES tenants(id) ON DELETE CASCADE,
    nombre VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE CHECK (email = lower(email)),
    password_hash TEXT NOT NULL,                -- formato salt:hash (scrypt)
    rol usuario_rol NOT NULL DEFAULT 'vendedor',
    activo BOOLEAN NOT NULL DEFAULT true,
    session_version INT NOT NULL DEFAULT 0,     -- subirlo invalida sesiones abiertas (Sprint 2)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT tenant_requerido CHECK (rol = 'superadmin' OR tenant_id IS NOT NULL)
);

-- 3. PROYECTOS (fraccionamientos)
CREATE TABLE proyectos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(63) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    slug VARCHAR(100) NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]*$'),
    nombre VARCHAR(255) NOT NULL,
    kmz_path TEXT,                              -- archivo original en Storage (Sprint 4)
    centro JSONB NOT NULL,                      -- {"lat": 25.68, "lng": -100.31}
    publicado BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT proyecto_slug_unico UNIQUE (tenant_id, slug),
    CONSTRAINT proyecto_tenant_unico UNIQUE (id, tenant_id)
);

-- 4. TERRENOS
CREATE TABLE terrenos (
    proyecto_id UUID NOT NULL,
    tenant_id VARCHAR(63) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    clave VARCHAR(50) NOT NULL,                 -- name del Placemark: 'ALT-001'
    ubicacion JSONB NOT NULL,                   -- anillo SIN punto de cierre repetido
    area_m2 NUMERIC(12,2) NOT NULL CHECK (area_m2 > 0),
    perimetro_m NUMERIC(12,2) NOT NULL,
    medidas_lados NUMERIC(10,2)[] NOT NULL,
    precio_m2 NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (precio_m2 >= 0),
    estado terreno_estado NOT NULL DEFAULT 'libre',
    visita_expira_at TIMESTAMPTZ,
    actualizado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (proyecto_id, clave),
    -- El terreno siempre pertenece al mismo tenant que su proyecto.
    FOREIGN KEY (proyecto_id, tenant_id) REFERENCES proyectos(id, tenant_id) ON DELETE CASCADE,
    CONSTRAINT visita_solo_en_visita CHECK (estado = 'en_visita' OR visita_expira_at IS NULL)
);
CREATE INDEX idx_terrenos_tenant ON terrenos (tenant_id, proyecto_id);

-- 5. BITÁCORA DE ESTADOS (auditoría; se llena en el Sprint 2)
CREATE TABLE terreno_eventos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id VARCHAR(63) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    proyecto_id UUID NOT NULL,
    clave VARCHAR(50) NOT NULL,
    estado_anterior terreno_estado,
    estado_nuevo terreno_estado NOT NULL,
    usuario_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,  -- NULL = expiración automática
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (proyecto_id, clave) REFERENCES terrenos(proyecto_id, clave) ON DELETE CASCADE
);
CREATE INDEX idx_terreno_eventos_tenant ON terreno_eventos (tenant_id, created_at DESC);

-- 6. LEADS (prospectos del formulario público; Sprint 3)
CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(63) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    proyecto_id UUID REFERENCES proyectos(id) ON DELETE SET NULL,
    clave_terreno VARCHAR(50),
    nombre VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    telefono VARCHAR(30),
    mensaje TEXT,
    estado lead_estado NOT NULL DEFAULT 'nuevo',
    asignado_a UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT contacto_requerido CHECK (email IS NOT NULL OR telefono IS NOT NULL)
);
CREATE INDEX idx_leads_tenant ON leads (tenant_id, created_at DESC);

-- RLS: denegar por defecto
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE proyectos ENABLE ROW LEVEL SECURITY;
ALTER TABLE terrenos ENABLE ROW LEVEL SECURITY;
ALTER TABLE terreno_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

-- Los roles anon/authenticated solo existen en Supabase; en un Postgres local se omite.
DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
    END IF;
  END LOOP;
END $$;

$terra_m1$;
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261204000000') THEN
    RAISE NOTICE 'Migración 20261204000000_init ya registrada, se omite';
    RETURN;
  END IF;
  IF to_regclass('public.terra_migrations') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.terra_migrations WHERE version = ANY($1))' INTO v_done USING ARRAY['20261204000000_init', '20261204000000_init.sql'];
  END IF;
  IF v_done THEN
    RAISE NOTICE 'Migración 20261204000000_init ya aplicada con npm run migrate: solo se registra';
  ELSE
    EXECUTE v_sql;
  END IF;
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
  VALUES ('20261204000000', 'init', ARRAY[v_sql]);
END
$run$;

-- ============ 20261205000000_realtime_inventario ============
DO $run$
DECLARE v_done boolean := false; v_sql text := $terra_m2$
-- Terra · avisos en tiempo real del inventario (Supabase Realtime, Broadcast)
-- Cada cambio de estado de un terreno (incluidas las visitas que vencen) envía
-- un mensaje al canal público "terra:inventario:<tenant_id>". El mensaje solo
-- dice qué terreno cambió; el navegador vuelve a pedir el inventario por la API,
-- que ya filtra por tenant. El inventario de cada marca es público, así que el
-- aviso no expone nada que la API no muestre ya.
--
-- realtime.send solo existe en Supabase: en un Postgres sin Realtime (local, CI)
-- esta migración no hace nada y la app sigue con el refresco cada 15 s.

DO $mig$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'realtime' AND p.proname = 'send'
  ) THEN
    RAISE NOTICE 'realtime.send no existe: se omite el aviso en tiempo real';
    RETURN;
  END IF;

  CREATE OR REPLACE FUNCTION public.terra_avisar_cambio_terreno()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
  AS $fn$
  BEGIN
    BEGIN
      PERFORM realtime.send(
        jsonb_build_object(
          'proyecto_id', NEW.proyecto_id,
          'clave', NEW.clave,
          'estado', NEW.estado
        ),
        'terreno',
        'terra:inventario:' || NEW.tenant_id,
        false
      );
    EXCEPTION WHEN OTHERS THEN
      -- Un fallo de Realtime nunca debe deshacer el cambio de estado.
      RAISE WARNING 'terra: no se pudo enviar el aviso en tiempo real: %', SQLERRM;
    END;
    RETURN NULL;
  END
  $fn$;

  REVOKE EXECUTE ON FUNCTION public.terra_avisar_cambio_terreno() FROM PUBLIC;

  DROP TRIGGER IF EXISTS terra_terreno_cambio ON public.terrenos;
  CREATE TRIGGER terra_terreno_cambio
    AFTER UPDATE OF estado, visita_expira_at ON public.terrenos
    FOR EACH ROW
    WHEN (OLD.estado IS DISTINCT FROM NEW.estado
          OR OLD.visita_expira_at IS DISTINCT FROM NEW.visita_expira_at)
    EXECUTE FUNCTION public.terra_avisar_cambio_terreno();
END
$mig$;

$terra_m2$;
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261205000000') THEN
    RAISE NOTICE 'Migración 20261205000000_realtime_inventario ya registrada, se omite';
    RETURN;
  END IF;
  IF to_regclass('public.terra_migrations') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.terra_migrations WHERE version = ANY($1))' INTO v_done USING ARRAY['20261205000000_realtime_inventario', '20261205000000_realtime_inventario.sql'];
  END IF;
  IF v_done THEN
    RAISE NOTICE 'Migración 20261205000000_realtime_inventario ya aplicada con npm run migrate: solo se registra';
  ELSE
    EXECUTE v_sql;
  END IF;
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
  VALUES ('20261205000000', 'realtime_inventario', ARRAY[v_sql]);
END
$run$;

-- ============ 20261207000000_leads_reparto ============
DO $run$
DECLARE v_done boolean := false; v_sql text := $terra_m3$
-- Terra · reparto de prospectos por marca (Sprint 3)
-- Cada marca elige cómo llegan los prospectos del formulario público:
--   automatico: se asignan por turnos al vendedor activo que lleva más tiempo
--               sin recibir uno.
--   manual:     quedan en una bolsa que solo ve el admin, que los asigna.
--   bolsa:      quedan en una bolsa abierta; cualquier vendedor puede tomarlos.
-- En todos los modos, si el prospecto pregunta por un terreno que un vendedor
-- tiene en visita o apartado, se le asigna a ese vendedor.

CREATE TYPE leads_reparto AS ENUM ('automatico', 'manual', 'bolsa');

ALTER TABLE tenants ADD COLUMN leads_reparto leads_reparto NOT NULL DEFAULT 'manual';

ALTER TABLE leads ADD COLUMN asignado_at TIMESTAMPTZ;
UPDATE leads SET asignado_at = created_at WHERE asignado_a IS NOT NULL AND asignado_at IS NULL;

-- Huella (hash) de la IP de origen: limita envíos por IP aunque el servidor
-- corra en varias instancias. No guarda la IP en claro.
ALTER TABLE leads ADD COLUMN origen_hash VARCHAR(64);
CREATE INDEX idx_leads_origen ON leads (origen_hash, created_at DESC) WHERE origen_hash IS NOT NULL;

CREATE INDEX idx_leads_asignado ON leads (tenant_id, asignado_a, created_at DESC);

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

$terra_m3$;
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261207000000') THEN
    RAISE NOTICE 'Migración 20261207000000_leads_reparto ya registrada, se omite';
    RETURN;
  END IF;
  IF to_regclass('public.terra_migrations') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.terra_migrations WHERE version = ANY($1))' INTO v_done USING ARRAY['20261207000000_leads_reparto', '20261207000000_leads_reparto.sql'];
  END IF;
  IF v_done THEN
    RAISE NOTICE 'Migración 20261207000000_leads_reparto ya aplicada con npm run migrate: solo se registra';
  ELSE
    EXECUTE v_sql;
  END IF;
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
  VALUES ('20261207000000', 'leads_reparto', ARRAY[v_sql]);
END
$run$;

-- ============ 20261208000000_superadmin_cotizaciones ============
DO $run$
DECLARE v_done boolean := false; v_sql text := $terra_m4$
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

$terra_m4$;
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261208000000') THEN
    RAISE NOTICE 'Migración 20261208000000_superadmin_cotizaciones ya registrada, se omite';
    RETURN;
  END IF;
  IF to_regclass('public.terra_migrations') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.terra_migrations WHERE version = ANY($1))' INTO v_done USING ARRAY['20261208000000_superadmin_cotizaciones', '20261208000000_superadmin_cotizaciones.sql'];
  END IF;
  IF v_done THEN
    RAISE NOTICE 'Migración 20261208000000_superadmin_cotizaciones ya aplicada con npm run migrate: solo se registra';
  ELSE
    EXECUTE v_sql;
  END IF;
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
  VALUES ('20261208000000', 'superadmin_cotizaciones', ARRAY[v_sql]);
END
$run$;

-- ============ 20261209000000_ventas ============
DO $run$
DECLARE v_done boolean := false; v_sql text := $terra_m5$
-- Terra · Sprint 6: ventas con contrato y comprobante en PDF.
--
-- Cada venta guarda una copia de los datos del terreno, del proyecto y del
-- vendedor al momento de vender, para poder volver a imprimir el contrato y el
-- comprobante aunque después cambien precios, se reimporte el KMZ o se borre
-- el usuario. El id es el folio.

CREATE TYPE venta_estado AS ENUM ('activa', 'cancelada');
CREATE TYPE venta_forma_pago AS ENUM ('contado', 'plazos');

CREATE TABLE ventas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id VARCHAR(63) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    proyecto_id UUID REFERENCES proyectos(id) ON DELETE SET NULL,
    clave_terreno VARCHAR(50) NOT NULL,
    estado venta_estado NOT NULL DEFAULT 'activa',

    -- Vendedor (copia al momento de la venta).
    vendedor_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    vendedor_nombre VARCHAR(255) NOT NULL,
    vendedor_email VARCHAR(255) NOT NULL,

    -- Terreno (copia).
    proyecto_nombre VARCHAR(255) NOT NULL,
    area_m2 NUMERIC(12,2) NOT NULL,
    perimetro_m NUMERIC(12,2) NOT NULL,
    medidas_lados NUMERIC(10,2)[] NOT NULL,
    ubicacion JSONB NOT NULL,
    precio_m2 NUMERIC(12,2) NOT NULL,

    -- Comprador.
    comprador_nombre VARCHAR(255) NOT NULL,
    comprador_telefono VARCHAR(30) NOT NULL,
    comprador_email VARCHAR(255),
    comprador_domicilio VARCHAR(400) NOT NULL,
    comprador_identificacion VARCHAR(60),   -- INE, CURP o pasaporte
    comprador_ocupacion VARCHAR(120),

    -- Beneficiario (opcional).
    beneficiario_nombre VARCHAR(255),
    beneficiario_parentesco VARCHAR(60),
    beneficiario_telefono VARCHAR(30),

    -- Pago.
    total NUMERIC(14,2) NOT NULL CHECK (total > 0),
    forma_pago venta_forma_pago NOT NULL,
    enganche NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (enganche >= 0),
    meses INT CHECK (meses IS NULL OR meses BETWEEN 1 AND 360),
    mensualidad NUMERIC(14,2),
    dia_pago INT CHECK (dia_pago IS NULL OR dia_pago BETWEEN 1 AND 28),
    notas VARCHAR(1000),

    cancelada_at TIMESTAMPTZ,
    cancelada_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    motivo_cancelacion VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT plan_coherente CHECK (
      (forma_pago = 'contado' AND meses IS NULL AND mensualidad IS NULL AND dia_pago IS NULL AND enganche = total)
      OR (forma_pago = 'plazos' AND meses IS NOT NULL AND mensualidad IS NOT NULL AND dia_pago IS NOT NULL AND enganche < total)
    ),
    CONSTRAINT beneficiario_completo CHECK (beneficiario_nombre IS NOT NULL OR (beneficiario_parentesco IS NULL AND beneficiario_telefono IS NULL)),
    CONSTRAINT cancelacion_coherente CHECK ((estado = 'cancelada') = (cancelada_at IS NOT NULL))
);
-- Un terreno solo puede tener una venta activa.
CREATE UNIQUE INDEX ventas_una_activa ON ventas (proyecto_id, clave_terreno) WHERE estado = 'activa';
CREATE INDEX idx_ventas_tenant ON ventas (tenant_id, created_at DESC);
CREATE INDEX idx_ventas_vendedor ON ventas (vendedor_id, created_at DESC);

ALTER TABLE ventas ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ventas FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ventas FROM authenticated;
  END IF;
END $$;

$terra_m5$;
BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261209000000') THEN
    RAISE NOTICE 'Migración 20261209000000_ventas ya registrada, se omite';
    RETURN;
  END IF;
  IF to_regclass('public.terra_migrations') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.terra_migrations WHERE version = ANY($1))' INTO v_done USING ARRAY['20261209000000_ventas', '20261209000000_ventas.sql'];
  END IF;
  IF v_done THEN
    RAISE NOTICE 'Migración 20261209000000_ventas ya aplicada con npm run migrate: solo se registra';
  ELSE
    EXECUTE v_sql;
  END IF;
  INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
  VALUES ('20261209000000', 'ventas', ARRAY[v_sql]);
END
$run$;
