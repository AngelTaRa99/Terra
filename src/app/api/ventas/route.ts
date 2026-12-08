import { NextResponse } from 'next/server';
import { registrarVenta } from '@/lib/db/ventas';
import { rateLimitByIp } from '@/lib/rateLimit';
import { getValidSession } from '@/lib/session';
import { VentaBody } from '@/lib/ventas';

const fail = (error: string, status: number, extra?: object) => NextResponse.json({ error, ...extra }, { status });

/**
 * Registra la venta de un terreno (vendedor o admin con sesión vigente) y lo
 * marca como vendido. Responde el folio; el contrato y el comprobante se
 * piden después en /api/ventas/<folio>/contrato y /comprobante.
 */
export async function POST(request: Request) {
  const session = await getValidSession();
  if (!session) return fail('Tu sesión expiró. Vuelve a entrar.', 401);
  if (!rateLimitByIp(`venta:${session.userId}`, 60 * 1000, 10)) {
    return fail('Demasiadas ventas seguidas. Espera un minuto.', 429);
  }
  const parsed = VentaBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos', 400);

  const r = await registrarVenta({
    tenantId: session.tenantId,
    usuario: { id: session.userId, nombre: session.nombre, email: session.email },
    esAdmin: session.rol === 'admin',
    input: parsed.data,
  });
  switch (r.tipo) {
    case 'no_encontrado':
      return fail('Terreno no encontrado', 404);
    case 'vendido':
      return fail('Este terreno ya está vendido.', 409, { estado: 'vendido' });
    case 'sin_precio':
      return fail('Este terreno no tiene precio. Pide al admin que lo capture.', 409);
    case 'bloqueado':
      return fail(`Lo tiene ${r.responsable ?? 'otro vendedor'}. Solo esa persona o un administrador puede venderlo.`, 409, {
        estado: r.estado,
      });
    case 'invalido':
      return fail(r.error, 400);
    case 'ok':
      return NextResponse.json({ folio: r.venta.folio, total: r.venta.plan.total }, { status: 201 });
  }
}
