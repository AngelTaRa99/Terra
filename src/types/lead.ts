/** Prospectos (leads) del formulario público. Tipos compartidos con el navegador. */

export type LeadEstado = 'nuevo' | 'contactado' | 'descartado' | 'convertido';

export const LEAD_ESTADOS: readonly LeadEstado[] = ['nuevo', 'contactado', 'descartado', 'convertido'];

export const LEAD_ESTADO_LABEL: Record<LeadEstado, string> = {
  nuevo: 'Nuevo',
  contactado: 'Contactado',
  descartado: 'Descartado',
  convertido: 'Convertido',
};

/**
 * Cómo llegan los prospectos a los vendedores de una marca:
 * - automatico: por turnos al vendedor que lleva más tiempo sin recibir uno.
 * - manual: bolsa que solo ve el admin; él los asigna.
 * - bolsa: bolsa abierta; cualquier vendedor puede tomarlos.
 */
export type LeadsReparto = 'automatico' | 'manual' | 'bolsa';

export const LEADS_REPARTOS: readonly LeadsReparto[] = ['automatico', 'manual', 'bolsa'];

export const LEADS_REPARTO_LABEL: Record<LeadsReparto, { titulo: string; detalle: string }> = {
  automatico: {
    titulo: 'Reparto automático',
    detalle: 'Cada prospecto nuevo va por turnos al vendedor que lleva más tiempo sin recibir uno.',
  },
  manual: {
    titulo: 'Bolsa privada del admin',
    detalle: 'Los prospectos nuevos solo los ves tú y tú decides a qué vendedor asignarlos.',
  },
  bolsa: {
    titulo: 'Bolsa abierta a vendedores',
    detalle: 'Todos los vendedores ven los prospectos sin asignar y el primero que lo toma se lo queda.',
  },
};

export interface Lead {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  mensaje: string | null;
  estado: LeadEstado;
  proyectoId: string | null;
  proyectoNombre: string | null;
  claveTerreno: string | null;
  asignadoA: string | null;
  asignadoNombre: string | null;
  asignadoAt: string | null;
  createdAt: string;
}

export interface VendedorOpcion {
  id: string;
  nombre: string;
  rol: 'admin' | 'vendedor';
}

/** Respuesta de GET /api/leads. */
export interface BandejaLeads {
  reparto: LeadsReparto;
  leads: Lead[];
  /** Solo para el admin: a quién puede asignar. */
  vendedores?: VendedorOpcion[];
}
