/**
 * Superadmin y cotizaciones contra Postgres real (se omiten sin DATABASE_URL).
 * Usa marcas de prueba propias para no chocar con otras pruebas en paralelo.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HAS_DB = !!process.env.DATABASE_URL;

describe.skipIf(!HAS_DB)('superadmin y cotizaciones (integración)', async () => {
  const sup = await import('./superadmin');
  const repo = await import('./repo');
  const cot = await import('./cotizaciones');
  const { getSql } = await import('./client');
  const sql = getSql();

  const T = 'test-super';
  const T2 = 'test-super-dos';
  const TEMA = { primary: '#111111', secondary: '#222222', accent: '#333333', mapBackground: '#ffffff' };
  const datos = (extra = {}) => ({
    nombre: 'Prueba Super', dominio: 'super.prueba.test', tema: TEMA, emailContacto: 'v@super.test',
    whatsapp: '528100000000', visitaTimeoutMin: 20, ...extra,
  });
  let vendedor: string;
  let superId: string;
  let proyecto: string;

  beforeAll(async () => {
    await sql`DELETE FROM tenants WHERE id IN (${T}, ${T2})`;
    await sql`DELETE FROM usuarios WHERE email IN ('v@super.test', 'root@super.test')`;
    [{ id: superId }] = await sql<{ id: string }[]>`
      INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
      VALUES (NULL, 'Root', 'root@super.test', 'x:y', 'superadmin') RETURNING id`;
  });

  afterAll(async () => {
    await sql`DELETE FROM tenants WHERE id IN (${T}, ${T2})`;
    await sql`DELETE FROM usuarios WHERE email IN ('v@super.test', 'root@super.test')`;
    await sql.end();
  });

  it('crea una marca; id y dominio repetidos se rechazan', async () => {
    expect(await sup.crearTenant(T, datos())).toEqual({ tipo: 'ok' });
    expect(await sup.crearTenant(T, datos({ dominio: null }))).toEqual({ tipo: 'id_ocupado' });
    expect(await sup.crearTenant(T2, datos())).toEqual({ tipo: 'dominio_ocupado' });
    expect(await sup.crearTenant(T2, datos({ dominio: null, nombre: 'Dos' }))).toEqual({ tipo: 'ok' });

    const t = await repo.getTenantById(T);
    expect(t).toMatchObject({ nombre: 'Prueba Super', dominio: 'super.prueba.test', tema: TEMA, whatsapp: '528100000000', visitaTimeoutMin: 20, logoUrl: null });
    expect(await repo.getTenantIdByDomain('super.prueba.test')).toBe(T);
    const lista = await sup.listTenantsSuper();
    expect(lista.find((x) => x.id === T)).toMatchObject({ activo: true, proyectos: 0, usuarios: 0 });
  });

  it('edita la marca y no deja robar el dominio de otra', async () => {
    expect(await sup.actualizarTenant(T2, datos({ dominio: 'super.prueba.test' }))).toEqual({ tipo: 'dominio_ocupado' });
    expect(await sup.actualizarTenant(T, datos({ nombre: 'Renombrada', dominio: 'nuevo.prueba.test' }))).toEqual({ tipo: 'ok' });
    expect(await repo.getTenantIdByDomain('nuevo.prueba.test')).toBe(T);
    expect(await sup.actualizarTenant('no-existe', datos({ dominio: null }))).toEqual({ tipo: 'no_encontrado' });
  });

  it('el logo subido gana sobre logo_url y cada cambio sube la versión', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5]);
    const v1 = await sup.setLogoTenant(T, { data: png, tipo: 'image/png' });
    expect((await repo.getTenantById(T))?.logoUrl).toBe(`/api/logo/${T}?v=${v1}`);
    const logo = await repo.getLogo(T);
    expect(logo?.tipo).toBe('image/png');
    expect(Array.from(logo!.data)).toEqual(Array.from(png));
    const v2 = await sup.setLogoTenant(T, null);
    expect(v2).toBe(v1! + 1);
    expect(await repo.getLogo(T)).toBeNull();
    await expect(sup.setLogoTenant(T, { data: new Uint8Array(400 * 1024), tipo: 'image/png' })).rejects.toThrow(/logo_tamano/);
  });

  it('suspender apaga el sitio, el acceso y las sesiones; reactivar no revive sesiones viejas', async () => {
    [{ id: vendedor }] = await sql<{ id: string }[]>`
      INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
      VALUES (${T}, 'Vende', 'v@super.test', 'x:y', 'vendedor') RETURNING id`;
    const antes = (await repo.getUsuarioSesion(vendedor))!.sessionVersion;

    expect(await sup.setTenantActivo(T, false)).toBe(true);
    expect(await repo.getTenantById(T)).toBeNull();
    expect(await repo.getTenantIdByDomain('nuevo.prueba.test')).toBeNull();
    expect(await repo.findUsuarioByEmail('v@super.test')).toBeNull();
    expect(await repo.getUsuarioSesion(vendedor)).toBeNull();

    await sup.setTenantActivo(T, true);
    const despues = await repo.getUsuarioSesion(vendedor);
    expect(despues?.sessionVersion).toBe(antes + 1);
    expect(await repo.findUsuarioByEmail('v@super.test')).not.toBeNull();
  });

  it('el superadmin no depende de una marca y su sesión exige la versión vigente', async () => {
    expect(await repo.findUsuarioByEmail('root@super.test')).toMatchObject({ rol: 'superadmin', tenantId: null });
    expect(await sup.getSuperadminVigente(superId, 0)).toEqual({ nombre: 'Root' });
    expect(await sup.getSuperadminVigente(superId, 1)).toBeNull();
    expect(await sup.getSuperadminVigente(vendedor, 1)).toBeNull();
  });

  it('cotizaciones: terreno de la marca, folios consecutivos y aislamiento', async () => {
    [{ id: proyecto }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${T}, 'p', 'Proyecto P', '{"lat":0,"lng":0}', true) RETURNING id`;
    await sql`
      INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2)
      VALUES (${proyecto}, ${T}, 'P-1', '[{"lat":0,"lng":0},{"lat":0,"lng":0.001},{"lat":0.001,"lng":0}]', 450, 90, '{15,30,15}', 1100)`;
    const t = await cot.getTerrenoCotizable(T, proyecto, 'P-1');
    expect(t).toMatchObject({ proyectoNombre: 'Proyecto P', areaM2: 450, precioM2: 1100, estado: 'libre', medidasLados: [15, 30, 15] });
    expect(await cot.getTerrenoCotizable(T2, proyecto, 'P-1')).toBeNull();

    const base = { tenantId: T, proyectoId: proyecto, clave: 'P-1', usuarioId: vendedor, cliente: 'Cliente', areaM2: 450, precioM2: 1100, total: 495000, enganchePct: 20, meses: 24 };
    const a = await cot.registrarCotizacion(base);
    const b = await cot.registrarCotizacion({ ...base, cliente: null, enganchePct: null, meses: null });
    expect(b.folio).toBeGreaterThan(a.folio);
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM cotizaciones WHERE tenant_id = ${T}`;
    expect(n).toBe(2);
  });
});
