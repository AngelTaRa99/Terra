import 'server-only';
import { getSql } from './client';
import { liberarVisitasVencidas } from './repo';
import { Coordenada, TerrenoEstado } from '@/types';
import { calcularPlan, PlanVenta, VentaInput } from '@/lib/ventas';

export interface Venta {
  folio: number;
  fecha: Date;
  estado: 'activa' | 'cancelada';
  proyectoId: string | null;
  clave: string;
  vendedorId: string | null;
  vendedor: { nombre: string; email: string };
  terreno: {
    proyecto: string;
    clave: string;
    areaM2: number;
    perimetroM: number;
    medidasLados: number[];
    ubicacion: Coordenada[];
    precioM2: number;
  };
  comprador: {
    nombre: string;
    telefono: string;
    email: string | null;
    domicilio: string;
    identificacion: string | null;
    ocupacion: string | null;
  };
  beneficiario: { nombre: string; parentesco: string | null; telefono: string | null } | null;
  formaPago: 'contado' | 'plazos';
  plan: PlanVenta;
  notas: string | null;
  cancelacion: { fecha: Date; por: string | null; motivo: string | null } | null;
}

interface VentaRow {
  id: string;
  created_at: Date;
  estado: 'activa' | 'cancelada';
  proyecto_id: string | null;
  clave_terreno: string;
  vendedor_id: string | null;
  vendedor_nombre: string;
  vendedor_email: string;
  proyecto_nombre: string;
  area_m2: string;
  perimetro_m: string;
  medidas_lados: string[];
  ubicacion: Coordenada[];
  precio_m2: string;
  comprador_nombre: string;
  comprador_telefono: string;
  comprador_email: string | null;
  comprador_domicilio: string;
  comprador_identificacion: string | null;
  comprador_ocupacion: string | null;
  beneficiario_nombre: string | null;
  beneficiario_parentesco: string | null;
  beneficiario_telefono: string | null;
  total: string;
  forma_pago: 'contado' | 'plazos';
  enganche: string;
  meses: number | null;
  mensualidad: string | null;
  dia_pago: number | null;
  notas: string | null;
  cancelada_at: Date | null;
  cancelada_por_nombre: string | null;
  motivo_cancelacion: string | null;
}

function aVenta(r: VentaRow): Venta {
  const total = Number(r.total);
  const enganche = Number(r.enganche);
  const saldo = Math.round((total - enganche) * 100) / 100;
  const mensualidad = r.mensualidad === null ? null : Number(r.mensualidad);
  return {
    folio: Number(r.id),
    fecha: r.created_at,
    estado: r.estado,
    proyectoId: r.proyecto_id,
    clave: r.clave_terreno,
    vendedorId: r.vendedor_id,
    vendedor: { nombre: r.vendedor_nombre, email: r.vendedor_email },
    terreno: {
      proyecto: r.proyecto_nombre,
      clave: r.clave_terreno,
      areaM2: Number(r.area_m2),
      perimetroM: Number(r.perimetro_m),
      medidasLados: r.medidas_lados.map(Number),
      ubicacion: r.ubicacion,
      precioM2: Number(r.precio_m2),
    },
    comprador: {
      nombre: r.comprador_nombre,
      telefono: r.comprador_telefono,
      email: r.comprador_email,
      domicilio: r.comprador_domicilio,
      identificacion: r.comprador_identificacion,
      ocupacion: r.comprador_ocupacion,
    },
    beneficiario: r.beneficiario_nombre
      ? { nombre: r.beneficiario_nombre, parentesco: r.beneficiario_parentesco, telefono: r.beneficiario_telefono }
      : null,
    formaPago: r.forma_pago,
    plan: {
      total,
      enganche,
      saldo,
      meses: r.meses,
      mensualidad,
      ultimaMensualidad:
        r.meses && mensualidad !== null ? Math.round((saldo - mensualidad * (r.meses - 1)) * 100) / 100 : null,
      diaPago: r.dia_pago,
    },
    notas: r.notas,
    cancelacion: r.cancelada_at
      ? { fecha: r.cancelada_at, por: r.cancelada_por_nombre, motivo: r.motivo_cancelacion }
      : null,
  };
}

export type RegistroVenta =
  | { tipo: 'ok'; venta: Venta }
  | { tipo: 'no_encontrado' }
  | { tipo: 'vendido' }
  | { tipo: 'sin_precio' }
  | { tipo: 'bloqueado'; responsable: string | null; estado: TerrenoEstado }
  | { tipo: 'invalido'; error: string };

/**
 * Registra la venta y marca el terreno como vendido en una sola transacción.
 * Bloquea la fila del terreno, así que dos vendedores no pueden vender el mismo
 * a la vez. Aplica la misma regla que el cambio de estado: un terreno en visita
 * o apartado por otra persona solo lo vende esa persona o un admin.
 * El precio sale de la base, nunca del formulario.
 */
export async function registrarVenta(p: {
  tenantId: string;
  usuario: { id: string; nombre: string; email: string };
  esAdmin: boolean;
  input: VentaInput;
}): Promise<RegistroVenta> {
  const { tenantId, usuario, esAdmin, input } = p;
  return getSql().begin(async (tx) => {
    await liberarVisitasVencidas(tenantId, tx);
    const [t] = await tx<
      {
        clave: string;
        proyecto: string;
        area_m2: string;
        perimetro_m: string;
        medidas_lados: string[];
        ubicacion: Coordenada[];
        precio_m2: string;
        estado: TerrenoEstado;
        actualizado_por: string | null;
        responsable: string | null;
      }[]
    >`
      SELECT t.clave, p.nombre AS proyecto, t.area_m2, t.perimetro_m, t.medidas_lados, t.ubicacion, t.precio_m2,
             t.estado, t.actualizado_por, u.nombre AS responsable
        FROM terrenos t
        JOIN proyectos p ON p.id = t.proyecto_id
        LEFT JOIN usuarios u ON u.id = t.actualizado_por
       WHERE t.tenant_id = ${tenantId} AND t.proyecto_id = ${input.proyecto_id} AND t.clave = ${input.id_terreno}
         FOR UPDATE OF t`;
    if (!t) return { tipo: 'no_encontrado' };
    if (t.estado === 'vendido') return { tipo: 'vendido' };
    if (!(Number(t.precio_m2) > 0)) return { tipo: 'sin_precio' };
    if (t.estado !== 'libre' && t.actualizado_por && t.actualizado_por !== usuario.id && !esAdmin) {
      return { tipo: 'bloqueado', responsable: t.responsable, estado: t.estado };
    }

    const total = Math.round(Number(t.area_m2) * Number(t.precio_m2) * 100) / 100;
    const plan = calcularPlan(total, input.forma_pago, input.enganche, input.meses ?? null, input.dia_pago ?? null);
    if ('error' in plan) return { tipo: 'invalido', error: plan.error };

    await tx`
      UPDATE terrenos SET estado = 'vendido', visita_expira_at = NULL, actualizado_por = ${usuario.id}, updated_at = NOW()
       WHERE proyecto_id = ${input.proyecto_id} AND clave = ${t.clave}`;
    await tx`
      INSERT INTO terreno_eventos (tenant_id, proyecto_id, clave, estado_anterior, estado_nuevo, usuario_id)
      VALUES (${tenantId}, ${input.proyecto_id}, ${t.clave}, ${t.estado}::terreno_estado, 'vendido', ${usuario.id})`;

    const c = input.comprador;
    const b = input.beneficiario;
    const [row] = await tx<VentaRow[]>`
      INSERT INTO ventas (
        tenant_id, proyecto_id, clave_terreno, vendedor_id, vendedor_nombre, vendedor_email,
        proyecto_nombre, area_m2, perimetro_m, medidas_lados, ubicacion, precio_m2,
        comprador_nombre, comprador_telefono, comprador_email, comprador_domicilio, comprador_identificacion, comprador_ocupacion,
        beneficiario_nombre, beneficiario_parentesco, beneficiario_telefono,
        total, forma_pago, enganche, meses, mensualidad, dia_pago, notas)
      VALUES (
        ${tenantId}, ${input.proyecto_id}, ${t.clave}, ${usuario.id}, ${usuario.nombre}, ${usuario.email},
        ${t.proyecto}, ${t.area_m2}, ${t.perimetro_m}, ${t.medidas_lados}, ${tx.json(t.ubicacion as never)}, ${t.precio_m2},
        ${c.nombre}, ${c.telefono}, ${c.email}, ${c.domicilio}, ${c.identificacion}, ${c.ocupacion},
        ${b?.nombre ?? null}, ${b?.parentesco ?? null}, ${b?.telefono ?? null},
        ${plan.total}, ${input.forma_pago}, ${plan.enganche}, ${plan.meses}, ${plan.mensualidad}, ${plan.diaPago}, ${input.notas})
      RETURNING *, NULL::text AS cancelada_por_nombre`;
    return { tipo: 'ok', venta: aVenta(row) };
  });
}

/** Una venta del tenant con todos sus datos. */
export async function getVenta(tenantId: string, folio: number): Promise<Venta | null> {
  const rows = await getSql()<VentaRow[]>`
    SELECT v.*, u.nombre AS cancelada_por_nombre
      FROM ventas v LEFT JOIN usuarios u ON u.id = v.cancelada_por
     WHERE v.tenant_id = ${tenantId} AND v.id = ${folio}`;
  return rows[0] ? aVenta(rows[0]) : null;
}

export interface VentaResumen {
  folio: number;
  fecha: Date;
  estado: 'activa' | 'cancelada';
  clave: string;
  proyecto: string;
  comprador: string;
  vendedor: string;
  vendedorId: string | null;
  total: number;
  formaPago: 'contado' | 'plazos';
  meses: number | null;
  mensualidad: number | null;
}

/** Ventas del tenant, las más recientes primero; con vendedorId, solo las de esa persona. */
export async function listVentas(tenantId: string, o: { vendedorId?: string; limite?: number } = {}): Promise<VentaResumen[]> {
  const sql = getSql();
  const rows = await sql<
    {
      id: string;
      created_at: Date;
      estado: 'activa' | 'cancelada';
      clave_terreno: string;
      proyecto_nombre: string;
      comprador_nombre: string;
      vendedor_nombre: string;
      vendedor_id: string | null;
      total: string;
      forma_pago: 'contado' | 'plazos';
      meses: number | null;
      mensualidad: string | null;
    }[]
  >`
    SELECT id, created_at, estado, clave_terreno, proyecto_nombre, comprador_nombre, vendedor_nombre, vendedor_id,
           total, forma_pago, meses, mensualidad
      FROM ventas
     WHERE tenant_id = ${tenantId} ${o.vendedorId ? sql`AND vendedor_id = ${o.vendedorId}` : sql``}
     ORDER BY created_at DESC, id DESC
     LIMIT ${o.limite ?? 500}`;
  return rows.map((r) => ({
    folio: Number(r.id),
    fecha: r.created_at,
    estado: r.estado,
    clave: r.clave_terreno,
    proyecto: r.proyecto_nombre,
    comprador: r.comprador_nombre,
    vendedor: r.vendedor_nombre,
    vendedorId: r.vendedor_id,
    total: Number(r.total),
    formaPago: r.forma_pago,
    meses: r.meses,
    mensualidad: r.mensualidad === null ? null : Number(r.mensualidad),
  }));
}

export type CancelacionVenta = { tipo: 'ok' } | { tipo: 'no_encontrada' } | { tipo: 'ya_cancelada' };

/**
 * Cancela una venta (solo admin) y, si el terreno sigue vendido, lo devuelve a
 * disponible con su evento en la bitácora. La venta no se borra: queda como
 * cancelada para el historial.
 */
export async function cancelarVenta(tenantId: string, folio: number, adminId: string, motivo: string | null): Promise<CancelacionVenta> {
  return getSql().begin(async (tx) => {
    const [v] = await tx<{ estado: 'activa' | 'cancelada'; proyecto_id: string | null; clave_terreno: string }[]>`
      SELECT estado, proyecto_id, clave_terreno FROM ventas WHERE tenant_id = ${tenantId} AND id = ${folio} FOR UPDATE`;
    if (!v) return { tipo: 'no_encontrada' };
    if (v.estado === 'cancelada') return { tipo: 'ya_cancelada' };
    await tx`
      UPDATE ventas SET estado = 'cancelada', cancelada_at = NOW(), cancelada_por = ${adminId}, motivo_cancelacion = ${motivo}
       WHERE id = ${folio}`;
    if (v.proyecto_id) {
      const liberados = await tx`
        UPDATE terrenos SET estado = 'libre', visita_expira_at = NULL, actualizado_por = ${adminId}, updated_at = NOW()
         WHERE tenant_id = ${tenantId} AND proyecto_id = ${v.proyecto_id} AND clave = ${v.clave_terreno} AND estado = 'vendido'
        RETURNING clave`;
      if (liberados.length) {
        await tx`
          INSERT INTO terreno_eventos (tenant_id, proyecto_id, clave, estado_anterior, estado_nuevo, usuario_id)
          VALUES (${tenantId}, ${v.proyecto_id}, ${v.clave_terreno}, 'vendido', 'libre', ${adminId})`;
      }
    }
    return { tipo: 'ok' };
  });
}
