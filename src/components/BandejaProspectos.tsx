'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BandejaLeads,
  Lead,
  LEAD_ESTADO_LABEL,
  LEAD_ESTADOS,
  LeadEstado,
  LEADS_REPARTO_LABEL,
  LEADS_REPARTOS,
  LeadsReparto,
} from '@/types/lead';

interface Props {
  inicial: BandejaLeads;
  usuario: { id: string; nombre: string; rol: 'admin' | 'vendedor' };
}

type Filtro = 'mios' | 'bolsa' | 'sin_asignar' | 'todos';

const ESTADO_BADGE: Record<LeadEstado, string> = {
  nuevo: 'bg-sky-100 text-sky-800',
  contactado: 'bg-amber-100 text-amber-800',
  descartado: 'bg-gray-200 text-gray-700',
  convertido: 'bg-emerald-100 text-emerald-800',
};

const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

async function pedir<T>(url: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: data?.error ?? `Error ${res.status}` };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: 'Sin conexión con el servidor.' };
  }
}

/** Bandeja de prospectos: el admin elige el modo de reparto y asigna; el vendedor atiende los suyos. */
export function BandejaProspectos({ inicial, usuario }: Props) {
  const esAdmin = usuario.rol === 'admin';
  const [bandeja, setBandeja] = useState<BandejaLeads>(inicial);
  const [filtro, setFiltro] = useState<Filtro>(esAdmin ? 'sin_asignar' : 'mios');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    const r = await pedir<BandejaLeads>('/api/leads', { cache: 'no-store' });
    if (r.ok) setBandeja(r.data);
    else if (r.error.includes('sesión')) setAviso(r.error);
  }, []);

  useEffect(() => {
    const id = setInterval(() => void recargar(), 30_000);
    const alVolver = () => document.visibilityState === 'visible' && void recargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [recargar]);

  const reemplazar = (lead: Lead) =>
    setBandeja((b) => ({ ...b, leads: b.leads.map((l) => (l.id === lead.id ? lead : l)) }));

  const conError = (id: string, error: string | null) =>
    setErrores((e) => {
      const n = { ...e };
      if (error) n[id] = error;
      else delete n[id];
      return n;
    });

  const cambiarReparto = async (modo: LeadsReparto) => {
    if (modo === bandeja.reparto) return;
    setOcupado('reparto');
    const r = await pedir<{ reparto: LeadsReparto }>('/api/leads/reparto', {
      method: 'PUT',
      body: JSON.stringify({ modo }),
    });
    setOcupado(null);
    if (r.ok) {
      setBandeja((b) => ({ ...b, reparto: r.data.reparto }));
      setAviso(`Listo: ${LEADS_REPARTO_LABEL[r.data.reparto].titulo.toLowerCase()}. Aplica a los prospectos nuevos.`);
    } else setAviso(r.error);
  };

  const actualizar = async (lead: Lead, cambio: { estado?: LeadEstado; asignado_a?: string | null }) => {
    setOcupado(lead.id);
    const r = await pedir<Lead>(`/api/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify(cambio) });
    setOcupado(null);
    if (r.ok) {
      reemplazar(r.data);
      conError(lead.id, null);
    } else conError(lead.id, r.error);
  };

  const tomar = async (lead: Lead) => {
    setOcupado(lead.id);
    const r = await pedir<Lead>(`/api/leads/${lead.id}/tomar`, { method: 'POST' });
    setOcupado(null);
    if (r.ok) {
      reemplazar(r.data);
      conError(lead.id, null);
    } else {
      conError(lead.id, r.error);
      void recargar();
    }
  };

  const conteo = useMemo(() => {
    const sinAsignar = bandeja.leads.filter((l) => !l.asignadoA).length;
    const mios = bandeja.leads.filter((l) => l.asignadoA === usuario.id).length;
    return { sinAsignar, mios, todos: bandeja.leads.length };
  }, [bandeja.leads, usuario.id]);

  const visibles = bandeja.leads.filter((l) => {
    if (filtro === 'mios') return l.asignadoA === usuario.id;
    if (filtro === 'bolsa' || filtro === 'sin_asignar') return !l.asignadoA;
    return true;
  });

  const filtros: { id: Filtro; label: string; n: number }[] = esAdmin
    ? [
        { id: 'sin_asignar', label: 'Sin asignar', n: conteo.sinAsignar },
        { id: 'todos', label: 'Todos', n: conteo.todos },
        { id: 'mios', label: 'Míos', n: conteo.mios },
      ]
    : [
        { id: 'mios', label: 'Mis prospectos', n: conteo.mios },
        ...(bandeja.reparto === 'bolsa'
          ? [{ id: 'bolsa' as const, label: 'Bolsa abierta', n: conteo.sinAsignar }]
          : []),
      ];

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-xs font-medium text-gray-500 hover:text-gray-700">
            ← Volver al mapa
          </Link>
          <h1 className="mt-1 text-xl font-bold text-gray-800">Prospectos</h1>
          <p className="text-xs text-gray-500">
            {usuario.nombre} · {esAdmin ? 'Administrador' : 'Vendedor'}
          </p>
        </div>
        <button
          onClick={() => void recargar()}
          className="rounded-full border border-gray-300 bg-white px-4 py-2 text-xs font-medium text-gray-600 shadow-sm hover:border-gray-400"
        >
          Actualizar
        </button>
      </div>

      {esAdmin && (
        <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-semibold text-gray-800">¿Cómo llegan los prospectos nuevos?</h2>
          <p className="mt-1 text-xs text-gray-500">
            En cualquier modo, si alguien pregunta por un terreno que un vendedor tiene en visita o
            apartado, el prospecto va directo a ese vendedor.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Modo de reparto">
            {LEADS_REPARTOS.map((modo) => {
              const activo = bandeja.reparto === modo;
              return (
                <button
                  key={modo}
                  role="radio"
                  aria-checked={activo}
                  disabled={ocupado === 'reparto'}
                  onClick={() => void cambiarReparto(modo)}
                  className={`rounded-xl border p-3 text-left transition-all disabled:opacity-60 ${
                    activo ? 'border-transparent ring-2' : 'border-gray-200 hover:border-gray-300'
                  }`}
                  style={activo ? { boxShadow: '0 0 0 2px var(--color-primary)' } : undefined}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                    <span
                      className="inline-block h-3 w-3 rounded-full border-2"
                      style={{
                        borderColor: 'var(--color-primary)',
                        backgroundColor: activo ? 'var(--color-primary)' : 'transparent',
                      }}
                    />
                    {LEADS_REPARTO_LABEL[modo].titulo}
                  </span>
                  <span className="mt-1 block text-xs text-gray-500">{LEADS_REPARTO_LABEL[modo].detalle}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!esAdmin && (
        <p className="mt-4 rounded-lg bg-white px-4 py-3 text-xs text-gray-600 shadow-sm">
          {bandeja.reparto === 'bolsa'
            ? 'La bolsa está abierta: el primero que toma un prospecto se lo queda.'
            : bandeja.reparto === 'automatico'
              ? 'Los prospectos se reparten por turnos entre los vendedores.'
              : 'El administrador asigna los prospectos.'}
        </p>
      )}

      {aviso && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-900">
          {aviso}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {filtros.map((f) => (
          <button
            key={f.id}
            onClick={() => setFiltro(f.id)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium ${
              filtro === f.id ? 'text-white' : 'border border-gray-300 bg-white text-gray-600'
            }`}
            style={filtro === f.id ? { backgroundColor: 'var(--color-primary)' } : undefined}
          >
            {f.label} ({f.n})
          </button>
        ))}
      </div>

      <ul className="mt-4 space-y-3">
        {visibles.length === 0 && (
          <li className="rounded-2xl border border-dashed border-gray-300 bg-white/60 px-4 py-10 text-center text-sm text-gray-500">
            {filtro === 'mios' ? 'Aún no tienes prospectos asignados.' : 'No hay prospectos aquí.'}
          </li>
        )}
        {visibles.map((lead) => {
          const mio = lead.asignadoA === usuario.id;
          const puedeEstado = esAdmin || mio;
          const busy = ocupado === lead.id;
          const tel = lead.telefono?.replace(/[^\d+]/g, '');
          return (
            <li key={lead.id} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-800">{lead.nombre}</p>
                  <p className="text-xs text-gray-500">
                    {/* La hora del servidor (UTC) y la del navegador difieren: se toma la del navegador. */}
                    <span suppressHydrationWarning>{fecha.format(new Date(lead.createdAt))}</span>
                    {lead.claveTerreno && (
                      <>
                        {' · '}Terreno <span className="font-medium text-gray-700">{lead.claveTerreno}</span>
                        {lead.proyectoNombre && ` (${lead.proyectoNombre})`}
                      </>
                    )}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ESTADO_BADGE[lead.estado]}`}>
                  {LEAD_ESTADO_LABEL[lead.estado]}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {lead.email && (
                  <a href={`mailto:${lead.email}`} className="text-sky-700 hover:underline">
                    {lead.email}
                  </a>
                )}
                {lead.telefono && (
                  <>
                    <a href={`tel:${tel}`} className="text-sky-700 hover:underline">
                      {lead.telefono}
                    </a>
                    <a
                      href={`https://wa.me/${tel?.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 hover:underline"
                    >
                      WhatsApp
                    </a>
                  </>
                )}
              </div>
              {lead.mensaje && (
                <p className="mt-2 whitespace-pre-line rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
                  {lead.mensaje}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                {esAdmin ? (
                  <label className="flex items-center gap-2 text-gray-500">
                    Asignado a
                    <select
                      value={lead.asignadoA ?? ''}
                      disabled={busy}
                      onChange={(e) => void actualizar(lead, { asignado_a: e.target.value || null })}
                      className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-700"
                    >
                      <option value="">Sin asignar</option>
                      {bandeja.vendedores?.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.nombre}
                          {v.rol === 'admin' ? ' (admin)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  !lead.asignadoA && (
                    <button
                      onClick={() => void tomar(lead)}
                      disabled={busy}
                      className="rounded-full px-4 py-1.5 font-medium text-white hover:opacity-90 disabled:opacity-60"
                      style={{ backgroundColor: 'var(--color-primary)' }}
                    >
                      {busy ? 'Tomando…' : 'Tomar'}
                    </button>
                  )
                )}
                {puedeEstado && (
                  <label className="flex items-center gap-2 text-gray-500">
                    Estado
                    <select
                      value={lead.estado}
                      disabled={busy}
                      onChange={(e) => void actualizar(lead, { estado: e.target.value as LeadEstado })}
                      className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-700"
                    >
                      {LEAD_ESTADOS.map((s) => (
                        <option key={s} value={s}>
                          {LEAD_ESTADO_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!esAdmin && mio && <span className="text-gray-400">Asignado a ti</span>}
              </div>
              {errores[lead.id] && (
                <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  {errores[lead.id]}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
