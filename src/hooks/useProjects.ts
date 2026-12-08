'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Inventario, Proyecto, TerrenoEstado } from '@/types';
import { ESTADO_LABEL } from '@/lib/estadoStyles';
import { terrenoKey } from '@/lib/terrenoKey';
import { useInventarioEnVivo } from '@/hooks/useInventarioEnVivo';

/** Sin tiempo real: refresco cada 15 s. Con tiempo real conectado solo es un respaldo. */
const REFRESH_MS = 15_000;
const REFRESH_EN_VIVO_MS = 60_000;

export interface AvisoTerreno {
  key: string;
  mensaje: string;
}

async function fetchInventario(): Promise<Inventario | null> {
  try {
    const res = await fetch('/api/terrenos', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as Inventario;
  } catch {
    return null;
  }
}

/**
 * Inventario del tenant. El servidor es la única fuente de verdad: decide la
 * caducidad de las visitas y rechaza (409) un cambio si otro vendedor se
 * adelantó. Con Supabase Realtime el mapa se actualiza al instante; el refresco
 * periódico (15 s, o 60 s con tiempo real activo) queda como respaldo.
 */
export function useProjects(
  initial: Inventario,
  tenantId: string,
  onSessionExpired: () => void
) {
  const [projects, setProjects] = useState<Proyecto[]>(initial.proyectos);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initial.proyectos[0]?.id ?? ''
  );
  const [selectedTerrenoId, setSelectedTerrenoId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoTerreno | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  // Diferencia entre el reloj del servidor y el del navegador.
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(0);
  const refreshing = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    const inv = await fetchInventario();
    refreshing.current = false;
    if (!inv) return;
    setProjects(inv.proyectos);
    setClockOffset(Date.parse(inv.serverNow) - Date.now());
  }, []);

  // Ajusta el reloj con el valor inicial del servidor.
  useEffect(() => {
    const t = setTimeout(() => setClockOffset(Date.parse(initial.serverNow) - Date.now()), 0);
    return () => clearTimeout(t);
  }, [initial.serverNow]);

  const [diagEnVivo, setDiagEnVivo] = useState('');
  const enVivo = useInventarioEnVivo(tenantId, refresh, setDiagEnVivo);
  const intervalo = enVivo ? REFRESH_EN_VIVO_MS : REFRESH_MS;

  // Refresco periódico solo con la pestaña visible, y uno inmediato al volver.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer === null) timer = setInterval(() => void refresh(), intervalo);
    };
    const stop = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
        start();
      } else {
        stop();
      }
    };
    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh, intervalo]);

  /** Fin de cada visita activa, en hora del navegador. */
  const visitaEndTimes = useMemo(() => {
    const out: Record<string, number> = {};
    for (const p of projects) {
      for (const t of p.terrenos) {
        if (t.estado === 'en_visita' && t.visita_expira_at) {
          out[terrenoKey(p.id, t.id_terreno)] = Date.parse(t.visita_expira_at) - clockOffset;
        }
      }
    }
    return out;
  }, [projects, clockOffset]);

  // Reloj de las cuentas regresivas; al vencer una visita se pide el inventario
  // y el servidor la libera.
  useEffect(() => {
    const ends = Object.values(visitaEndTimes);
    if (ends.length === 0) return;
    const iv = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (ends.some((end) => end <= t)) void refresh();
    }, 1_000);
    return () => clearInterval(iv);
  }, [visitaEndTimes, refresh]);

  const applyTerreno = useCallback(
    (
      proyectoId: string,
      id_terreno: string,
      patch: { estado: TerrenoEstado; visita_expira_at: string | null }
    ) => {
      setProjects((prev) =>
        prev.map((pr) =>
          pr.id === proyectoId
            ? {
                ...pr,
                terrenos: pr.terrenos.map((t) =>
                  t.id_terreno === id_terreno ? { ...t, ...patch } : t
                ),
              }
            : pr
        )
      );
    },
    []
  );

  const updateTerrenoEstado = useCallback(
    async (id_terreno: string, estado: TerrenoEstado) => {
      const proyectoId = selectedProjectId;
      const terreno = projects
        .find((p) => p.id === proyectoId)
        ?.terrenos.find((t) => t.id_terreno === id_terreno);
      if (!terreno || terreno.estado === estado) return;

      const key = terrenoKey(proyectoId, id_terreno);
      setAviso(null);
      setGuardando(key);
      try {
        const res = await fetch('/api/terrenos', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            proyecto_id: proyectoId,
            id_terreno,
            esperado: terreno.estado,
            estado,
          }),
        });
        const data = await res.json().catch(() => null);

        if (res.ok) {
          applyTerreno(proyectoId, id_terreno, data);
        } else if (res.status === 409 && data?.estado) {
          applyTerreno(proyectoId, id_terreno, data);
          setAviso({
            key,
            mensaje:
              data.motivo === 'bloqueado' || data.motivo === 'con_venta'
                ? data.error
                : `Otro vendedor se adelantó: ahora está "${ESTADO_LABEL[data.estado as TerrenoEstado]}".`,
          });
        } else if (res.status === 401) {
          setAviso({ key, mensaje: 'Tu sesión expiró. Vuelve a entrar.' });
          onSessionExpired();
        } else {
          setAviso({ key, mensaje: data?.error ?? 'No se pudo guardar el cambio.' });
          void refresh();
        }
      } catch {
        setAviso({ key, mensaje: 'Sin conexión: el cambio no se guardó.' });
      } finally {
        setGuardando(null);
      }
    },
    [selectedProjectId, projects, applyTerreno, onSessionExpired, refresh]
  );

  const currentProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const selectedTerreno = useMemo(
    () => currentProject?.terrenos.find((t) => t.id_terreno === selectedTerrenoId) ?? null,
    [currentProject, selectedTerrenoId]
  );

  const selectProject = useCallback((id: string) => {
    setSelectedProjectId(id);
    setSelectedTerrenoId(null);
    setAviso(null);
  }, []);

  const selectTerreno = useCallback((id: string | null) => {
    setSelectedTerrenoId(id);
    setAviso(null);
  }, []);

  return {
    projects,
    currentProject,
    selectedProjectId,
    selectedTerreno,
    selectedTerrenoId,
    now,
    aviso,
    guardando,
    enVivo,
    diagEnVivo,
    setSelectedProjectId: selectProject,
    setSelectedTerrenoId: selectTerreno,
    updateTerrenoEstado,
    applyTerreno,
    visitaEndTimes,
  };
}
