import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { cambiarEstadoTerreno, getInventario } from '@/lib/db/repo';
import { getValidSession } from '@/lib/session';
import { getRequestTenant } from '@/lib/tenant/server';
import { TERRENO_ESTADOS, TerrenoEstado } from '@/types';

/** Inventario público: proyectos publicados del tenant del dominio, con visitas vencidas ya liberadas. */
export async function GET() {
  const tenant = await getRequestTenant();
  if (!tenant) {
    return NextResponse.json({ error: 'Tenant no encontrado' }, { status: 404 });
  }
  const inventario = await getInventario(tenant.id);
  return NextResponse.json(inventario, { headers: { 'Cache-Control': 'no-store' } });
}

const Estado = z.enum(TERRENO_ESTADOS as [TerrenoEstado, ...TerrenoEstado[]]);

const PatchBody = z.object({
  proyecto_id: z.string().uuid(),
  id_terreno: z.string().trim().min(1).max(50),
  /** Estado que el vendedor veía; si ya cambió, responde 409. */
  esperado: Estado,
  estado: Estado,
});

/** Cambio de estado: el tenant sale de la sesión, nunca del cuerpo. */
export async function PATCH(request: NextRequest) {
  const session = await getValidSession();
  if (!session) {
    return NextResponse.json({ error: 'Tu sesión expiró. Vuelve a entrar.' }, { status: 401 });
  }

  const parsed = PatchBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  const { proyecto_id, id_terreno, esperado, estado } = parsed.data;

  const r = await cambiarEstadoTerreno({
    tenantId: session.tenantId,
    proyectoId: proyecto_id,
    clave: id_terreno,
    esperado,
    nuevo: estado,
    usuarioId: session.userId,
    esAdmin: session.rol === 'admin',
  });

  if (r.tipo === 'no_encontrado') {
    return NextResponse.json({ error: 'Terreno no encontrado' }, { status: 404 });
  }
  if (r.tipo === 'bloqueado') {
    const quien = r.responsable ?? 'otro vendedor';
    return NextResponse.json(
      {
        error: `Lo tiene ${quien}. Solo esa persona o un administrador puede cambiarlo.`,
        motivo: 'bloqueado',
        estado: r.estado,
        visita_expira_at: r.visita_expira_at,
      },
      { status: 409 }
    );
  }
  if (r.tipo === 'con_venta') {
    return NextResponse.json(
      {
        error: `Este terreno tiene la venta con folio ${r.folio}. Para liberarlo, un administrador debe cancelar la venta en el panel.`,
        motivo: 'con_venta',
        estado: r.estado,
        visita_expira_at: r.visita_expira_at,
      },
      { status: 409 }
    );
  }
  if (r.tipo === 'conflicto') {
    return NextResponse.json(
      {
        error: 'Otro vendedor cambió este terreno antes que tú.',
        motivo: 'conflicto',
        estado: r.estado,
        visita_expira_at: r.visita_expira_at,
      },
      { status: 409 }
    );
  }
  return NextResponse.json({ estado: r.estado, visita_expira_at: r.visita_expira_at });
}
