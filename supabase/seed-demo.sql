-- Terra · seed de demostración para el SQL Editor de Supabase.
-- Generado por scripts/db/build-seed-sql.ts; no editar a mano.
-- Se puede repetir: actualiza geometría y precios y conserva el estado de los terrenos.

INSERT INTO tenants (id, nombre, dominio, tema, logo_url, email_contacto)
VALUES ('inmobiliaria-alpha', 'Inmobiliaria Alpha', 'alpha.terra-saas.com', '{"primary":"#059669","secondary":"#0284c7","accent":"#d97706","mapBackground":"#F3F4F6"}'::jsonb, '/logos/alpha-logo.svg', 'ventas@inmobiliaria-alpha.com')
ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, dominio = EXCLUDED.dominio, tema = EXCLUDED.tema,
  logo_url = EXCLUDED.logo_url, email_contacto = EXCLUDED.email_contacto;

INSERT INTO tenants (id, nombre, dominio, tema, logo_url, email_contacto)
VALUES ('beta-bienes-raices', 'Beta Bienes Raíces', 'beta.terra-saas.com', '{"primary":"#7c3aed","secondary":"#0ea5e9","accent":"#f59e0b","mapBackground":"#f0f4ff"}'::jsonb, '/logos/beta-logo.svg', 'contacto@beta-bienes-raices.com')
ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, dominio = EXCLUDED.dominio, tema = EXCLUDED.tema,
  logo_url = EXCLUDED.logo_url, email_contacto = EXCLUDED.email_contacto;

-- Altavista Residencial: 4 terrenos
WITH p AS (
  INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
  VALUES ('inmobiliaria-alpha', 'altavista', 'Altavista Residencial', '{"lat":25.686755555555557,"lng":-100.31644814814814}'::jsonb, true)
  ON CONFLICT (tenant_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre, centro = EXCLUDED.centro
  RETURNING id
)
INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2, estado)
SELECT p.id, 'inmobiliaria-alpha', r.clave, r.ubicacion, r.area_m2, r.perimetro_m,
       ARRAY(SELECT jsonb_array_elements_text(r.medidas_lados)::numeric), r.precio_m2, r.estado
FROM p, jsonb_to_recordset('[{"clave":"ALT-001","ubicacion":[{"lat":25.687,"lng":-100.3165},{"lat":25.687,"lng":-100.3158},{"lat":25.6864,"lng":-100.3158},{"lat":25.6864,"lng":-100.3165}],"area_m2":4690.36,"perimetro_m":274,"medidas_lados":[70.2,66.8,70.2,66.8],"precio_m2":850,"estado":"libre"},{"clave":"ALT-002","ubicacion":[{"lat":25.6874,"lng":-100.3165},{"lat":25.6874,"lng":-100.3158},{"lat":25.687,"lng":-100.3158},{"lat":25.687,"lng":-100.3165}],"area_m2":3126.89,"perimetro_m":229.5,"medidas_lados":[70.2,44.5,70.2,44.5],"precio_m2":920,"estado":"vendido"},{"clave":"ALT-003","ubicacion":[{"lat":25.6864,"lng":-100.317},{"lat":25.6864,"lng":-100.3165},{"lat":25.6858,"lng":-100.3165},{"lat":25.6858,"lng":-100.317}],"area_m2":3350.27,"perimetro_m":233.9,"medidas_lados":[50.2,66.8,50.2,66.8],"precio_m2":780,"estado":"apartado"},{"clave":"ALT-004","ubicacion":[{"lat":25.6874,"lng":-100.317},{"lat":25.6874,"lng":-100.3165},{"lat":25.687,"lng":-100.3165},{"lat":25.687,"lng":-100.317}],"area_m2":2233.5,"perimetro_m":189.4,"medidas_lados":[50.2,44.5,50.2,44.5],"precio_m2":1100,"estado":"libre"}]'::jsonb) AS r(
  clave text, ubicacion jsonb, area_m2 numeric, perimetro_m numeric,
  medidas_lados jsonb, precio_m2 numeric, estado terreno_estado)
ON CONFLICT (proyecto_id, clave) DO UPDATE SET
  ubicacion = EXCLUDED.ubicacion, area_m2 = EXCLUDED.area_m2, perimetro_m = EXCLUDED.perimetro_m,
  medidas_lados = EXCLUDED.medidas_lados, precio_m2 = EXCLUDED.precio_m2;

-- Campestre La Vista: 2 terrenos
WITH p AS (
  INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
  VALUES ('inmobiliaria-alpha', 'campestre', 'Campestre La Vista', '{"lat":25.651,"lng":-100.29041666666667}'::jsonb, true)
  ON CONFLICT (tenant_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre, centro = EXCLUDED.centro
  RETURNING id
)
INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2, estado)
SELECT p.id, 'inmobiliaria-alpha', r.clave, r.ubicacion, r.area_m2, r.perimetro_m,
       ARRAY(SELECT jsonb_array_elements_text(r.medidas_lados)::numeric), r.precio_m2, r.estado
FROM p, jsonb_to_recordset('[{"clave":"CLV-001","ubicacion":[{"lat":25.6515,"lng":-100.2905},{"lat":25.6515,"lng":-100.2895},{"lat":25.6505,"lng":-100.2895},{"lat":25.6505,"lng":-100.2905}],"area_m2":11170.87,"perimetro_m":423.3,"medidas_lados":[100.3,111.3,100.3,111.3],"precio_m2":1400,"estado":"libre"},{"clave":"CLV-002","ubicacion":[{"lat":25.6515,"lng":-100.2915},{"lat":25.6515,"lng":-100.2905},{"lat":25.6505,"lng":-100.2905},{"lat":25.6505,"lng":-100.2915}],"area_m2":11170.86,"perimetro_m":423.3,"medidas_lados":[100.3,111.3,100.3,111.3],"precio_m2":1350,"estado":"vendido"}]'::jsonb) AS r(
  clave text, ubicacion jsonb, area_m2 numeric, perimetro_m numeric,
  medidas_lados jsonb, precio_m2 numeric, estado terreno_estado)
ON CONFLICT (proyecto_id, clave) DO UPDATE SET
  ubicacion = EXCLUDED.ubicacion, area_m2 = EXCLUDED.area_m2, perimetro_m = EXCLUDED.perimetro_m,
  medidas_lados = EXCLUDED.medidas_lados, precio_m2 = EXCLUDED.precio_m2;

-- Bosques del Valle: 3 terrenos
WITH p AS (
  INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
  VALUES ('beta-bienes-raices', 'bosques', 'Bosques del Valle', '{"lat":25.725474550484094,"lng":-100.27452876901798}'::jsonb, true)
  ON CONFLICT (tenant_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre, centro = EXCLUDED.centro
  RETURNING id
)
INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2, estado)
SELECT p.id, 'beta-bienes-raices', r.clave, r.ubicacion, r.area_m2, r.perimetro_m,
       ARRAY(SELECT jsonb_array_elements_text(r.medidas_lados)::numeric), r.precio_m2, r.estado
FROM p, jsonb_to_recordset('[{"clave":"BOS-001","ubicacion":[{"lat":25.726,"lng":-100.2748},{"lat":25.726,"lng":-100.274},{"lat":25.7253,"lng":-100.274},{"lat":25.7253,"lng":-100.2748}],"area_m2":6251.77,"perimetro_m":316.3,"medidas_lados":[80.2,77.9,80.2,77.9],"precio_m2":1250,"estado":"vendido"},{"clave":"BOS-002","ubicacion":[{"lat":25.726,"lng":-100.2755},{"lat":25.726,"lng":-100.2748},{"lat":25.7253,"lng":-100.2748},{"lat":25.7253,"lng":-100.2755}],"area_m2":5470.3,"perimetro_m":296.2,"medidas_lados":[70.2,77.9,70.2,77.9],"precio_m2":1150,"estado":"libre"},{"clave":"BOS-003","ubicacion":[{"lat":25.7253,"lng":-100.2748},{"lat":25.7253,"lng":-100.274},{"lat":25.7248,"lng":-100.274},{"lat":25.7248,"lng":-100.2748}],"area_m2":4465.57,"perimetro_m":271.8,"medidas_lados":[80.2,55.7,80.2,55.7],"precio_m2":950,"estado":"apartado"}]'::jsonb) AS r(
  clave text, ubicacion jsonb, area_m2 numeric, perimetro_m numeric,
  medidas_lados jsonb, precio_m2 numeric, estado terreno_estado)
ON CONFLICT (proyecto_id, clave) DO UPDATE SET
  ubicacion = EXCLUDED.ubicacion, area_m2 = EXCLUDED.area_m2, perimetro_m = EXCLUDED.perimetro_m,
  medidas_lados = EXCLUDED.medidas_lados, precio_m2 = EXCLUDED.precio_m2;

INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
VALUES ('inmobiliaria-alpha', 'Vendedor Alpha', 'vendedor@alpha.com', '2dde5ff2b51e7330a87cd8b120af75a8:72bfbe32d06ef776a12dcd8e03fd14c69e3c2879ec34855b16e9a0be15beb4e0b8586b004cf68c59d96da316a7fcc0769e02f9510b5b56deae20e3ea647e5ceb', 'vendedor')
ON CONFLICT (email) DO NOTHING;
INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
VALUES ('inmobiliaria-alpha', 'Vendedora Alpha 2', 'vendedor2@alpha.com', '2dde5ff2b51e7330a87cd8b120af75a8:72bfbe32d06ef776a12dcd8e03fd14c69e3c2879ec34855b16e9a0be15beb4e0b8586b004cf68c59d96da316a7fcc0769e02f9510b5b56deae20e3ea647e5ceb', 'vendedor')
ON CONFLICT (email) DO NOTHING;
INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
VALUES ('beta-bienes-raices', 'Vendedor Beta', 'vendedor@beta.com', '2dde5ff2b51e7330a87cd8b120af75a8:72bfbe32d06ef776a12dcd8e03fd14c69e3c2879ec34855b16e9a0be15beb4e0b8586b004cf68c59d96da316a7fcc0769e02f9510b5b56deae20e3ea647e5ceb', 'vendedor')
ON CONFLICT (email) DO NOTHING;
INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
VALUES ('beta-bienes-raices', 'Vendedora Beta 2', 'vendedor2@beta.com', '2dde5ff2b51e7330a87cd8b120af75a8:72bfbe32d06ef776a12dcd8e03fd14c69e3c2879ec34855b16e9a0be15beb4e0b8586b004cf68c59d96da316a7fcc0769e02f9510b5b56deae20e3ea647e5ceb', 'vendedor')
ON CONFLICT (email) DO NOTHING;
