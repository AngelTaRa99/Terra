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
  let otroUser: string;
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
    [{ id: otroUser }] = await sql<{ id: string }[]>`
      INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
      VALUES (${ALPHA}, 'Otra Vendedora', 'prueba-integracion-2@alpha.test', 'x:y', 'vendedor')
      ON CONFLICT (email) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id`;
    [{ id: oculto }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${ALPHA}, 'borrador-prueba', 'Borrador', '{"lat":0,"lng":0}', false)
      ON CONFLICT (tenant_id, slug) DO UPDATE SET publicado = false RETURNING id`;
  });

  afterAll(async () => {
    await resetAlt();
    await sql`DELETE FROM terreno_eventos WHERE usuario_id = ${alphaUser}`;
    await sql`DELETE FROM proyectos WHERE id = ${oculto}`;
    await sql`DELETE FROM terreno_eventos WHERE usuario_id = ${otroUser}`;
    await sql`DELETE FROM usuarios WHERE id IN (${alphaUser}, ${otroUser})`;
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

  const ALT = () => ({ tenantId: ALPHA, proyectoId: alphaProyecto, clave: 'ALT-001', esAdmin: false });
  const resetAlt = () =>
    sql`UPDATE terrenos SET estado = 'libre', visita_expira_at = NULL, actualizado_por = NULL
         WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
  const eventos = () =>
    sql<{ estado_anterior: string; estado_nuevo: string; usuario_id: string | null }[]>`
      SELECT estado_anterior, estado_nuevo, usuario_id FROM terreno_eventos
       WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001' ORDER BY id`;

  it('cambia el estado de un terreno propio y lo registra en la bitácora', async () => {
    await resetAlt();
    await sql`DELETE FROM terreno_eventos WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'apartado', usuarioId: alphaUser });
    expect(r).toEqual({ tipo: 'ok', estado: 'apartado', visita_expira_at: null });
    const [row] = await sql`SELECT estado, actualizado_por FROM terrenos
                             WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    expect(row.estado).toBe('apartado');
    expect(row.actualizado_por).toBe(alphaUser);
    expect(await eventos()).toEqual([
      { estado_anterior: 'libre', estado_nuevo: 'apartado', usuario_id: alphaUser },
    ]);
  });

  it('responde conflicto si el estado ya no es el esperado (otro vendedor se adelantó)', async () => {
    await resetAlt();
    await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'apartado', usuarioId: alphaUser });
    const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'vendido', usuarioId: alphaUser });
    expect(r).toMatchObject({ tipo: 'conflicto', estado: 'apartado' });
  });

  it('de dos cambios simultáneos sobre el mismo terreno solo gana uno', async () => {
    await resetAlt();
    const results = await Promise.all(
      (['apartado', 'vendido', 'en_visita'] as const).map((nuevo) =>
        repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo, usuarioId: alphaUser })
      )
    );
    expect(results.filter((r) => r.tipo === 'ok')).toHaveLength(1);
    expect(results.filter((r) => r.tipo === 'conflicto')).toHaveLength(2);
  });

  it('la visita caduca con el timeout del tenant y se libera al leer', async () => {
    await resetAlt();
    const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'en_visita', usuarioId: alphaUser });
    expect(r.tipo).toBe('ok');
    const expira = r.tipo === 'ok' ? Date.parse(r.visita_expira_at!) : 0;
    const [{ timeout }] = await sql<{ timeout: number }[]>`
      SELECT visita_timeout_min AS timeout FROM tenants WHERE id = ${ALPHA}`;
    expect(Math.abs(expira - Date.now() - timeout * 60_000)).toBeLessThan(60_000);

    // Simula que ya pasó el tiempo.
    await sql`UPDATE terrenos SET visita_expira_at = NOW() - INTERVAL '1 second'
               WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    await sql`DELETE FROM terreno_eventos WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;

    const inv = await repo.getInventario(ALPHA);
    const t = inv.proyectos.flatMap((p) => p.terrenos).find((x) => x.id_terreno === 'ALT-001')!;
    expect(t.estado).toBe('libre');
    expect(t.visita_expira_at).toBeNull();
    expect(Number.isNaN(Date.parse(inv.serverNow))).toBe(false);
    expect(await eventos()).toEqual([
      { estado_anterior: 'en_visita', estado_nuevo: 'libre', usuario_id: null },
    ]);
  });

  it('otro vendedor no puede cambiar un terreno en visita aunque reintente con el estado correcto', async () => {
    await resetAlt();
    const visita = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'en_visita', usuarioId: alphaUser });
    expect(visita.tipo).toBe('ok');

    // Primer intento con el estado viejo: conflicto. Reintento ya sabiendo que está en visita: bloqueado.
    const primero = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'apartado', usuarioId: otroUser });
    expect(primero).toMatchObject({ tipo: 'conflicto', estado: 'en_visita' });
    for (const nuevo of ['apartado', 'vendido', 'libre'] as const) {
      const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'en_visita', nuevo, usuarioId: otroUser });
      expect(r).toMatchObject({ tipo: 'bloqueado', estado: 'en_visita', responsable: 'Prueba' });
    }
    const [row] = await sql`SELECT estado, actualizado_por FROM terrenos
                             WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    expect(row).toMatchObject({ estado: 'en_visita', actualizado_por: alphaUser });
  });

  it('quien tiene la visita sí puede cambiarla, y un admin también', async () => {
    await resetAlt();
    await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'en_visita', usuarioId: alphaUser });
    const propio = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'en_visita', nuevo: 'apartado', usuarioId: alphaUser });
    expect(propio.tipo).toBe('ok');
    const otro = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'apartado', nuevo: 'libre', usuarioId: otroUser });
    expect(otro.tipo).toBe('bloqueado');
    const admin = await repo.cambiarEstadoTerreno({
      ...ALT(),
      esAdmin: true,
      esperado: 'apartado',
      nuevo: 'libre',
      usuarioId: otroUser,
    });
    expect(admin.tipo).toBe('ok');
  });

  it('un terreno sin responsable (cargado del KML) lo puede cambiar cualquier vendedor', async () => {
    await sql`UPDATE terrenos SET estado = 'apartado', actualizado_por = NULL
               WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'apartado', nuevo: 'libre', usuarioId: otroUser });
    expect(r.tipo).toBe('ok');
  });

  it('una visita vencida deja de bloquear', async () => {
    await resetAlt();
    await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'en_visita', usuarioId: alphaUser });
    await sql`UPDATE terrenos SET visita_expira_at = NOW() - INTERVAL '1 second'
               WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'apartado', usuarioId: otroUser });
    expect(r.tipo).toBe('ok');
  });

  it('una visita vencida se libera antes de aplicar un cambio', async () => {
    await sql`UPDATE terrenos SET estado = 'en_visita', visita_expira_at = NOW() - INTERVAL '1 second'
               WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
    const r = await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'en_visita', nuevo: 'apartado', usuarioId: alphaUser });
    expect(r).toMatchObject({ tipo: 'conflicto', estado: 'libre' });
  });

  it('un vendedor de Alpha no puede cambiar terrenos de Beta (IDOR)', async () => {
    const [antes] = await sql<{ clave: string; estado: 'libre' | 'en_visita' | 'apartado' | 'vendido' }[]>`
      SELECT clave, estado FROM terrenos WHERE proyecto_id = ${betaProyecto} LIMIT 1`;
    const r = await repo.cambiarEstadoTerreno({
      tenantId: ALPHA,
      proyectoId: betaProyecto,
      clave: antes.clave,
      esperado: antes.estado,
      nuevo: 'vendido',
      usuarioId: alphaUser,
      esAdmin: true,
    });
    expect(r).toEqual({ tipo: 'no_encontrado' });
    const [despues] = await sql`SELECT estado FROM terrenos
                                 WHERE proyecto_id = ${betaProyecto} AND clave = ${antes.clave}`;
    expect(despues.estado).toBe(antes.estado);
  });

  it('revocarSesiones sube session_version', async () => {
    const antes = await repo.getUsuarioSesion(alphaUser);
    await repo.revocarSesiones(alphaUser);
    const despues = await repo.getUsuarioSesion(alphaUser);
    expect(despues!.sessionVersion).toBe(antes!.sessionVersion + 1);
    const u = await repo.findUsuarioByEmail('prueba-integracion@alpha.test');
    expect(u!.sessionVersion).toBe(despues!.sessionVersion);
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

  describe('aviso en tiempo real (trigger con realtime.send simulado)', () => {
    const conStub = async () =>
      (await sql`SELECT to_regclass('realtime.test_messages') AS t`)[0].t !== null;

    it('cada cambio de estado y cada visita vencida avisa al canal de su marca', async (ctx) => {
      if (!(await conStub())) ctx.skip();
      await resetAlt();
      await sql`DELETE FROM realtime.test_messages`;

      await repo.cambiarEstadoTerreno({ ...ALT(), esperado: 'libre', nuevo: 'en_visita', usuarioId: alphaUser });
      await sql`UPDATE terrenos SET visita_expira_at = NOW() - INTERVAL '1 second'
                 WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
      await repo.getInventario(ALPHA);

      const msgs = await sql<{ topic: string; event: string; private: boolean; payload: { clave: string; estado: string } }[]>`
        SELECT topic, event, private, payload FROM realtime.test_messages ORDER BY id`;
      expect(msgs.length).toBeGreaterThanOrEqual(2);
      for (const m of msgs) {
        expect(m).toMatchObject({ topic: `terra:inventario:${ALPHA}`, event: 'terreno', private: false });
        expect(m.payload.clave).toBe('ALT-001');
      }
      expect(msgs[0].payload.estado).toBe('en_visita');
      expect(msgs[msgs.length - 1].payload.estado).toBe('libre');
    });

    it('un cambio que no toca estado ni caducidad no avisa', async (ctx) => {
      if (!(await conStub())) ctx.skip();
      await sql`DELETE FROM realtime.test_messages`;
      await sql`UPDATE terrenos SET precio_m2 = precio_m2 WHERE proyecto_id = ${alphaProyecto} AND clave = 'ALT-001'`;
      expect((await sql`SELECT count(*)::int AS n FROM realtime.test_messages`)[0].n).toBe(0);
    });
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
