import { after, NextRequest, NextResponse } from 'next/server';
import { crearLead, getEmailUsuario, listLeads, listVendedores } from '@/lib/db/leads';
import { enviarCorreo } from '@/lib/email';
import { huellaIp, ipDe, LeadBody, primerError, textoWhatsapp, waMeUrl } from '@/lib/leads';
import { rateLimitByIp } from '@/lib/rateLimit';
import { getValidSession } from '@/lib/session';
import { getRequestTenant } from '@/lib/tenant/server';
import { BandejaLeads } from '@/types/lead';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Formulario público de contacto. La marca sale del dominio, nunca del cuerpo.
 * Límite de envíos por IP en dos capas: en memoria (rápido, por instancia) y
 * en la base con una huella de la IP (vale aunque haya varias instancias).
 */
export async function POST(request: NextRequest) {
  const ip = ipDe(request.headers);
  if (!rateLimitByIp(`lead:${ip}`, 10 * 60 * 1000, 8)) {
    return fail('Enviaste varios mensajes seguidos. Espera unos minutos e inténtalo de nuevo.', 429);
  }

  const parsed = LeadBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(primerError(parsed.error), 400);
  const d = parsed.data;

  const tenant = await getRequestTenant();
  if (!tenant) return fail('No se identificó la marca de este sitio.', 404);

  const textoWa = textoWhatsapp({ nombre: d.nombre, terreno: d.id_terreno });
  const whatsapp = waMeUrl(tenant.whatsapp, textoWa);

  // Bot que llenó el campo trampa: respuesta normal, pero no se guarda nada.
  if (d.website) return NextResponse.json({ ok: true, whatsapp });

  try {
    const r = await crearLead({
      tenantId: tenant.id,
      nombre: d.nombre,
      email: d.email,
      telefono: d.telefono,
      mensaje: d.mensaje,
      proyectoId: d.proyecto_id,
      claveTerreno: d.id_terreno,
      origenHash: ip === 'unknown' ? null : huellaIp(ip, process.env.AUTH_SECRET || 'terra-dev'),
    });
    if (r.tipo === 'limite') {
      return fail('Enviaste varios mensajes seguidos. Espera unos minutos e inténtalo de nuevo.', 429);
    }
    if (r.tipo === 'terreno_invalido') return fail('Ese proyecto ya no está disponible.', 400);

    const { lead } = r;
    const origen = request.nextUrl.origin;
    after(async () => {
      const para = new Set([tenant.emailContacto]);
      if (lead.asignadoA) {
        const correoVendedor = await getEmailUsuario(tenant.id, lead.asignadoA);
        if (correoVendedor) para.add(correoVendedor);
      }
      const terreno = lead.claveTerreno
        ? `Terreno: ${lead.claveTerreno}${lead.proyectoNombre ? ` (${lead.proyectoNombre})` : ''}`
        : 'Contacto general';
      await enviarCorreo({
        to: Array.from(para),
        replyTo: lead.email,
        subject: `Nuevo prospecto: ${lead.nombre}${lead.claveTerreno ? ` · ${lead.claveTerreno}` : ''}`,
        text: [
          `Nuevo prospecto en ${tenant.nombre}`,
          '',
          `Nombre: ${lead.nombre}`,
          `Correo: ${lead.email ?? '—'}`,
          `Teléfono: ${lead.telefono ?? '—'}`,
          terreno,
          `Asignado a: ${lead.asignadoNombre ?? 'sin asignar (bolsa)'}`,
          '',
          lead.mensaje ? `Mensaje:\n${lead.mensaje}` : 'Sin mensaje.',
          '',
          `Bandeja de prospectos: ${origen}/prospectos`,
        ].join('\n'),
      });
    });

    return NextResponse.json({ ok: true, whatsapp }, { status: 201 });
  } catch (err) {
    console.error('[leads]', err);
    return fail('No pudimos guardar tu mensaje. Inténtalo de nuevo en un momento.', 500);
  }
}

/** Bandeja: el admin ve todos; el vendedor los suyos y la bolsa abierta. */
export async function GET() {
  const session = await getValidSession();
  if (!session) return fail('Tu sesión expiró. Vuelve a entrar.', 401);
  const esAdmin = session.rol === 'admin';
  const [bandeja, vendedores] = await Promise.all([
    listLeads({ tenantId: session.tenantId, usuarioId: session.userId, esAdmin }),
    esAdmin ? listVendedores(session.tenantId) : Promise.resolve(undefined),
  ]);
  const body: BandejaLeads = { ...bandeja, ...(vendedores ? { vendedores } : {}) };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
