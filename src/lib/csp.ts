/**
 * Content-Security-Policy con nonce por petición. Next.js lee la cabecera de la
 * petición y pone el nonce en sus propios <script>, así que un script inyectado
 * (XSS) no corre. Todas las páginas son dinámicas, por eso el nonce funciona.
 * Los estilos permiten 'unsafe-inline' porque los colores de cada marca van en
 * atributos style.
 */
export function politicaCsp(nonce: string, o: { supabaseUrl?: string; dev?: boolean } = {}): string {
  const connect = ["'self'"];
  if (o.supabaseUrl) {
    try {
      const u = new URL(o.supabaseUrl);
      connect.push(`https://${u.host}`, `wss://${u.host}`);
    } catch {
      // URL inválida: sin tiempo real, el mapa usa el refresco periódico
    }
  }
  const directivas: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(o.dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': o.dev ? [...connect, 'ws:'] : connect,
    'frame-src': ["'self'"],
    'frame-ancestors': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    ...(o.dev ? {} : { 'upgrade-insecure-requests': [] }),
  };
  return Object.entries(directivas)
    .map(([k, v]) => (v.length ? `${k} ${v.join(' ')}` : k))
    .join('; ');
}

export function nuevoNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}
