'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Proyecto, TerrenoEstado } from '@/types';
import { estadoKey, loadVisitas, saveVisitas } from '@/lib/estadosStore';

async function fetchProyectos(): Promise<Proyecto[] | null> {
  try {
    const res = await fetch('/api/terrenos', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as Proyecto[];
  } catch {
    return null;
  }
}

async function patchEstado(proyecto_id: string, id_terreno: string, estado: TerrenoEstado) {
  try {
    const res = await fetch('/api/terrenos', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyecto_id, id_terreno, estado }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Inventario del tenant. La base de datos es la fuente de verdad: el servidor
 * manda los proyectos iniciales y cada cambio se confirma con PATCH. Si el
 * servidor rechaza un cambio, se vuelve a leer el inventario.
 * Las cuentas regresivas de visita siguen en el navegador hasta el Sprint 2.
 */
export function useProjects(initialProjects: Proyecto[], visitaTimeoutMin: number) {
  const visitaTimeoutMs = Math.max(0, visitaTimeoutMin) * 60_000;
  const [projects, setProjects] = useState<Proyecto[]>(initialProjects);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjects[0]?.id ?? ''
  );
  const [selectedTerrenoId, setSelectedTerrenoId] = useState<string | null>(null);

  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const [visitaEndTimes, setVisitaEndTimes] = useState<Record<string, number>>({});
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (Object.keys(visitaEndTimes).length === 0) return;
    const iv = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(iv);
  }, [visitaEndTimes]);

  const refresh = useCallback(async () => {
    const fresh = await fetchProyectos();
    if (fresh) setProjects(fresh);
  }, []);

  const applyLocalEstado = useCallback(
    (proyectoId: string, id_terreno: string, estado: TerrenoEstado) => {
      setProjects((prev) =>
        prev.map((pr) =>
          pr.id === proyectoId
            ? {
                ...pr,
                terrenos: pr.terrenos.map((t) =>
                  t.id_terreno === id_terreno ? { ...t, estado } : t
                ),
              }
            : pr
        )
      );
    },
    []
  );

  // Timers y cuentas regresivas se indexan por proyecto:terreno.
  const clearVisitaTimer = useCallback((proyectoId: string, id_terreno: string) => {
    const key = estadoKey(proyectoId, id_terreno);
    const existing = timersRef.current.get(key);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(key);
    }
    setVisitaEndTimes((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    const visitas = loadVisitas();
    if (key in visitas) {
      delete visitas[key];
      saveVisitas(visitas);
    }
  }, []);

  const setEstado = useCallback(
    async (proyectoId: string, id_terreno: string, estado: TerrenoEstado) => {
      applyLocalEstado(proyectoId, id_terreno, estado);
      const ok = await patchEstado(proyectoId, id_terreno, estado);
      if (!ok) await refresh();
      return ok;
    },
    [applyLocalEstado, refresh]
  );

  const releaseVisita = useCallback(
    (proyectoId: string, id_terreno: string) => {
      clearVisitaTimer(proyectoId, id_terreno);
      void setEstado(proyectoId, id_terreno, 'libre');
    },
    [clearVisitaTimer, setEstado]
  );

  const scheduleVisita = useCallback(
    (proyectoId: string, id_terreno: string, endAt: number) => {
      const key = estadoKey(proyectoId, id_terreno);
      setVisitaEndTimes((prev) => ({ ...prev, [key]: endAt }));
      const timer = setTimeout(
        () => releaseVisita(proyectoId, id_terreno),
        Math.max(0, endAt - Date.now())
      );
      timersRef.current.set(key, timer);
    },
    [releaseVisita]
  );

  const updateTerrenoEstado = useCallback(
    (id_terreno: string, estado: TerrenoEstado) => {
      const proyectoId = selectedProjectId;
      if (!proyectoId) return;
      clearVisitaTimer(proyectoId, id_terreno);
      void setEstado(proyectoId, id_terreno, estado);

      if (estado === 'en_visita' && visitaTimeoutMs > 0) {
        const endAt = Date.now() + visitaTimeoutMs;
        const visitas = loadVisitas();
        visitas[estadoKey(proyectoId, id_terreno)] = endAt;
        saveVisitas(visitas);
        scheduleVisita(proyectoId, id_terreno, endAt);
      }
    },
    [selectedProjectId, clearVisitaTimer, setEstado, visitaTimeoutMs, scheduleVisita]
  );

  // Retoma las visitas que este navegador dejó corriendo.
  useEffect(() => {
    const nowTs = Date.now();
    const pending = Object.entries(loadVisitas()).flatMap(([key, endAt]) => {
      const sep = key.indexOf(':');
      if (sep <= 0) return [];
      return [{ proyectoId: key.slice(0, sep), idTerreno: key.slice(sep + 1), endAt }];
    });
    if (pending.length === 0) return;

    const bootstrap = setTimeout(() => {
      setNow(nowTs);
      for (const v of pending) {
        if (v.endAt <= nowTs) releaseVisita(v.proyectoId, v.idTerreno);
        else scheduleVisita(v.proyectoId, v.idTerreno, v.endAt);
      }
    }, 0);
    return () => clearTimeout(bootstrap);
  }, [releaseVisita, scheduleVisita]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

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
  }, []);

  return {
    projects,
    currentProject,
    selectedProjectId,
    selectedTerreno,
    selectedTerrenoId,
    now,
    setSelectedProjectId: selectProject,
    setSelectedTerrenoId,
    updateTerrenoEstado,
    visitaEndTimes,
  };
}
