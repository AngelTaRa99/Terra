/**
 * Ventas contra Postgres real (se omiten sin DATABASE_URL). Usa una marca de
 * prueba propia para no chocar con otras pruebas que corren en paralelo.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VentaInput } from '@/lib/ventas';

const HAS_DB = !!process.env.DATABASE_URL;

describe.skipIf(!HAS_DB)('ventas (integración)', async () => {
  const ventas = await import('./ventas');
  const repo = await import('./repo');
  const { getSql } = await import('./client');
  const sql = getSql();

  const T = 'test-ventas';
  let admin: { id: string; nombre: string; email: string };
  let ana: { id: string; nombre: string; email: string };
  let beto: { id: string; nombre: string; email: string };
  let proyecto: string;

  const input = (clave: string, extra: Partial<VentaInput> = {}): VentaInput => ({
    proyecto_id: proyecto,
    id_terreno: clave,
    comprador: { nombre: 'José Pérez', telefono: '8112345678', email: null, domicilio: 'Centro 1, Monterrey', identificacion: null, ocupacion: null },
    beneficiario: { nombre: 'María López', parentesco: 'Esposa', telefono: null },
    forma_pago: 'plazos',
    enganche: 10000,
    meses: 12,
    dia_pago: 5,
    notas: null,
    ...extra,
  });

  beforeAll(async () => {
    await sql`DELETE FROM usuarios WHERE email LIKE '%@ventas.test'`;
    await sql`DELETE FROM tenants WHERE id = ${T}`;
    await sql`INSERT INTO tenants (id, nombre, email_contacto) VALUES (${T}, 'Ventas T', 'v@ventas.test')`;
    const mk = async (email: string, rol: string) => {
      const nombre = email.split('@')[0];
      const [r] = await sql<{ id: string }[]>`
        INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
        VALUES (${T}, ${nombre}, ${email}, 'x:y', ${rol}::usuario_rol) RETURNING id`;
      return { id: r.id, nombre, email };
    };
    admin = await mk('jefa@ventas.test', 'admin');
    ana = await mk('ana@ventas.test', 'vendedor');
    beto = await mk('beto@ventas.test', 'vendedor');
    [{ id: proyecto }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${T}, 'lomas', 'Lomas', ${sql.json({ lat: 25.6, lng: -100.3 })}, true) RETURNING id`;
    const ring = sql.json([{ lat: 25.6, lng: -100.3 }, { lat: 25.6, lng: -100.2999 }, { lat: 25.6001, lng: -100.2999 }]);
    for (const [clave, precio] of [['V-1', 1000], ['V-2', 1000], ['V-3', 1000], ['V-0', 0]] as const) {
      await sql`
        INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados, precio_m2)
        VALUES (${proyecto}, ${T}, ${clave}, ${ring}, 100, 40, ${[10, 10, 10, 10]}, ${precio})`;
    }
  });

  afterAll(async () => {
    await sql`DELETE FROM tenants WHERE id = ${T}`;
    await sql`DELETE FROM usuarios WHERE email LIKE '%@ventas.test'`;
    await sql.end();
  });

  it('registra la venta con el precio de la base y marca el terreno vendido', async () => {
    const r = await ventas.registrarVenta({ tenantId: T, usuario: ana, esAdmin: false, input: input('V-1') });
    expect(r.tipo).toBe('ok');
    if (r.tipo !== 'ok') return;
    expect(r.venta.plan).toMatchObject({ total: 100000, enganche: 10000, saldo: 90000, meses: 12, mensualidad: 7500 });
    expect(r.venta.vendedor.nombre).toBe('ana');
    const [t] = await sql<{ estado: string; actualizado_por: string }[]>`
      SELECT estado, actualizado_por FROM terrenos WHERE proyecto_id = ${proyecto} AND clave = 'V-1'`;
    expect(t).toEqual({ estado: 'vendido', actualizado_por: ana.id });
    const v = await ventas.getVenta(T, r.venta.folio);
    expect(v?.beneficiario).toEqual({ nombre: 'María López', parentesco: 'Esposa', telefono: null });
  });

  it('no vende dos veces ni un terreno sin precio', async () => {
    expect((await ventas.registrarVenta({ tenantId: T, usuario: beto, esAdmin: false, input: input('V-1') })).tipo).toBe('vendido');
    expect((await ventas.registrarVenta({ tenantId: T, usuario: beto, esAdmin: false, input: input('V-0') })).tipo).toBe('sin_precio');
    expect((await ventas.registrarVenta({ tenantId: 'otra', usuario: beto, esAdmin: false, input: input('V-2') })).tipo).toBe('no_encontrado');
  });

  it('dos vendedores a la vez: solo uno vende', async () => {
    const rs = await Promise.all([
      ventas.registrarVenta({ tenantId: T, usuario: ana, esAdmin: false, input: input('V-2', { forma_pago: 'contado' }) }),
      ventas.registrarVenta({ tenantId: T, usuario: beto, esAdmin: false, input: input('V-2', { forma_pago: 'contado' }) }),
    ]);
    expect(rs.map((r) => r.tipo).sort()).toEqual(['ok', 'vendido']);
  });

  it('un terreno apartado por otro vendedor solo lo vende esa persona o un admin', async () => {
    await repo.cambiarEstadoTerreno({ tenantId: T, proyectoId: proyecto, clave: 'V-3', esperado: 'libre', nuevo: 'apartado', usuarioId: ana.id, esAdmin: false });
    const r = await ventas.registrarVenta({ tenantId: T, usuario: beto, esAdmin: false, input: input('V-3') });
    expect(r).toMatchObject({ tipo: 'bloqueado', responsable: 'ana' });
    expect((await ventas.registrarVenta({ tenantId: T, usuario: beto, esAdmin: false, input: input('V-3', { enganche: 100000 }) })).tipo).toBe('bloqueado');
    const ok = await ventas.registrarVenta({ tenantId: T, usuario: admin, esAdmin: true, input: input('V-3', { enganche: 100000 }) });
    expect(ok).toMatchObject({ tipo: 'invalido' }); // el enganche cubre todo: debe ser de contado
  });

  it('el vendido con venta activa no cambia por el selector; al cancelar vuelve a disponible', async () => {
    const [v] = await ventas.listVentas(T, { vendedorId: ana.id, limite: 1 });
    expect(v.clave).toBe('V-2');
    const cambio = await repo.cambiarEstadoTerreno({ tenantId: T, proyectoId: proyecto, clave: 'V-1', esperado: 'vendido', nuevo: 'libre', usuarioId: admin.id, esAdmin: true });
    expect(cambio).toMatchObject({ tipo: 'con_venta', estado: 'vendido' });

    const [v1] = (await ventas.listVentas(T)).filter((x) => x.clave === 'V-1');
    expect(await ventas.cancelarVenta(T, v1.folio, admin.id, 'Error de captura')).toEqual({ tipo: 'ok' });
    expect(await ventas.cancelarVenta(T, v1.folio, admin.id, null)).toEqual({ tipo: 'ya_cancelada' });
    const [t] = await sql<{ estado: string }[]>`SELECT estado FROM terrenos WHERE proyecto_id = ${proyecto} AND clave = 'V-1'`;
    expect(t.estado).toBe('libre');
    const det = await ventas.getVenta(T, v1.folio);
    expect(det?.cancelacion).toMatchObject({ por: 'jefa', motivo: 'Error de captura' });

    // Ya se puede volver a vender.
    expect((await ventas.registrarVenta({ tenantId: T, usuario: beto, esAdmin: false, input: input('V-1') })).tipo).toBe('ok');
    expect(await ventas.listVentas(T, { vendedorId: beto.id })).toHaveLength(1);
  });
});
