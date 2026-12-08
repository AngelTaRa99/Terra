/**
 * Aviso de errores del servidor sin servicios extra: cada error queda en los
 * logs de Vercel como una línea JSON y, si hay ALERTAS_EMAIL y Resend
 * configurado, se manda un correo. El mismo error en la misma ruta se avisa a
 * lo más una vez cada 30 minutos por instancia para no inundar el buzón.
 * Nunca incluye cookies ni cabeceras de la petición.
 */

const VENTANA_MS = 30 * 60 * 1000;
const avisados = new Map<string, number>();

export interface ErrorServidor {
  mensaje: string;
  pila: string | null;
  digest: string | null;
  metodo: string;
  ruta: string;
  rutaApp: string | null;
}

export function describirError(err: unknown, req: { method?: string; path?: string }, ctx: { routePath?: string } = {}): ErrorServidor {
  const e = err instanceof Error ? err : new Error(String(err));
  return {
    mensaje: e.message.slice(0, 500),
    pila: e.stack ? e.stack.split('\n').slice(0, 8).join('\n') : null,
    digest: (e as Error & { digest?: string }).digest ?? null,
    metodo: req.method ?? '?',
    // Sin query string: puede traer datos.
    ruta: (req.path ?? '?').split('?')[0],
    rutaApp: ctx.routePath ?? null,
  };
}

/** true la primera vez que se ve este error en esta ruta dentro de la ventana. */
export function tocaAvisar(e: ErrorServidor, ahora = Date.now()): boolean {
  const clave = `${e.rutaApp ?? e.ruta}|${e.mensaje}`;
  const antes = avisados.get(clave);
  if (antes !== undefined && ahora - antes < VENTANA_MS) return false;
  avisados.set(clave, ahora);
  if (avisados.size > 500) avisados.clear();
  return true;
}

export function textoAlerta(e: ErrorServidor): { subject: string; text: string } {
  return {
    subject: `[Terra] Error en ${e.metodo} ${e.rutaApp ?? e.ruta}`,
    text: [
      `Ruta: ${e.metodo} ${e.ruta}`,
      e.rutaApp ? `Ruta de la app: ${e.rutaApp}` : null,
      e.digest ? `Digest (búscalo en los logs de Vercel): ${e.digest}` : null,
      `Hora: ${new Date().toISOString()}`,
      '',
      e.mensaje,
      '',
      e.pila ?? '',
    ]
      .filter((l) => l !== null)
      .join('\n'),
  };
}
