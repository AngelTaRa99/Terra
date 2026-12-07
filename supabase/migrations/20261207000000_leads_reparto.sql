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
