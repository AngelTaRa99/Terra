'use client';

import { useEffect, useState } from 'react';
import { Header } from '@/components/Header';
import { MapContainer } from '@/components/MapContainer';
import { TerrainSidebar } from '@/components/TerrainSidebar';
import { useProjects } from '@/hooks/useProjects';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/lib/TenantProvider';
import { Inventario, TERRENO_ESTADOS } from '@/types';
import { terrenoKey } from '@/lib/terrenoKey';
import { ESTADO_LABEL, ESTADO_LEGEND } from '@/lib/estadoStyles';

interface MapAppProps {
  initialInventario: Inventario;
}

export function MapApp({ initialInventario }: MapAppProps) {
  const { user, login, loginDemo, logout, clearUser } = useAuth();
  const { tenant } = useTenant();
  const {
    projects,
    currentProject,
    selectedProjectId,
    selectedTerreno,
    selectedTerrenoId,
    now,
    setSelectedProjectId,
    setSelectedTerrenoId,
    updateTerrenoEstado,
    applyTerreno,
    visitaEndTimes,
    aviso,
    guardando,
    enVivo,
    diagEnVivo,
  } = useProjects(initialInventario, tenant.id, clearUser);
  // ?diag=1 en la URL muestra el estado de la conexión en tiempo real (útil en el celular).
  const [diagActivo, setDiagActivo] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDiagActivo(new URLSearchParams(window.location.search).has('diag')), 0);
    return () => clearTimeout(t);
  }, []);
  const selectedKey = selectedTerreno
    ? terrenoKey(selectedTerreno.proyecto_id, selectedTerreno.id_terreno)
    : null;

  return (
    <div className="flex h-screen flex-col overflow-hidden" style={{ backgroundColor: 'var(--color-map-bg)' }}>
      <Header
        projects={projects}
        selectedProjectId={selectedProjectId}
        onProjectChange={setSelectedProjectId}
        user={user}
        onLogin={login}
        onDemoLogin={loginDemo}
        onLogout={logout}
      />
      <div className="relative flex flex-1">
        <MapContainer
          project={currentProject}
          onTerrenoClick={setSelectedTerrenoId}
          selectedTerrenoId={selectedTerrenoId}
        />
        {/* En celular la leyenda se oculta mientras la hoja del terreno está abierta. */}
        <div className={`fixed bottom-3 left-3 z-30 max-w-[calc(100vw-1.5rem)] flex-wrap justify-start gap-x-4 gap-y-1.5 rounded-lg bg-white/90 px-3 py-2 text-xs text-gray-600 shadow-sm sm:bottom-4 sm:left-4 sm:max-w-none sm:gap-4 sm:px-4 ${selectedTerreno ? 'hidden md:flex' : 'flex'}`}>
          {enVivo && (
            <span className="flex items-center gap-1 text-emerald-700" title="El mapa se actualiza en tiempo real">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> En vivo
            </span>
          )}
          {diagActivo && (
            <span className="w-full break-all font-mono text-[10px] text-gray-500">
              Tiempo real: {diagEnVivo || '…'}
            </span>
          )}
          {TERRENO_ESTADOS.map((estado) => (
            <span key={estado} className="flex items-center gap-1">
              <span className={`inline-block h-3 w-3 rounded-sm ${ESTADO_LEGEND[estado]}`} />
              {ESTADO_LABEL[estado]}
            </span>
          ))}
        </div>
        <TerrainSidebar
          terreno={selectedTerreno}
          isLoggedIn={!!user}
          now={now}
          onClose={() => setSelectedTerrenoId(null)}
          onEstadoChange={(id, estado) => void updateTerrenoEstado(id, estado)}
          visitaEndTimes={visitaEndTimes}
          aviso={aviso && aviso.key === selectedKey ? aviso.mensaje : null}
          guardando={guardando !== null && guardando === selectedKey}
          onVendido={(proyectoId, id) => applyTerreno(proyectoId, id, { estado: 'vendido', visita_expira_at: null })}
        />
      </div>
    </div>
  );
}
