import { NextResponse } from 'next/server';
import { z } from 'zod';
import { calcularCotizacion, generarCotizacionPdf, textoPdf } from '@/lib/cotizacionPdf';
import { getLogoParaPdf, getTerrenoCotizable, registrarCotizacion } from '@/lib/db/cotizaciones';
import { getTenantById } from '@/lib/db/repo';
import { rateLimitByIp } from '@/lib/rateLimit';
import { getValidSession } from '@/lib/session';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

const Body = z
  .object({
    proyecto_id: z.string().uuid(),
    id_terreno: z.string().trim().min(1).max(50),
    cliente: z.string().trim().max(120).optional().transform((s) => (s ? textoPdf(s) || null : null)),
    enganche_pct: z.number().min(0).max(100).optional(),
    meses: z.number().int().min(1).max(360).optional(),
    vigencia_dias: z.number().int().min(1).max(90).default(7),
  })
  .refine((b) => (b.enganche_pct === undefined) === (b.meses === undefined), {
    message: 'Para el plan de pagos indica enganche y meses.',
  });

/**
 * Cotización en PDF de un terreno. Solo vendedores y admins con sesión vigente;
 * la marca sale de la sesión. Cada cotización queda registrada con su folio.
 */
export async function POST(request: Request) {
  const session = await getValidSession();
  if (!session) return fail('Tu sesión expiró. Vuelve a entrar.', 401);
  if (!rateLimitByIp(`cot:${session.userId}`, 60 * 1000, 20)) {
    return fail('Demasiadas cotizaciones seguidas. Espera un minuto.', 429);
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos', 400);
  const b = parsed.data;

  const [tenant, terreno, logo] = await Promise.all([
    getTenantById(session.tenantId),
    getTerrenoCotizable(session.tenantId, b.proyecto_id, b.id_terreno),
    getLogoParaPdf(session.tenantId),
  ]);
  if (!tenant || !terreno) return fail('Terreno no encontrado', 404);
  if (terreno.estado === 'vendido') return fail('Este terreno ya está vendido.', 409);
  if (!(terreno.precioM2 > 0)) return fail('Este terreno no tiene precio. Pide al admin que lo capture.', 409);

  const plan = b.enganche_pct !== undefined && b.meses !== undefined ? { enganchePct: b.enganche_pct, meses: b.meses } : null;
  const { total } = calcularCotizacion(terreno.areaM2, terreno.precioM2, plan);
  const { folio, fecha } = await registrarCotizacion({
    tenantId: session.tenantId,
    proyectoId: b.proyecto_id,
    clave: terreno.clave,
    usuarioId: session.userId,
    cliente: b.cliente,
    areaM2: terreno.areaM2,
    precioM2: terreno.precioM2,
    total,
    enganchePct: plan?.enganchePct ?? null,
    meses: plan?.meses ?? null,
  });

  const pdf = await generarCotizacionPdf({
    folio,
    fecha,
    vigenciaDias: b.vigencia_dias,
    marca: { nombre: tenant.nombre, colorPrimario: tenant.tema.primary, emailContacto: tenant.emailContacto, whatsapp: tenant.whatsapp },
    logo,
    asesor: { nombre: session.nombre, email: session.email },
    cliente: b.cliente,
    terreno: {
      proyecto: terreno.proyectoNombre,
      clave: terreno.clave,
      areaM2: terreno.areaM2,
      perimetroM: terreno.perimetroM,
      medidasLados: terreno.medidasLados,
      ubicacion: terreno.ubicacion,
      precioM2: terreno.precioM2,
      estado: terreno.estado,
    },
    plan,
  });

  const archivo = `cotizacion-${terreno.clave.replace(/[^A-Za-z0-9-]/g, '')}-${folio}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${archivo}"`,
      'Cache-Control': 'no-store',
      'X-Folio': String(folio),
    },
  });
}
