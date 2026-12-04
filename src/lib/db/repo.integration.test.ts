/**
 * Pruebas contra Postgres real. Requieren DATABASE_URL apuntando a una base con
 * `npm run db:setup` aplicado; sin ella se omiten. En CI corren siempre.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HAS_DB = !!process.env.DATABASE_URL;

describe.skipIf(!HAS_DB)('repositorio Postgres (integración)', async () => {
  const repo = await import('./repo');
  const { resolveTenantId } = await import('@/lib/tenant/resolve');
  const { getSql } = await import('./client');
  const sql = getSql();

  const ALPHA = 'inmobiliaria-alpha';
  const BETA = 'beta-bienes-raices';
  let alphaProyecto: string;
  let betaProyecto: string;
  let alphaUser: string;
  let oculto: string;

  beforeAll(async () => {
    [{ id: alphaProyecto }] = await sql<{ id: string }[]>`
      SELECT id FROM proyectos WHERE tenant_id = ${ALPHA} AND slug = 'altavista'`;
    [{ id: betaProyecto }] = await sql<{ id: string }[]>`
      SELECT id FROM proyectos WHERE tenant_id = ${BETA} AND slug = 'bosques'`;
    [{ id: alphaUser }] = await sql<{ id: string }[]>`
      INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
      VALUES (${ALPHA}, 'Prueba', 'prueba-integracion@alpha.test', 'x:y', 'vendedor')
      ON CONFLICT (email) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id`;
    [{ id: oculto }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${ALPHA}, 'borrador-prueba', 'Borrador', '{"lat":0,"lng":0}', false)
      ON CONFLICT (tenant_id, slug) DO UPDATE SET publicado = false RETURNING id`;
  });

  afterAll(async () => {
    await sql`UPDATE terrenos SET estado = 'libre', actualizado_por = NULL
               WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    await sql`DELETE FROM proyectos WHERE id = ${oculto}`;
    await sql`DELETE FROM usuarios WHERE id = ${alphaUser}`;
    await sql.end();
  });

  it('solo devuelve proyectos publicados del tenant pedido', async () => {
    const alpha = await repo.listProyectosPublicados(ALPHA);
    const beta = await repo.listProyectosPublicados(BETA);
    expect(alpha.map((p) => p.slug)).toEqual(['altavista', 'campestre']);
    expect(beta.map((p) => p.slug)).toEqual(['bosques']);
    expect(alpha.some((p) => p.id === oculto)).toBe(false);
    for (const p of alpha) for (const t of p.terrenos) expect(t.proyecto_id).toBe(p.id);
  });

  it('convierte NUMERIC a número y conserva la geometría sin punto de cierre', async () => {
    const [altavista] = await repo.listProyectosPublicados(ALPHA);
    const t = altavista.terrenos.find((x) => x.id_terreno === 'ALT-001')!;
    expect(typeof t.area_m2).toBe('number');
    expect(t.area_m2).toBeGreaterThan(0);
    expect(t.ubicacion).toHaveLength(4);
    expect(t.medidas_lados).toHaveLength(4);
    expect(t.medidas_lados.every((m) => typeof m === 'number' && m > 0)).toBe(true);
  });

  it('cambia el estado de un terreno propio', async () => {
    const ok = await repo.updateTerrenoEstado({
      tenantId: ALPHA,
      proyectoId: alphaProyecto,
      clave: 'ALT-001',
      estado: 'apartado',
      usuarioId: alphaUser,
    });
    expect(ok).toBe(true);
    const [row] = await sql`SELECT estado, actualizado_por FROM terrenos
                             WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    expect(row.estado).toBe('apartado');
    expect(row.actualizado_por).toBe(alphaUser);
  });

  it('un vendedor de Alpha no puede cambiar terrenos de Beta (IDOR)', async () => {
    const [{ clave }] = await sql<{ clave: string; estado: string }[]>`
      SELECT clave, estado FROM terrenos WHERE proyecto_id = ${betaProyecto} LIMIT 1`;
    const [antes] = await sql`SELECT estado FROM terrenos
                               WHERE proyecto_id = ${betaProyecto} AND clave = ${clave}`;
    const ok = await repo.updateTerrenoEstado({
      tenantId: ALPHA,
      proyectoId: betaProyecto,
      clave,
      estado: 'vendido',
      usuarioId: alphaUser,
    });
    expect(ok).toBe(false);
    const [despues] = await sql`SELECT estado FROM terrenos
                                 WHERE proyecto_id = ${betaProyecto} AND clave = ${clave}`;
    expect(despues.estado).toBe(antes.estado);
  });

  it('la base rechaza un terreno con tenant distinto al de su proyecto', async () => {
    await expect(
      sql`INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados)
          VALUES (${betaProyecto}, ${ALPHA}, 'X-1', '[]', 1, 1, '{1}')`
    ).rejects.toThrow(/foreign key/i);
  });

  it('busca usuarios sin distinguir mayúsculas', async () => {
    const u = await repo.findUsuarioByEmail('PRUEBA-INTEGRACION@alpha.test');
    expect(u?.tenantId).toBe(ALPHA);
  });

  describe('resolveTenantId', () => {
    it('resuelve por dominio', async () => {
      expect(await resolveTenantId({ host: 'beta.terra-saas.com:443', demoMode: false })).toBe(BETA);
    });

    it('usa DEFAULT_TENANT_ID para hosts desconocidos', async () => {
      process.env.DEFAULT_TENANT_ID = ALPHA;
      expect(await resolveTenantId({ host: 'localhost:3000', demoMode: false })).toBe(ALPHA);
      delete process.env.DEFAULT_TENANT_ID;
      expect(await resolveTenantId({ host: 'desconocido.example', demoMode: false })).toBeNull();
    });

    it('la cookie de marca solo cuenta en modo demo y con un tenant real', async () => {
      const host = 'alpha.terra-saas.com';
      expect(await resolveTenantId({ host, demoTenant: BETA, demoMode: false })).toBe(ALPHA);
      expect(await resolveTenantId({ host, demoTenant: BETA, demoMode: true })).toBe(BETA);
      expect(await resolveTenantId({ host, demoTenant: 'no-existe', demoMode: true })).toBe(ALPHA);
    });
  });
});
