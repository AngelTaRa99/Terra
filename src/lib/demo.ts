/**
 * Modo demo: habilita el botón "Modo demo" y siembra vendedores de prueba.
 * Solo se activa con NEXT_PUBLIC_DEMO=true; en producción real debe quedar apagado.
 */
export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO === 'true';
}

/** Vendedor demo de cada tenant. */
export const DEMO_USERS: Record<string, { id: string; nombre: string; email: string }> = {
  'inmobiliaria-alpha': { id: 'u-alpha', nombre: 'Vendedor Alpha', email: 'vendedor@alpha.com' },
  'beta-bienes-raices': { id: 'u-beta', nombre: 'Vendedor Beta', email: 'vendedor@beta.com' },
};
