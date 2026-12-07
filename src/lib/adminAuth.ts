import 'server-only';
import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SessionPayload } from '@/lib/auth';
import { getValidSession } from '@/lib/session';

/** Sesión de admin vigente, o la respuesta de error lista para devolver. */
export async function requireAdmin(): Promise<{ session: SessionPayload; res?: never } | { session?: never; res: NextResponse }> {
  const session = await getValidSession();
  if (!session) return { res: NextResponse.json({ error: 'Tu sesión expiró. Vuelve a entrar.' }, { status: 401 }) };
  if (session.rol !== 'admin') {
    return { res: NextResponse.json({ error: 'Solo un administrador puede hacer esto.' }, { status: 403 }) };
  }
  return { session };
}

export const fail = (error: string, status: number, extra?: object) =>
  NextResponse.json({ error, ...extra }, { status });

export const Uuid = z.string().uuid();

/** Contraseña temporal legible (sin 0/O, 1/l/I) para dictarla o copiarla. */
export function passwordTemporal(largo = 12): string {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < largo; i++) s += abc[randomInt(abc.length)];
  return s;
}

/** Lee el archivo "archivo" de un multipart; null si falta. */
export async function archivoDe(request: Request): Promise<{ bytes: Uint8Array; form: FormData } | null> {
  const form = await request.formData().catch(() => null);
  const file = form?.get('archivo');
  if (!form || !file || typeof file === 'string') return null;
  return { bytes: new Uint8Array(await file.arrayBuffer()), form };
}

/**
 * Para las páginas de /admin: el layout y la página se renderizan en paralelo,
 * así que cada página vuelve a comprobar la sesión (null = no mostrar nada).
 */
export async function sesionAdmin(): Promise<SessionPayload | null> {
  const session = await getValidSession();
  return session?.rol === 'admin' ? session : null;
}
