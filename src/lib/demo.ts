/**
 * Modo demo: habilita el botón "Modo demo", el selector de marca y la siembra de
 * vendedores de prueba. Solo se activa con NEXT_PUBLIC_DEMO=true.
 */
export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO === 'true';
}

/**
 * Dos vendedores demo por tenant, para probar qué pasa cuando dos personas
 * tocan el mismo terreno. Los crea `npm run db:seed` o el propio botón demo.
 */
export const DEMO_USERS: Record<string, { nombre: string; email: string }[]> = {
  'inmobiliaria-alpha': [
    { nombre: 'Vendedor Alpha', email: 'vendedor@alpha.com' },
    { nombre: 'Vendedora Alpha 2', email: 'vendedor2@alpha.com' },
  ],
  'beta-bienes-raices': [
    { nombre: 'Vendedor Beta', email: 'vendedor@beta.com' },
    { nombre: 'Vendedora Beta 2', email: 'vendedor2@beta.com' },
  ],
};

/** Un admin demo por tenant, para probar la bandeja y el modo de reparto. */
export const DEMO_ADMINS: Record<string, { nombre: string; email: string }> = {
  'inmobiliaria-alpha': { nombre: 'Admin Alpha', email: 'admin.demo@alpha.com' },
  'beta-bienes-raices': { nombre: 'Admin Beta', email: 'admin.demo@beta.com' },
};

/** Perfil del botón demo: vendedor 1, vendedor 2 o admin. */
export type DemoPerfil = 0 | 1 | 'admin';
