import { NextResponse } from 'next/server';
import { getLogoParaPdf } from '@/lib/db/cotizaciones';
import { getTenantById } from '@/lib/db/repo';
import { getVenta } from '@/lib/db/ventas';
import { getValidSession } from '@/lib/session';
import { generarComprobantePdf, generarContratoPdf } from '@/lib/ventaPdf';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const GENERADORES = { contrato: generarContratoPdf, comprobante: generarComprobantePdf } as const;

/**
 * Contrato o comprobante en PDF de una venta. Lo ve quien hizo la venta o un
 * admin de la marca. Se abre en el visor del navegador listo para imprimir;
 * con ?descargar=1 se descarga.
 */
export async function GET(request: Request, ctx: { params: Promise<{ folio: string; doc: string }> }) {
  const session = await getValidSession();
  if (!session) return fail('Tu sesión expiró. Vuelve a entrar.', 401);
  const { folio: folioTxt, doc } = await ctx.params;
  const folio = Number(folioTxt);
  if (!Number.isSafeInteger(folio) || folio <= 0 || !(doc in GENERADORES)) return fail('No encontrado', 404);

  const [venta, tenant, logo] = await Promise.all([
    getVenta(session.tenantId, folio),
    getTenantById(session.tenantId),
    getLogoParaPdf(session.tenantId),
  ]);
  if (!venta || !tenant) return fail('Venta no encontrada', 404);
  if (session.rol !== 'admin' && venta.vendedorId !== session.userId) return fail('Venta no encontrada', 404);

  const pdf = await GENERADORES[doc as keyof typeof GENERADORES]({
    folio: venta.folio,
    fecha: venta.fecha,
    estado: venta.estado,
    marca: { nombre: tenant.nombre, colorPrimario: tenant.tema.primary, emailContacto: tenant.emailContacto, whatsapp: tenant.whatsapp },
    logo,
    vendedor: venta.vendedor,
    terreno: venta.terreno,
    comprador: venta.comprador,
    beneficiario: venta.beneficiario,
    formaPago: venta.formaPago,
    plan: venta.plan,
    notas: venta.notas,
  });

  const archivo = `${doc}-${venta.clave.replace(/[^A-Za-z0-9-]/g, '')}-${String(venta.folio).padStart(6, '0')}.pdf`;
  const descargar = new URL(request.url).searchParams.has('descargar');
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="${archivo}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
