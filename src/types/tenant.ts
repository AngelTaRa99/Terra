/** Datos públicos de un tenant (seguros para mandar al navegador). */
export interface TenantTheme {
  primary: string;
  secondary: string;
  accent: string;
  mapBackground: string;
}

export interface Tenant {
  id: string;
  nombre: string;
  dominio: string | null;
  tema: TenantTheme;
  logoUrl: string | null;
  emailContacto: string;
  whatsapp: string | null;
  visitaTimeoutMin: number;
}

/** Entrada mínima para el selector de marca del modo demo. */
export interface TenantOption {
  id: string;
  nombre: string;
}
