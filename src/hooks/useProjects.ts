'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Proyecto, TerrenoEstado } from '@/types';
import { MOCK_PROYECTOS } from '@/lib/mockData';
import { fetchKmlAsProyecto } from '@/lib/kmlParser';
import { loadEstados, saveEstados, estadoKey, loadVisitas, saveVisitas } from '@/lib/estadosStore';

const VISITA_TIMEOUT_MS =
  Math.max(0, Number(process.env.NEXT_PUBLIC_VISITA_TIMEOUT_MIN ?? 30)) * 60_000;

async function fetchServerEstados(): Promise<Record<string, TerrenoEstado>> {
  try {
    const res = await fetch('/api/terrenos');
    if (!res.ok) return {};
    const proyectos: Proyecto[] = await res.json();
    const map: Record<string, TerrenoEstado> = {};
    for (const p of proyectos) {
      for (const t of p.terrenos) {
        map[estadoKey(p.id, t.id_terreno)] = t.estado;
      }
    }
    return map;
  } catch {
    return {};
  }
}

async function patchEstado(id_terreno: string, proyecto_id: string, estado: TerrenoEstado) {
  try {
    await fetch('/api/terrenos', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_terreno, proyecto_id, estado }),
    });
  } catch {
    // El caché local mantiene la UI consistente aunque el servidor no responda.
  }
}

export function useProjects() {
  const [projects, setProjects] = useState<Proyecto[]>(() =>
    [...MOCK_PROYECTOS].sort((a, b) => a.nombre.localeCompare(b.nombre))
  );
  const [kmlProject, setKmlProject] = useState<Proyecto | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    MOCK_PROYECTOS[0]?.id ?? ''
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

  useEffect(() => {
    let cancelled = false;
    const local = loadEstados();
    void fetchServerEstados().then((serverEstados) => {
      if (cancelled) return;
      const merged = { ...local, ...serverEstados };
      saveEstados(merged);
      if (Object.keys(merged).length === 0) return;
      setProjects((prev) =>
        prev.map((p) => ({
          ...p,
          terrenos: p.terrenos.map((t) => {
            const estado = merged[estadoKey(p.id, t.id_terreno)];
            return estado ? { ...t, estado } : t;
          }),
        }))
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const p = MOCK_PROYECTOS.find((pr) => pr.id === selectedProjectId);
    if (!p) return;
    fetchKmlAsProyecto(p.archivo_kmz_url, p.id).then((result) => {
      if (cancelled || !result) return;
      const cached = loadEstados();
      result.terrenos = result.terrenos.map((t) => {
        const estado = cached[estadoKey(p.id, t.id_terreno)];
        return estado ? { ...t, estado } : t;
      });
      setKmlProject(result);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedProjectId]);

  // Timers y cuentas regresivas se indexan por proyecto:terreno; las claves de
  // terreno (p. ej. "L-01") pueden repetirse entre fraccionamientos.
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
  }, []);

  const applyLocalEstado = useCallback(
    (proyectoId: string, id_terreno: string, estado: TerrenoEstado) => {
    setKmlProject((prev) =>
      prev && prev.id === proyectoId
        ? {
            ...prev,
            terrenos: prev.terrenos.map((t) =>
              t.id_terreno === id_terreno ? { ...t, estado } : t
            ),
          }
        : prev
    );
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

  const releaseVisita = useCallback(
    (proyectoId: string, id_terreno: string) => {
      clearVisitaTimer(proyectoId, id_terreno);

      const key = estadoKey(proyectoId, id_terreno);
      const estados = loadEstados();
      estados[key] = 'libre';
      saveEstados(estados);
      patchEstado(id_terreno, proyectoId, 'libre');
      applyLocalEstado(proyectoId, id_terreno, 'libre');

      const visitas = loadVisitas();
      delete visitas[key];
      saveVisitas(visitas);
    },
    [clearVisitaTimer, applyLocalEstado]
  );

  const updateTerrenoEstado = useCallback(
    (id_terreno: string, estado: TerrenoEstado) => {
      const p = MOCK_PROYECTOS.find((pr) => pr.id === selectedProjectId);
      if (!p) return;

      clearVisitaTimer(p.id, id_terreno);

      const key = estadoKey(p.id, id_terreno);
      const visitas = loadVisitas();
      delete visitas[key];
      saveVisitas(visitas);

      const map = loadEstados();
      map[key] = estado;
      saveEstados(map);
      patchEstado(id_terreno, p.id, estado);

      applyLocalEstado(p.id, id_terreno, estado);

      if (estado === 'en_visita' && VISITA_TIMEOUT_MS > 0) {
        const endAt = Date.now() + VISITA_TIMEOUT_MS;
        visitas[key] = endAt;
        saveVisitas(visitas);
        setVisitaEndTimes((prev) => ({ ...prev, [key]: endAt }));
        const timer = setTimeout(
          () => releaseVisita(p.id, id_terreno),
          VISITA_TIMEOUT_MS
        );
        timersRef.current.set(key, timer);
      }
    },
    [selectedProjectId, clearVisitaTimer, applyLocalEstado, releaseVisita]
  );

  useEffect(() => {
    const nowTs = Date.now();
    const visitas = loadVisitas();
    const pending: { proyectoId: string; idTerreno: string; endAt: number }[] = [];
    for (const [key, endAt] of Object.entries(visitas)) {
      const [proyectoId, idTerreno] = key.split(':');
      if (!proyectoId || !idTerreno) continue;
      pending.push({ proyectoId, idTerreno, endAt });
    }
    if (pending.length === 0) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    const bootstrap = setTimeout(() => {
      setNow(nowTs);
      for (const v of pending) {
        if (v.endAt <= nowTs) {
          releaseVisita(v.proyectoId, v.idTerreno);
        } else {
          const key = estadoKey(v.proyectoId, v.idTerreno);
          setVisitaEndTimes((prev) => ({ ...prev, [key]: v.endAt }));
          const t = setTimeout(() => releaseVisita(v.proyectoId, v.idTerreno), v.endAt - nowTs);
          timers.push(t);
          timersRef.current.set(key, t);
        }
      }
    }, 0);

    return () => {
      clearTimeout(bootstrap);
      timers.forEach((t) => clearTimeout(t));
    };
  }, [releaseVisita]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const kmlForSelection = useMemo(
    () => (kmlProject && kmlProject.id === selectedProjectId ? kmlProject : null),
    [kmlProject, selectedProjectId]
  );

  const currentProject = useMemo(
    () => kmlForSelection ?? projects.find((p) => p.id === selectedProjectId) ?? null,
    [kmlForSelection, projects, selectedProjectId]
  );

  const selectedTerreno = useMemo(
    () =>
      currentProject?.terrenos.find((t) => t.id_terreno === selectedTerrenoId) ?? null,
    [currentProject, selectedTerrenoId]
  );

  return {
    projects,
    currentProject,
    selectedProjectId,
    selectedTerreno,
    selectedTerrenoId,
    now,
    setSelectedProjectId,
    setSelectedTerrenoId,
    updateTerrenoEstado,
    visitaEndTimes,
  };
}