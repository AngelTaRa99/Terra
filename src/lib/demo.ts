/**
 * Modo demo: habilita el botón "Modo demo", el selector de marca y la siembra de
 * vendedores de prueba. Solo se activa con NEXT_PUBLIC_DEMO=true.
 */
export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO === 'true';
}

/** Vendedor demo de cada tenant de ejemplo (lo crea `npm run db:seed`). */
export const DEMO_USERS: Record<string, { nombre: string; email: string }> = {
  'inmobiliaria-alpha': { nombre: 'Vendedor Alpha', email: 'vendedor@alpha.com' },
  'beta-bienes-raices': { nombre: 'Vendedor Beta', email: 'vendedor@beta.com' },
};
