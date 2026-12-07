import { z } from 'zod';

/** Validación de los datos de una marca (formulario de /superadmin). Sin dependencias del servidor. */

const Color = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido (usa #RRGGBB).').transform((c) => c.toLowerCase());

const vacioANull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** "https://Ventas.MiMarca.com/" -> "ventas.mimarca.com"; null si viene vacío. */
export function limpiarDominio(v: string): string {
  return v.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');
}

export const DOMINIO_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export const MarcaBody = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre de la marca.').max(255),
  dominio: z.preprocess(
    (v) => (typeof v === 'string' ? (limpiarDominio(v) || null) : v),
    z.string().regex(DOMINIO_RE, 'El dominio no es válido (ej. ventas.mimarca.com).').nullable().default(null)
  ),
  tema: z.object({ primary: Color, secondary: Color, accent: Color, mapBackground: Color }),
  emailContacto: z.string().trim().toLowerCase().email('El correo de contacto no es válido.').max(255),
  whatsapp: z.preprocess(
    vacioANull,
    z.string().trim().transform((s) => s.replace(/\D/g, '')).pipe(
      z.string().min(10, 'El WhatsApp debe llevar código de país (México: 52 + 10 dígitos).').max(15)
    ).nullable().default(null)
  ),
  visitaTimeoutMin: z.coerce.number().int().min(0).max(1440).default(30),
});

export type MarcaData = z.infer<typeof MarcaBody>;

export const TenantIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9-]{1,62}$/, 'El identificador solo admite minúsculas, números y guiones.');

export const TEMA_DEFAULT = { primary: '#059669', secondary: '#0284c7', accent: '#d97706', mapBackground: '#f3f4f6' };

export const LOGO_MAX_BYTES = 300 * 1024;

/** Tipo real de la imagen por sus primeros bytes (no se confía en la extensión). SVG no se acepta. */
export function tipoDeImagen(b: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length > 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === 'RIFF' &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === 'WEBP'
  ) return 'image/webp';
  return null;
}
