/**
 * Límite de peticiones. Con UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN
 * el contador vive en Upstash Redis y se comparte entre todas las instancias
 * de Vercel (ventana fija). Sin esas variables, o si Upstash no responde, cae
 * al contador en memoria del proceso, que solo protege dentro de una instancia.
 */

const buckets = new Map<string, number[]>();

/** Ventana deslizante en memoria (por proceso). */
export function rateLimitByIp(clave: string, windowMs: number, max: number): boolean {
  const now = Date.now();
  const recent = (buckets.get(clave) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    buckets.set(clave, recent);
    return false;
  }
  recent.push(now);
  buckets.set(clave, recent);
  // Limpieza ocasional para que el mapa no crezca sin fin.
  if (buckets.size > 10_000) {
    buckets.forEach((ts, k) => {
      if (!ts.some((t) => now - t < windowMs)) buckets.delete(k);
    });
  }
  return true;
}

type Fetch = typeof fetch;

/** Cuenta una petición en Upstash; null si no está configurado o falla. */
export async function contarEnUpstash(
  clave: string,
  windowMs: number,
  env: { url?: string; token?: string } = { url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN },
  f: Fetch = fetch,
  ahora = Date.now()
): Promise<number | null> {
  if (!env.url || !env.token) return null;
  const key = `terra:rl:${clave}:${Math.floor(ahora / windowMs)}`;
  try {
    const res = await f(`${env.url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([
        ['INCR', key],
        ['PEXPIRE', key, String(windowMs), 'NX'],
      ]),
      signal: AbortSignal.timeout(1500),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown; error?: string }[];
    const n = Number(data?.[0]?.result);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** true si la petición puede seguir; false si ya se pasó del límite. */
export async function limitar(clave: string, windowMs: number, max: number): Promise<boolean> {
  const n = await contarEnUpstash(clave, windowMs);
  if (n === null) return rateLimitByIp(clave, windowMs, max);
  return n <= max;
}
