/** fetch con JSON y errores legibles para los componentes del navegador. */
export type Respuesta<T> = { ok: true; data: T } | { ok: false; error: string; status: number };

export async function pedir<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<Respuesta<T>> {
  try {
    const { json, ...rest } = init ?? {};
    const res = await fetch(url, {
      ...rest,
      ...(json !== undefined
        ? { body: JSON.stringify(json), headers: { 'Content-Type': 'application/json', ...(rest.headers ?? {}) } }
        : {}),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.error ?? `Error ${res.status}`, status: res.status };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: 'Sin conexión con el servidor.', status: 0 };
  }
}
