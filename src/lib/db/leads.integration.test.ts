/**
 * Prospectos contra Postgres real (se omiten sin DATABASE_URL). Usa dos marcas
 * de prueba propias para no chocar con otras pruebas que corren en paralelo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const HAS_DB = !!process.env.DATABASE_URL;

describe.skipIf(!HAS_DB)('prospectos (integración)', async () => {
  const leads = await import('./leads');
  const repo = await import('./repo');
  const { getSql } = await import('./client');
  const sql = getSql();

  const T = 'test-leads';
  const OTRA = 'test-leads-otra';
  let proyecto: string;
  let borrador: string;
  let proyectoOtra: string;
  let admin: string;
  let v1: string;
  let v2: string;
  let v3: string;
  let vOtra: string;

  const usuario = async (tenant: string, nombre: string, email: string, rol: string, desfaseSeg: number) => {
    const [{ id }] = await sql<{ id: string }[]>`
      INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol, created_at)
      VALUES (${tenant}, ${nombre}, ${email}, 'x:y', ${rol}::usuario_rol,
              NOW() - make_interval(secs => ${desfaseSeg}))
      RETURNING id`;
    return id;
  };

  const terreno = (p: string, tenant: string, clave: string) => sql`
    INSERT INTO terrenos (proyecto_id, tenant_id, clave, ubicacion, area_m2, perimetro_m, medidas_lados)
    VALUES (${p}, ${tenant}, ${clave}, '[]', 100, 40, '{10,10,10,10}')`;

  beforeAll(async () => {
    await sql`DELETE FROM tenants WHERE id IN (${T}, ${OTRA})`;
    await sql`
      INSERT INTO tenants (id, nombre, email_contacto, whatsapp)
      VALUES (${T}, 'Prueba Leads', 'ventas@leads.test', '+52 81 1234 5678'),
             (${OTRA}, 'Otra Marca', 'ventas@otra.test', NULL)`;
    [{ id: proyecto }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${T}, 'lomas', 'Lomas', '{"lat":0,"lng":0}', true) RETURNING id`;
    [{ id: borrador }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${T}, 'borrador', 'Borrador', '{"lat":0,"lng":0}', false) RETURNING id`;
    [{ id: proyectoOtra }] = await sql<{ id: string }[]>`
      INSERT INTO proyectos (tenant_id, slug, nombre, centro, publicado)
      VALUES (${OTRA}, 'otra', 'Otra', '{"lat":0,"lng":0}', true) RETURNING id`;
    await terreno(proyecto, T, 'L-1');
    await terreno(proyecto, T, 'L-2');
    await terreno(proyectoOtra, OTRA, 'O-1');
    admin = await usuario(T, 'Admin Leads', 'admin@leads.test', 'admin', 50);
    v1 = await usuario(T, 'Ana', 'ana@leads.test', 'vendedor', 40);
    v2 = await usuario(T, 'Beto', 'beto@leads.test', 'vendedor', 30);
    v3 = await usuario(T, 'Caro', 'caro@leads.test', 'vendedor', 20);
    vOtra = await usuario(OTRA, 'Otro', 'otro@otra.test', 'vendedor', 10);
  });

  beforeEach(async () => {
    await sql`DELETE FROM leads WHERE tenant_id IN (${T}, ${OTRA})`;
    await sql`UPDATE usuarios SET activo = true WHERE tenant_id = ${T}`;
    await sql`UPDATE terrenos SET estado = 'libre', visita_expira_at = NULL, actualizado_por = NULL
               WHERE tenant_id = ${T}`;
    await leads.setRepartoLeads(T, 'manual');
  });

  afterAll(async () => {
    await sql`DELETE FROM tenants WHERE id IN (${T}, ${OTRA})`;
    await sql.end();
  });

  const nuevo = (extra: Partial<Parameters<typeof leads.crearLead>[0]> = {}) =>
    leads.crearLead({
      tenantId: T,
      nombre: 'Cliente',
      email: 'cliente@correo.test',
      telefono: null,
      mensaje: null,
      proyectoId: proyecto,
      claveTerreno: 'L-1',
      origenHash: null,
      ...extra,
    });

  const crear = async (extra: Partial<Parameters<typeof leads.crearLead>[0]> = {}) => {
    const r = await nuevo(extra);
    if (r.tipo !== 'ok') throw new Error(`esperaba ok, llegó ${r.tipo}`);
    return r;
  };

  it('las marcas nuevas empiezan en modo manual (bolsa privada del admin)', async () => {
    const [{ leads_reparto }] = await sql<{ leads_reparto: string }[]>`
      SELECT leads_reparto FROM tenants WHERE id = ${OTRA}`;
    expect(leads_reparto).toBe('manual');
  });

  it('modo manual: el prospecto queda sin asignar y solo lo ve el admin', async () => {
    const { lead, motivoAsignacion } = await crear();
    expect(lead.asignadoA).toBeNull();
    expect(motivoAsignacion).toBeNull();
    expect(lead.proyectoNombre).toBe('Lomas');

    const deAdmin = await leads.listLeads({ tenantId: T, usuarioId: admin, esAdmin: true });
    const deVendedor = await leads.listLeads({ tenantId: T, usuarioId: v1, esAdmin: false });
    expect(deAdmin.leads.map((l) => l.id)).toEqual([lead.id]);
    expect(deVendedor.leads).toEqual([]);
    expect(deVendedor.reparto).toBe('manual');
  });

  it('modo manual: un vendedor no puede tomar de la bolsa privada', async () => {
    const { lead } = await crear();
    const r = await leads.tomarLead({ tenantId: T, leadId: lead.id, usuarioId: v1 });
    expect(r.tipo).toBe('no_permitido');
  });

  it('modo automático: reparte por turnos entre vendedores activos, sin incluir admins', async () => {
    await leads.setRepartoLeads(T, 'automatico');
    const asignados: (string | null)[] = [];
    for (let i = 0; i < 6; i++) asignados.push((await crear()).lead.asignadoA);
    expect(asignados).toEqual([v1, v2, v3, v1, v2, v3]);
    expect(asignados).not.toContain(admin);
  });

  it('modo automático: un vendedor inactivo no recibe prospectos', async () => {
    await leads.setRepartoLeads(T, 'automatico');
    await sql`UPDATE usuarios SET activo = false WHERE id = ${v2}`;
    const asignados: (string | null)[] = [];
    for (let i = 0; i < 4; i++) asignados.push((await crear()).lead.asignadoA);
    expect(asignados).toEqual([v1, v3, v1, v3]);
  });

  it('modo automático: envíos simultáneos se reparten parejo', async () => {
    await leads.setRepartoLeads(T, 'automatico');
    const rs = await Promise.all(Array.from({ length: 6 }, () => crear()));
    const cuenta = new Map<string | null, number>();
    for (const r of rs) cuenta.set(r.lead.asignadoA, (cuenta.get(r.lead.asignadoA) ?? 0) + 1);
    expect(cuenta.get(v1)).toBe(2);
    expect(cuenta.get(v2)).toBe(2);
    expect(cuenta.get(v3)).toBe(2);
  });

  it('modo bolsa: todos los vendedores ven la bolsa y solo el primero en tomar se lo queda', async () => {
    await leads.setRepartoLeads(T, 'bolsa');
    const { lead } = await crear();
    for (const u of [v1, v2]) {
      const vista = await leads.listLeads({ tenantId: T, usuarioId: u, esAdmin: false });
      expect(vista.leads.map((l) => l.id)).toEqual([lead.id]);
    }

    const [a, b] = await Promise.all([
      leads.tomarLead({ tenantId: T, leadId: lead.id, usuarioId: v1 }),
      leads.tomarLead({ tenantId: T, leadId: lead.id, usuarioId: v2 }),
    ]);
    const tipos = [a.tipo, b.tipo].sort();
    expect(tipos).toEqual(['ok', 'ya_tomado']);
    const ganador = a.tipo === 'ok' ? v1 : v2;
    const perdedor = ganador === v1 ? v2 : v1;

    const delGanador = await leads.listLeads({ tenantId: T, usuarioId: ganador, esAdmin: false });
    const delPerdedor = await leads.listLeads({ tenantId: T, usuarioId: perdedor, esAdmin: false });
    expect(delGanador.leads[0].asignadoA).toBe(ganador);
    expect(delGanador.leads[0].asignadoAt).not.toBeNull();
    expect(delPerdedor.leads).toEqual([]);
  });

  it('en cualquier modo, un terreno en visita o apartado manda el prospecto a su vendedor', async () => {
    for (const modo of ['manual', 'bolsa', 'automatico'] as const) {
      await sql`DELETE FROM leads WHERE tenant_id = ${T}`;
      await leads.setRepartoLeads(T, modo);
      await repo.cambiarEstadoTerreno({
        tenantId: T, proyectoId: proyecto, clave: 'L-2', esperado: 'libre', nuevo: 'en_visita',
        usuarioId: v3, esAdmin: false,
      });
      const r = await crear({ claveTerreno: 'L-2' });
      expect([modo, r.lead.asignadoA, r.motivoAsignacion]).toEqual([modo, v3, 'terreno']);
      await sql`UPDATE terrenos SET estado = 'apartado', visita_expira_at = NULL WHERE tenant_id = ${T} AND clave = 'L-2'`;
      expect((await crear({ claveTerreno: 'L-2' })).lead.asignadoA).toBe(v3);
      await sql`UPDATE terrenos SET estado = 'libre', actualizado_por = NULL WHERE tenant_id = ${T} AND clave = 'L-2'`;
    }
  });

  it('una visita vencida o un vendedor inactivo no se quedan con el prospecto', async () => {
    await sql`UPDATE terrenos SET estado = 'en_visita', actualizado_por = ${v2},
                     visita_expira_at = NOW() - interval '1 minute'
               WHERE tenant_id = ${T} AND clave = 'L-1'`;
    expect((await crear()).lead.asignadoA).toBeNull();

    await sql`UPDATE terrenos SET estado = 'apartado', visita_expira_at = NULL WHERE tenant_id = ${T} AND clave = 'L-1'`;
    await sql`UPDATE usuarios SET activo = false WHERE id = ${v2}`;
    expect((await crear()).lead.asignadoA).toBeNull();
  });

  it('rechaza proyectos de otra marca o sin publicar', async () => {
    expect((await nuevo({ proyectoId: proyectoOtra, claveTerreno: 'O-1' })).tipo).toBe('terreno_invalido');
    expect((await nuevo({ proyectoId: borrador, claveTerreno: null })).tipo).toBe('terreno_invalido');
    // Sin proyecto es un contacto general y la clave se descarta.
    const general = await crear({ proyectoId: null, claveTerreno: 'L-1' });
    expect(general.lead.claveTerreno).toBeNull();
  });

  it('limita los envíos por huella de IP', async () => {
    const origenHash = 'f'.repeat(64);
    for (let i = 0; i < leads.LEADS_LIMITE.max; i++) await crear({ origenHash });
    expect((await nuevo({ origenHash })).tipo).toBe('limite');
    expect((await nuevo({ origenHash: 'e'.repeat(64) })).tipo).toBe('ok');
  });

  it('la base exige correo o teléfono', async () => {
    await expect(nuevo({ email: null, telefono: null })).rejects.toThrow(/contacto_requerido/);
  });

  it('el admin asigna, reasigna y devuelve a la bolsa; el vendedor asignado cambia el estado', async () => {
    const { lead } = await crear();
    const asignado = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: admin, esAdmin: true, asignadoA: v2,
    });
    expect(asignado.tipo === 'ok' && asignado.lead.asignadoNombre).toBe('Beto');

    const otro = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: v1, esAdmin: false, estado: 'contactado',
    });
    expect(otro.tipo).toBe('no_encontrado');

    const propio = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: v2, esAdmin: false, estado: 'contactado',
    });
    expect(propio.tipo === 'ok' && propio.lead.estado).toBe('contactado');
    expect(propio.tipo === 'ok' && propio.lead.asignadoA).toBe(v2);

    const reasignaVendedor = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: v2, esAdmin: false, asignadoA: v1,
    });
    expect(reasignaVendedor.tipo).toBe('no_encontrado');

    const devuelto = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: admin, esAdmin: true, asignadoA: null,
    });
    expect(devuelto.tipo === 'ok' && [devuelto.lead.asignadoA, devuelto.lead.asignadoAt]).toEqual([null, null]);
  });

  it('el admin no puede asignar a un usuario de otra marca ni inactivo', async () => {
    const { lead } = await crear();
    const ajeno = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: admin, esAdmin: true, asignadoA: vOtra,
    });
    expect(ajeno.tipo).toBe('usuario_invalido');
    await sql`UPDATE usuarios SET activo = false WHERE id = ${v1}`;
    const inactivo = await leads.actualizarLead({
      tenantId: T, leadId: lead.id, usuarioId: admin, esAdmin: true, asignadoA: v1,
    });
    expect(inactivo.tipo).toBe('usuario_invalido');
  });

  it('aislamiento: nadie de otra marca ve, toma ni cambia prospectos ajenos', async () => {
    await leads.setRepartoLeads(T, 'bolsa');
    await leads.setRepartoLeads(OTRA, 'bolsa');
    const { lead } = await crear();

    const vista = await leads.listLeads({ tenantId: OTRA, usuarioId: vOtra, esAdmin: true });
    expect(vista.leads).toEqual([]);
    expect((await leads.tomarLead({ tenantId: OTRA, leadId: lead.id, usuarioId: vOtra })).tipo).toBe(
      'no_encontrado'
    );
    const cambio = await leads.actualizarLead({
      tenantId: OTRA, leadId: lead.id, usuarioId: vOtra, esAdmin: true, estado: 'descartado',
    });
    expect(cambio.tipo).toBe('no_encontrado');
    await leads.setRepartoLeads(OTRA, 'manual');
  });

  it('listVendedores devuelve solo usuarios activos de la marca', async () => {
    await sql`UPDATE usuarios SET activo = false WHERE id = ${v3}`;
    const vs = await leads.listVendedores(T);
    expect(vs.map((v) => v.nombre)).toEqual(['Ana', 'Beto', 'Admin Leads']);
  });
});
