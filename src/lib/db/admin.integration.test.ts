/**
 * Panel de admin contra Postgres real (se omiten sin DATABASE_URL). Usa marcas
 * de prueba propias para no chocar con otras pruebas que corren en paralelo.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TerrenoImportado } from '@/lib/kmzImport';

const HAS_DB = !!process.env.DATABASE_URL;

const cuadro = (dx: number): TerrenoImportado['ubicacion'] => [
  { lat: 25.6, lng: -100.3 + dx },
  { lat: 25.6, lng: -100.2999 + dx },
  { lat: 25.6001, lng: -100.2999 + dx },
  { lat: 25.6001, lng: -100.3 + dx },
];
const terreno = (clave: string, dx = 0, extra: Partial<TerrenoImportado> = {}): TerrenoImportado => ({
  clave, ubicacion: cuadro(dx), area_m2: 100, perimetro: 40, medidas_lados: [10, 10, 10, 10],
  precio_m2: 500, estado: 'libre', ...extra,
});

describe.skipIf(!HAS_DB)('panel de admin (integración)', async () => {
  const admin = await import('./admin');
  const repo = await import('./repo');
  const { getSql } = await import('./client');
  const sql = getSql();

  const T = 'test-admin';
  const OTRA = 'test-admin-otra';
  let yo: string;
  let vendedor: string;
  let ajeno: string;

  beforeAll(async () => {
    await sql`DELETE FROM usuarios WHERE email LIKE '%@admin.test'`;
    await sql`DELETE FROM tenants WHERE id IN (${T}, ${OTRA})`;
    await sql`INSERT INTO tenants (id, nombre, email_contacto) VALUES (${T}, 'Admin T', 'a@admin.test'), (${OTRA}, 'Otra', 'o@admin.test')`;
    const mk = async (tenant: string, email: string, rol: string) =>
      (await sql<{ id: string }[]>`
        INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
        VALUES (${tenant}, ${email.split('@')[0]}, ${email}, 'x:y', ${rol}::usuario_rol) RETURNING id`)[0].id;
    yo = await mk(T, 'jefa@admin.test', 'admin');
    vendedor = await mk(T, 'vende@admin.test', 'vendedor');
    ajeno = await mk(OTRA, 'ajeno@admin.test', 'vendedor');
  });

  afterAll(async () => {
    await sql`DELETE FROM tenants WHERE id IN (${T}, ${OTRA})`;
    await sql`DELETE FROM usuarios WHERE email LIKE '%@admin.test'`;
    await sql.end();
  });

  it('crea un proyecto oculto desde los terrenos del KMZ y rechaza un slug repetido', async () => {
    const r = await admin.importarProyecto({
      tenantId: T, proyectoId: null, nombre: 'Lomas', slug: 'lomas',
      terrenos: [terreno('L-1'), terreno('L-2', 0.001, { estado: 'vendido', precio_m2: 900 })],
    });
    expect(r.tipo).toBe('ok');
    const lista = await admin.listProyectosAdmin(T);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ nombre: 'Lomas', publicado: false, total: 2 });
    expect(lista[0].porEstado).toMatchObject({ libre: 1, vendido: 1 });
    expect(await repo.listProyectosPublicados(T)).toEqual([]);

    const dup = await admin.importarProyecto({ tenantId: T, proyectoId: null, nombre: 'Lomas', slug: 'lomas', terrenos: [terreno('X')] });
    expect(dup.tipo).toBe('slug_ocupado');
  });

  it('publicar lo muestra en el mapa público; otra marca no puede tocarlo', async () => {
    const [p] = await admin.listProyectosAdmin(T);
    expect(await admin.actualizarProyecto(OTRA, p.id, { publicado: true })).toBe(false);
    expect(await admin.actualizarProyecto(T, p.id, { publicado: true, nombre: 'Lomas del Valle' })).toBe(true);
    const pub = await repo.listProyectosPublicados(T);
    expect(pub.map((x) => [x.nombre, x.terrenos.length])).toEqual([['Lomas del Valle', 2]]);
    expect(await admin.getProyectoAdmin(OTRA, p.id)).toBeNull();
  });

  it('reimportar conserva estado y precio, agrega nuevos y solo quita los libres', async () => {
    const [p] = await admin.listProyectosAdmin(T);
    await admin.importarProyecto({ tenantId: T, proyectoId: p.id, terrenos: [terreno('L-1'), terreno('L-2', 0.001), terreno('L-3', 0.002)] });
    await repo.cambiarEstadoTerreno({
      tenantId: T, proyectoId: p.id, clave: 'L-3', esperado: 'libre', nuevo: 'apartado', usuarioId: vendedor, esAdmin: false,
    });
    await admin.setPrecio(T, p.id, 'L-2', 1234);

    const nuevaForma = terreno('L-2', 0.001, { area_m2: 150, precio_m2: 1, estado: 'libre' });
    const previa = await admin.compararImportacion(T, p.id, [nuevaForma, terreno('L-4', 0.003)]);
    expect(previa).toEqual({
      nuevos: ['L-4'], actualizados: ['L-2'], quitados: ['L-1'], conservados: [{ clave: 'L-3', estado: 'apartado' }],
    });
    const r = await admin.importarProyecto({ tenantId: T, proyectoId: p.id, terrenos: [nuevaForma, terreno('L-4', 0.003)] });
    expect(r.tipo === 'ok' && r.comparacion).toEqual(previa);

    const det = (await admin.getProyectoAdmin(T, p.id))!;
    const porClave = Object.fromEntries(det.terrenos.map((t) => [t.clave, t]));
    expect(Object.keys(porClave).sort()).toEqual(['L-2', 'L-3', 'L-4']);
    expect(porClave['L-2']).toMatchObject({ area_m2: 150, precio_m2: 1234, estado: 'vendido' });
    expect(porClave['L-3']).toMatchObject({ estado: 'apartado', responsable: 'vende' });
    expect(porClave['L-4']).toMatchObject({ estado: 'libre', precio_m2: 500 });
  });

  it('importa miles de terrenos en lotes', async () => {
    const muchos = Array.from({ length: 1200 }, (_, i) => terreno(`M-${i}`, i * 0.0002));
    const r = await admin.importarProyecto({ tenantId: T, proyectoId: null, nombre: 'Masivo', slug: 'masivo', terrenos: muchos });
    expect(r.tipo).toBe('ok');
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM terrenos WHERE tenant_id = ${T} AND clave LIKE 'M-%'`;
    expect(n).toBe(1200);
  });

  it('precios en bloque: aplica los que existen y reporta los que no; otra marca no puede', async () => {
    const [p] = (await admin.listProyectosAdmin(T)).filter((x) => x.slug === 'lomas');
    const r = await admin.setPrecios(T, p.id, [{ clave: 'L-3', precio: 777.5 }, { clave: 'NO-EXISTE', precio: 1 }]);
    expect(r).toEqual({ actualizados: 1, noEncontrados: ['NO-EXISTE'] });
    expect(await admin.setPrecios(OTRA, p.id, [{ clave: 'L-3', precio: 1 }])).toBeNull();
    expect(await admin.setPrecio(OTRA, p.id, 'L-3', 1)).toBe(false);
    const det = (await admin.getProyectoAdmin(T, p.id))!;
    expect(det.terrenos.find((t) => t.clave === 'L-3')?.precio_m2).toBe(777.5);
  });

  it('usuarios: alta, correo repetido y aislamiento entre marcas', async () => {
    const r = await admin.crearUsuario({ tenantId: T, nombre: 'Nuevo', email: 'Nuevo@Admin.test', rol: 'vendedor', passwordHash: 'a:b' });
    expect(r.tipo).toBe('ok');
    expect((await admin.crearUsuario({ tenantId: OTRA, nombre: 'X', email: 'nuevo@admin.test', rol: 'vendedor', passwordHash: 'a:b' })).tipo).toBe('email_ocupado');
    const lista = await admin.listUsuariosAdmin(T);
    expect(lista.map((u) => u.email).sort()).toEqual(['jefa@admin.test', 'nuevo@admin.test', 'vende@admin.test']);
    expect(await admin.actualizarUsuario(T, ajeno, { activo: false })).toBe(false);
  });

  it('desactivar, cambiar rol o contraseña cierra sesiones; renombrar no', async () => {
    const sv = async () => (await sql<{ s: number }[]>`SELECT session_version AS s FROM usuarios WHERE id = ${vendedor}`)[0].s;
    const v0 = await sv();
    await admin.actualizarUsuario(T, vendedor, { nombre: 'Vende Renombrado' });
    expect(await sv()).toBe(v0);
    await admin.actualizarUsuario(T, vendedor, { rol: 'vendedor' });
    expect(await sv()).toBe(v0);
    await admin.actualizarUsuario(T, vendedor, { rol: 'admin' });
    expect(await sv()).toBe(v0 + 1);
    await admin.actualizarUsuario(T, vendedor, { rol: 'vendedor', passwordHash: 'c:d' });
    expect(await sv()).toBe(v0 + 2);
    await admin.actualizarUsuario(T, vendedor, { activo: false });
    expect(await sv()).toBe(v0 + 3);
    expect(await repo.getUsuarioSesion(vendedor)).toBeNull();
    await admin.actualizarUsuario(T, vendedor, { activo: true });
    expect(await sv()).toBe(v0 + 3);
    expect(await admin.contarAdminsActivos(T)).toBe(1);
  });

  it('cambio de contraseña propio sube la versión de sesión', async () => {
    const antes = (await repo.getUsuarioSesion(yo))!.sessionVersion;
    expect(await admin.cambiarPasswordPropia(yo, 'n:h')).toBe(antes + 1);
    expect(await admin.getPasswordHash(yo)).toBe('n:h');
  });

  it('resumen y bitácora solo muestran datos de la marca', async () => {
    const res = await admin.getResumen(T);
    const lomas = res.proyectos.find((p) => p.nombre === 'Lomas del Valle')!;
    expect(lomas.estados.apartado.terrenos).toBe(1);
    expect(lomas.estados.vendido.terrenos).toBe(1);
    expect(lomas.estados.vendido.valor).toBeCloseTo(150 * 1234);

    const bit = await admin.getBitacora({ tenantId: T });
    expect(bit[0]).toMatchObject({ clave: 'L-3', anterior: 'libre', nuevo: 'apartado', proyecto: 'Lomas del Valle' });
    expect(await admin.getBitacora({ tenantId: OTRA })).toEqual([]);
    expect(await admin.getBitacora({ tenantId: T, usuarioId: yo })).toEqual([]);
    expect(await admin.getBitacora({ tenantId: T, antesDe: bit[0].id })).toEqual(bit.slice(1));
  });
});
