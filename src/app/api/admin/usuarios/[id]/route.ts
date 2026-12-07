import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashPassword } from '@/lib/auth';
import { actualizarUsuario, listUsuariosAdmin } from '@/lib/db/admin';
import { fail, passwordTemporal, requireAdmin, Uuid } from '@/lib/adminAuth';
import { DEMO_ADMINS, DEMO_USERS, isDemoMode } from '@/lib/demo';

const Body = z
  .object({
    nombre: z.string().trim().min(2).max(255).optional(),
    rol: z.enum(['vendedor', 'admin']).optional(),
    activo: z.boolean().optional(),
    /** Genera una contraseña temporal nueva y cierra sus sesiones. */
    nuevaPassword: z.literal(true).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Nada que cambiar');

const DEMO_EMAILS = new Set([
  ...Object.values(DEMO_USERS).flat().map((u) => u.email),
  ...Object.values(DEMO_ADMINS).map((u) => u.email),
]);

/**
 * Editar un usuario de la marca. Desactivarlo, cambiarle el rol o la contraseña
 * cierra sus sesiones abiertas al instante. Un admin no puede quitarse a sí
 * mismo el rol ni desactivarse (la marca se quedaría sin quien la administre).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, res } = await requireAdmin();
  if (res) return res;
  const { id } = await params;
  if (!Uuid.safeParse(id).success) return fail('Usuario no encontrado', 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail('Datos inválidos', 400);
  const b = parsed.data;

  if (id === session.userId && (b.activo === false || (b.rol && b.rol !== 'admin'))) {
    return fail('No puedes desactivarte ni quitarte el rol de admin a ti mismo.', 400);
  }
  if (id === session.userId && b.nuevaPassword) {
    return fail('Para tu propia contraseña usa "Mi contraseña".', 400);
  }
  if (isDemoMode()) {
    const objetivo = (await listUsuariosAdmin(session.tenantId)).find((u) => u.id === id);
    if (objetivo && DEMO_EMAILS.has(objetivo.email)) {
      return fail('Los usuarios demo no se pueden modificar; crea uno nuevo para probar.', 403);
    }
  }

  const temporal = b.nuevaPassword ? passwordTemporal() : undefined;
  const ok = await actualizarUsuario(session.tenantId, id, {
    nombre: b.nombre,
    rol: b.rol,
    activo: b.activo,
    passwordHash: temporal ? hashPassword(temporal) : undefined,
  });
  if (!ok) return fail('Usuario no encontrado', 404);
  return NextResponse.json({ ok: true, ...(temporal ? { passwordTemporal: temporal } : {}) });
}
