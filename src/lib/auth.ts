import { cookies } from 'next/headers';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';

const COOKIE_NAME = 'terra_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

let cachedSecret: string | undefined;

function getSecret(): string {
  if (cachedSecret) return cachedSecret;
  const s = process.env.AUTH_SECRET;
  if (s) {
    cachedSecret = s;
    return s;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET no está configurado');
  }
  return 'terra-demo-secret-change-me';
}

/** Roles que pueden abrir sesión en el portal del tenant (superadmin llega en el Sprint 5). */
export type SessionRol = 'admin' | 'vendedor';

export const SESSION_ROLES: readonly SessionRol[] = ['admin', 'vendedor'];

export interface SessionPayload {
  userId: string;
  nombre: string;
  email: string;
  tenantId: string;
  rol: SessionRol;
  /** usuarios.session_version al iniciar sesión; si cambia, la sesión deja de valer. */
  sv: number;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function sign(data: string): string {
  return createHmac('sha256', getSecret()).update(data).digest('hex');
}

export function createSessionToken(payload: SessionPayload): string {
  const iat = Date.now();
  const exp = iat + SESSION_TTL_SECONDS * 1000;
  const body = Buffer.from(JSON.stringify({ ...payload, iat, exp })).toString(
    'base64url'
  );
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const got = Buffer.from(sig, 'base64url');
  const expected = Buffer.from(sign(body), 'base64url');
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.userId || !payload.rol || typeof payload.sv !== 'number') return null;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

export async function setSession(payload: SessionPayload): Promise<void> {
  const store = await cookies();
  const secure =
    process.env.NODE_ENV === 'production' && process.env.AUTH_COOKIE_SECURE !== 'false';
  store.set(COOKIE_NAME, createSessionToken(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
}

export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}
// ---------- Sesión de superadmin ----------
// Cookie aparte: la sesión normal (terra_session) nunca lleva el rol
// superadmin, así que ninguna ruta de marca acepta a un superadmin por error.

const SUPER_COOKIE = 'terra_super';
const SUPER_TTL_SECONDS = 60 * 60 * 12;

export interface SuperSessionPayload {
  userId: string;
  nombre: string;
  email: string;
  rol: 'superadmin';
  sv: number;
}

export async function setSuperSession(payload: SuperSessionPayload): Promise<void> {
  const store = await cookies();
  const secure =
    process.env.NODE_ENV === 'production' && process.env.AUTH_COOKIE_SECURE !== 'false';
  const iat = Date.now();
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat, exp: iat + SUPER_TTL_SECONDS * 1000 })
  ).toString('base64url');
  store.set(SUPER_COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: SUPER_TTL_SECONDS,
  });
}

export async function clearSuperSession(): Promise<void> {
  const store = await cookies();
  store.set(SUPER_COOKIE, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
}

export async function getSuperSession(): Promise<SuperSessionPayload | null> {
  const token = (await cookies()).get(SUPER_COOKIE)?.value;
  if (!token) return null;
  const p = verifySessionToken(token) as unknown as SuperSessionPayload | null;
  return p && p.rol === 'superadmin' ? p : null;
}
