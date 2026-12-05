/**
 * Siembra los tenants y fraccionamientos de ejemplo a partir de los KML de
 * supabase/seed/kml. Es idempotente: actualiza geometría y precios, pero
 * conserva el estado de los terrenos que ya existen.
 * Los vendedores demo solo se crean con NEXT_PUBLIC_DEMO=true.
 *
 * Uso: DATABASE_URL=postgres://... npm run db:seed
 */
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { parseKmlText } from '../../src/lib/kmlParser';
import { centroid } from '../../src/lib/geo';
import { DEMO_USERS, isDemoMode } from '../../src/lib/demo';

const KML_DIR = path.join(process.cwd(), 'supabase', 'seed', 'kml');

const TENANTS = [
  {
    id: 'inmobiliaria-alpha',
    nombre: 'Inmobiliaria Alpha',
    dominio: 'alpha.terra-saas.com',
    tema: { primary: '#059669', secondary: '#0284c7', accent: '#d97706', mapBackground: '#F3F4F6' },
    logo_url: '/logos/alpha-logo.svg',
    email_contacto: 'ventas@inmobiliaria-alpha.com',
  },
  {
    id: 'beta-bienes-raices',
    nombre: 'Beta Bienes Raíces',
    dominio: 'beta.terra-saas.com',
    tema: { primary: '#7c3aed', secondary: '#0ea5e9', accent: '#f59e0b', mapBackground: '#f0f4ff' },
    logo_url: '/logos/beta-logo.svg',
    email_contacto: 'contacto@beta-bienes-raices.com',
  },
];

const PROYECTOS = [
  { tenant: 'inmobiliaria-alpha', slug: 'altavista', nombre: 'Altavista Residencial', kml: 'altavista.kml' },
  { tenant: 'inmobiliaria-alpha', slug: 'campestre', nombre: 'Campestre La Vista', kml: 'campestre.kml' },
  { tenant: 'beta-bienes-raices', slug: 'bosques', nombre: 'Bosques del Valle', kml: 'bosques.kml' },
];

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está configurada');
  const sql = postgres(url, { max: 1, onnotice: () => {} });

  try {
    await sql.begin(async (tx) => {
      for (const t of TENANTS) {
        await tx`
          INSERT INTO tenants (id, nombre, dominio, tema, logo_url, email_contacto)
          VALUES (${t.id}, ${t.nombre}, ${t.dominio}, ${tx.json(t.tema)}, ${t.logo_url}, ${t.email_contacto})
          ON CONFLICT (id) DO UPDATE SET
            nombre = EXCLUDED.nombre, dominio = EXCLUDED.dominio, tema = EXCLUDED.tema,
            logo_url = EXCLUDED.logo_url, email_contacto = EXCLUDED.email_contacto`;
      }

      for (const p of PROYECTOS) {
        const terrenos = parseKmlText(readFileSync(path.join(KML_DIR, p.kml), 'utf8'));
        if (terrenos.length === 0) throw new Error(`${p.kml} no tiene polígonos`);
        const centro = centroid(terrenos.flatMap((t) => t.ubicacion));

        const [{ id: proyectoId }] = await tx<{ id: string }[]>`
          INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
          VALUES (${p.tenant}, ${p.slug}, ${p.nombre}, ${tx.json(centro)}, true)
          ON CONFLICT (tenant_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre, centro = EXCLUDED.centro
          RETURNING id`;

        for (const t of terrenos) {
          await tx`
            INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m,
                                  medidas_lados, precio_m2, estado)
            VALUES (${proyectoId}, ${p.tenant}, ${t.id_terreno}, ${tx.json(t.ubicacion)}, ${t.area_m2},
                    ${t.perimetro}, ${t.medidas_lados}, ${t.precio_metro_cuadrado}, ${t.estado})
            ON CONFLICT (proyecto_id, clave) DO UPDATE SET
              ubicacion = EXCLUDED.ubicacion, area_m2 = EXCLUDED.area_m2,
              perimetro_m = EXCLUDED.perimetro_m, medidas_lados = EXCLUDED.medidas_lados,
              precio_m2 = EXCLUDED.precio_m2`;
        }
        console.log(`✓ ${p.nombre}: ${terrenos.length} terrenos`);
      }

      if (isDemoMode()) {
        // Sin DEMO_PASSWORD la contraseña es aleatoria: solo funciona el botón "Modo demo".
        const pwHash = hashPassword(process.env.DEMO_PASSWORD || randomBytes(24).toString('hex'));
        for (const [tenantId, u] of Object.entries(DEMO_USERS).flatMap(([t, us]) =>
          us.map((x) => [t, x] as const)
        )) {
          await tx`
            INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
            VALUES (${tenantId}, ${u.nombre}, ${u.email}, ${pwHash}, 'vendedor')
            ON CONFLICT (email) DO NOTHING`;
        }
        console.log('✓ Vendedores demo');
      }
    });
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
