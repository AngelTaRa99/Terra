import { createHash } from 'node:crypto';
import { z } from 'zod';

/** Utilidades puras del formulario de prospectos (validación, WhatsApp, huella de IP). */

const vacioANull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

const unaLinea = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s.replace(/\s+/g, ' '));

export const LeadBody = z
  .object({
    nombre: unaLinea(120).pipe(z.string().min(2, 'Escribe tu nombre.')),
    email: z.preprocess(
      vacioANull,
      z.string().trim().toLowerCase().max(255).email('El correo no es válido.').nullable().default(null)
    ),
    telefono: z.preprocess(
      vacioANull,
      z
        .string()
        .trim()
        .max(30)
        .regex(/^\+?[\d\s().-]{7,}$/, 'El teléfono no es válido.')
        .refine((t) => t.replace(/\D/g, '').length >= 7, 'El teléfono no es válido.')
        .nullable()
        .default(null)
    ),
    mensaje: z.preprocess(vacioANull, z.string().trim().max(2000).nullable().default(null)),
    proyecto_id: z.preprocess(vacioANull, z.string().uuid().nullable().default(null)),
    id_terreno: z.preprocess(vacioANull, z.string().trim().max(50).nullable().default(null)),
    /** Campo trampa: invisible para personas; si llega con texto es un bot. */
    website: z.string().max(500).optional(),
  })
  .refine((d) => d.email !== null || d.telefono !== null, {
    message: 'Deja un correo o un teléfono para contactarte.',
    path: ['email'],
  });

export type LeadBodyData = z.infer<typeof LeadBody>;

/** Primer mensaje de error legible de una validación fallida. */
export function primerError(error: z.ZodError): string {
  return error.issues[0]?.message || 'Datos inválidos.';
}

/**
 * Enlace de WhatsApp con el mensaje ya escrito. El número de la marca debe
 * guardarse con código de país (México: 52...). Devuelve null si no hay número.
 */
export function waMeUrl(whatsapp: string | null | undefined, texto: string): string | null {
  const digitos = (whatsapp ?? '').replace(/\D/g, '');
  if (digitos.length < 8) return null;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}`;
}

export function textoWhatsapp(p: { nombre: string; terreno?: string | null; proyecto?: string | null }): string {
  const sobre = p.terreno
    ? ` Me interesa el terreno ${p.terreno}${p.proyecto ? ` de ${p.proyecto}` : ''}.`
    : '';
  return `Hola, soy ${p.nombre}.${sobre} Acabo de dejar mis datos en su página.`;
}

/** IP del cliente según la cabecera del proxy (Vercel la pone siempre). */
export function ipDe(headers: Headers): string {
  return (
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'unknown'
  );
}

/** Huella de la IP con sal secreta: sirve para contar envíos sin guardar la IP. */
export function huellaIp(ip: string, sal: string): string {
  return createHash('sha256').update(`${sal}:${ip}`).digest('hex');
}
