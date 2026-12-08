import { z } from 'zod';

/** Reglas de una venta que comparten el formulario, la API y los PDF. */

const r2 = (n: number) => Math.round(n * 100) / 100;

const texto = (min: number, max: number, msg: string) => z.string().trim().min(min, msg).max(max, msg);
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((s) => (s ? s : null));
const telefono = (msg: string) =>
  z
    .string()
    .transform((s) => s.replace(/[^\d+]/g, ''))
    .refine((s) => /^\+?\d{10,15}$/.test(s), msg);

export const VentaBody = z
  .object({
    proyecto_id: z.string().uuid(),
    id_terreno: z.string().trim().min(1).max(50),
    comprador: z.object({
      nombre: texto(3, 120, 'Escribe el nombre completo del comprador.'),
      telefono: telefono('El teléfono del comprador debe tener 10 dígitos o más.'),
      email: z
        .string()
        .trim()
        .max(255)
        .optional()
        .nullable()
        .transform((s) => (s ? s.toLowerCase() : null))
        .refine((s) => s === null || z.string().email().safeParse(s).success, 'El correo del comprador no es válido.'),
      domicilio: texto(5, 400, 'Escribe el domicilio del comprador.'),
      identificacion: opcional(60),
      ocupacion: opcional(120),
    }),
    beneficiario: z
      .object({
        nombre: texto(3, 120, 'Escribe el nombre completo del beneficiario.'),
        parentesco: opcional(60),
        telefono: z
          .string()
          .optional()
          .nullable()
          .transform((s) => (s ? s.replace(/[^\d+]/g, '') : null))
          .refine((s) => s === null || /^\+?\d{10,15}$/.test(s), 'El teléfono del beneficiario debe tener 10 dígitos o más.'),
      })
      .nullable()
      .optional()
      .transform((b) => b ?? null),
    forma_pago: z.enum(['contado', 'plazos']),
    enganche: z.number().min(0).optional(),
    meses: z.number().int().min(1, 'Los meses van de 1 a 360.').max(360, 'Los meses van de 1 a 360.').optional(),
    dia_pago: z.number().int().min(1, 'El día de pago va del 1 al 28.').max(28, 'El día de pago va del 1 al 28.').optional(),
    notas: opcional(1000),
  })
  .refine((b) => b.forma_pago === 'contado' || (b.enganche !== undefined && b.meses !== undefined && b.dia_pago !== undefined), {
    message: 'Para pago a plazos indica enganche, meses y día de pago.',
  });

export type VentaInput = z.infer<typeof VentaBody>;

export interface PlanVenta {
  total: number;
  enganche: number;
  saldo: number;
  meses: number | null;
  mensualidad: number | null;
  ultimaMensualidad: number | null;
  diaPago: number | null;
}

/**
 * Montos de la venta. De contado el enganche es el total. A plazos la
 * mensualidad se redondea a centavos y la última absorbe la diferencia para que
 * la suma cuadre exacta con el saldo.
 */
export function calcularPlan(
  total: number,
  forma: 'contado' | 'plazos',
  enganche = 0,
  meses: number | null = null,
  diaPago: number | null = null
): PlanVenta | { error: string } {
  const t = r2(total);
  if (forma === 'contado') {
    return { total: t, enganche: t, saldo: 0, meses: null, mensualidad: null, ultimaMensualidad: null, diaPago: null };
  }
  const e = r2(enganche);
  if (!meses || !diaPago) return { error: 'Para pago a plazos indica meses y día de pago.' };
  if (e >= t) return { error: 'El enganche cubre todo el precio: registra la venta de contado.' };
  const saldo = r2(t - e);
  const mensualidad = r2(saldo / meses);
  const ultima = r2(saldo - mensualidad * (meses - 1));
  if (ultima <= 0) return { error: 'Revisa el enganche y los meses: la última mensualidad sale en cero.' };
  return { total: t, enganche: e, saldo, meses, mensualidad, ultimaMensualidad: ultima, diaPago };
}

export interface Pago {
  numero: number;
  fecha: Date;
  monto: number;
  saldoDespues: number;
}

/** Año, mes (0-11) y día de una fecha en la hora de la Ciudad de México. */
function fechaMx(d: Date): { y: number; m: number } {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit' })
    .formatToParts(d)
    .reduce<Record<string, string>>((acc, p) => ((acc[p.type] = p.value), acc), {});
  return { y: Number(partes.year), m: Number(partes.month) - 1 };
}

/**
 * Calendario de mensualidades: la primera vence el día de pago del mes
 * siguiente a la venta. Las fechas se fijan a mediodía de la Ciudad de México
 * para que no cambien de día al imprimirlas.
 */
export function calendarioPagos(plan: PlanVenta, fechaVenta: Date): Pago[] {
  if (!plan.meses || !plan.mensualidad || !plan.diaPago || plan.ultimaMensualidad === null) return [];
  const { y, m } = fechaMx(fechaVenta);
  const pagos: Pago[] = [];
  let saldo = plan.saldo;
  for (let i = 1; i <= plan.meses; i++) {
    const monto = i === plan.meses ? plan.ultimaMensualidad : plan.mensualidad;
    saldo = r2(saldo - monto);
    pagos.push({ numero: i, fecha: new Date(Date.UTC(y, m + i, plan.diaPago, 18)), monto, saldoDespues: saldo });
  }
  return pagos;
}

export const FORMA_PAGO_TXT = { contado: 'De contado', plazos: 'A plazos' } as const;
