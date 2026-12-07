/**
 * Genera supabase/seed-demo.sql: el mismo seed de scripts/db/seed.ts como un solo
 * script SQL para pegar en el SQL Editor de Supabase (sin terminal).
 * Uso: npx tsx scripts/db/build-seed-sql.ts
 */
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseKmlText } from '../../src/lib/kmlParser';
import { centroid } from '../../src/lib/geo';
import { DEMO_USERS } from '../../src/lib/demo';

const KML_DIR = path.join(process.cwd(), 'supabase', 'seed', 'kml');
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const j = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;

const TENANTS = [
  { id: 'inmobiliaria-alpha', nombre: 'Inmobiliaria Alpha', dominio: 'alpha.terra-saas.com',
    tema: { primary: '#059669', secondary: '#0284c7', accent: '#d97706', mapBackground: '#F3F4F6' },
    logo_url: '/logos/alpha-logo.svg', email_contacto: 'ventas@inmobiliaria-alpha.com' },
  { id: 'beta-bienes-raices', nombre: 'Beta Bienes Raíces', dominio: 'beta.terra-saas.com',
    tema: { primary: '#7c3aed', secondary: '#0ea5e9', accent: '#f59e0b', mapBackground: '#f0f4ff' },
    logo_url: '/logos/beta-logo.svg', email_contacto: 'contacto@beta-bienes-raices.com' },
];
const PROYECTOS = [
  { tenant: 'inmobiliaria-alpha', slug: 'altavista', nombre: 'Altavista Residencial', kml: 'altavista.kml' },
  { tenant: 'inmobiliaria-alpha', slug: 'campestre', nombre: 'Campestre La Vista', kml: 'campestre.kml' },
  { tenant: 'beta-bienes-raices', slug: 'bosques', nombre: 'Bosques del Valle', kml: 'bosques.kml' },
];

const out: string[] = [
  '-- Terra · seed de demostración para el SQL Editor de Supabase.',
  '-- Generado por scripts/db/build-seed-sql.ts; no editar a mano.',
  '-- Se puede repetir: actualiza geometría y precios y conserva el estado de los terrenos.',
  '',
];
for (const t of TENANTS) {
  out.push(`INSERT INTO tenants (id, nombre, dominio, tema, logo_url, email_contacto)
VALUES (${q(t.id)}, ${q(t.nombre)}, ${q(t.dominio)}, ${j(t.tema)}, ${q(t.logo_url)}, ${q(t.email_contacto)})
ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, dominio = EXCLUDED.dominio, tema = EXCLUDED.tema,
  logo_url = EXCLUDED.logo_url, email_contacto = EXCLUDED.email_contacto;
`);
}
for (const p of PROYECTOS) {
  const terrenos = parseKmlText(readFileSync(path.join(KML_DIR, p.kml), 'utf8'));
  if (!terrenos.length) throw new Error(`${p.kml} no tiene polígonos`);
  const centro = centroid(terrenos.flatMap((t) => t.ubicacion));
  const rows = terrenos.map((t) => ({
    clave: t.id_terreno, ubicacion: t.ubicacion, area_m2: t.area_m2, perimetro_m: t.perimetro,
    medidas_lados: t.medidas_lados, precio_m2: t.precio_metro_cuadrado, estado: t.estado,
  }));
  out.push(`-- ${p.nombre}: ${terrenos.length} terrenos
WITH p AS (
  INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
  VALUES (${q(p.tenant)}, ${q(p.slug)}, ${q(p.nombre)}, ${j(centro)}, true)
  ON CONFLICT (tenant_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre, centro = EXCLUDED.centro
  RETURNING id
)
INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2, estado)
SELECT p.id, ${q(p.tenant)}, r.clave, r.ubicacion, r.area_m2, r.perimetro_m,
       ARRAY(SELECT jsonb_array_elements_text(r.medidas_lados)::numeric), r.precio_m2, r.estado
FROM p, jsonb_to_recordset(${j(rows)}) AS r(
  clave text, ubicacion jsonb, area_m2 numeric, perimetro_m numeric,
  medidas_lados jsonb, precio_m2 numeric, estado terreno_estado)
ON CONFLICT (proyecto_id, clave) DO UPDATE SET
  ubicacion = EXCLUDED.ubicacion, area_m2 = EXCLUDED.area_m2, perimetro_m = EXCLUDED.perimetro_m,
  medidas_lados = EXCLUDED.medidas_lados, precio_m2 = EXCLUDED.precio_m2;
`);
}
// Contraseña aleatoria que nadie conoce: los vendedores demo entran con el botón "Modo demo".
const salt = randomBytes(16).toString('hex');
const pw = `${salt}:${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`;
for (const [tenant, us] of Object.entries(DEMO_USERS)) {
  for (const u of us) {
    out.push(`INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
VALUES (${q(tenant)}, ${q(u.nombre)}, ${q(u.email)}, ${q(pw)}, 'vendedor')
ON CONFLICT (email) DO NOTHING;`);
  }
}
out.push('');
writeFileSync('supabase/seed-demo.sql', out.join('\n'));
console.log('OK supabase/seed-demo.sql');
