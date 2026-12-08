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
