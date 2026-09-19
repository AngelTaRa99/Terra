'use client';

import { Header } from '@/components/Header';
import { MapContainer } from '@/components/MapContainer';
import { TerrainSidebar } from '@/components/TerrainSidebar';
import { useProjects } from '@/hooks/useProjects';
import { useAuth } from '@/hooks/useAuth';

export default function Home() {
  const { user, login, logout } = useAuth();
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
    visitaEndTimes,
  } = useProjects();

  return (
    <div className="flex h-screen flex-col overflow-hidden" style={{ backgroundColor: 'var(--color-map-bg)' }}>
      <Header
        projects={projects}
        selectedProjectId={selectedProjectId}
        onProjectChange={setSelectedProjectId}
        user={user}
        onLogin={login}
        onLogout={logout}
      />
      <div className="relative flex flex-1">
        <MapContainer
          project={currentProject}
          onTerrenoClick={setSelectedTerrenoId}
          selectedTerrenoId={selectedTerrenoId}
        />
        <div className="fixed bottom-3 left-3 z-50 flex max-w-[calc(100vw-1.5rem)] flex-wrap justify-start gap-x-4 gap-y-1.5 rounded-lg bg-white/90 px-3 py-2 text-xs text-gray-600 shadow-sm sm:bottom-4 sm:left-4 sm:max-w-none sm:gap-4 sm:px-4">
          <span className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm bg-green-500/30 border border-green-600" /> Libre
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm bg-yellow-500/30 border border-yellow-600" /> En visita
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm bg-orange-500/30 border border-orange-600" /> Apartado
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-full bg-green-600" /> Vendido
          </span>
        </div>
        <TerrainSidebar
          terreno={selectedTerreno}
          isLoggedIn={!!user}
          now={now}
          onClose={() => setSelectedTerrenoId(null)}
          onEstadoChange={updateTerrenoEstado}
          visitaEndTimes={visitaEndTimes}
        />
      </div>
    </div>
  );
}
