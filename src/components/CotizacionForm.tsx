'use client';

import { FormEvent, useState } from 'react';

interface Props {
  proyectoId: string;
  idTerreno: string;
  vendido: boolean;
}

/** Cotización en PDF del terreno (solo con sesión de vendedor o admin). */
export function CotizacionForm({ proyectoId, idTerreno, vendido }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [conPlan, setConPlan] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);

  if (vendido) return null;

  const generar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    setOcupado(true);
    setError(null);
    setListo(null);
    try {
      const res = await fetch('/api/cotizacion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proyecto_id: proyectoId,
          id_terreno: idTerreno,
          cliente: String(d.get('cliente') ?? ''),
          vigencia_dias: Number(d.get('vigencia') || 7),
          ...(conPlan ? { enganche_pct: Number(d.get('enganche')), meses: Number(d.get('meses')) } : {}),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? `Error ${res.status}`);
        return;
      }
      const blob = await res.blob();
      const nombre = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'cotizacion.pdf';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setListo(`Listo: folio ${res.headers.get('X-Folio') ?? ''}. Revisa tus descargas.`);
    } catch {
      setError('Sin conexión con el servidor.');
    } finally {
      setOcupado(false);
    }
  };

  const input = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
  if (!abierto) {
    return (
      <button
        onClick={() => setAbierto(true)}
        className="mt-4 w-full rounded-lg border px-4 py-2.5 text-sm font-medium hover:bg-gray-50"
        style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
      >
        Cotización en PDF
      </button>
    );
  }
  return (
    <form onSubmit={generar} className="mt-4 space-y-2 rounded-xl border border-gray-200 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Cotización en PDF</p>
      <label className="block text-xs font-medium text-gray-600">
        Nombre del cliente (opcional)
        <input name="cliente" maxLength={120} className={input} />
      </label>
      <label className="flex items-center gap-2 text-xs text-gray-700">
        <input type="checkbox" checked={conPlan} onChange={(e) => setConPlan(e.target.checked)} />
        Incluir plan de pagos
      </label>
      {conPlan && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-medium text-gray-600">
            Enganche %
            <input name="enganche" type="number" min={0} max={100} step="0.5" defaultValue={20} required className={input} />
          </label>
          <label className="block text-xs font-medium text-gray-600">
            Meses
            <input name="meses" type="number" min={1} max={360} defaultValue={24} required className={input} />
          </label>
        </div>
      )}
      <label className="block text-xs font-medium text-gray-600">
        Vigencia (días)
        <input name="vigencia" type="number" min={1} max={90} defaultValue={7} required className={input} />
      </label>
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {listo && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{listo}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={ocupado} className="flex-1 rounded-lg px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60" style={{ backgroundColor: 'var(--color-primary)' }}>
          {ocupado ? 'Generando…' : 'Descargar PDF'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600">
          Cerrar
        </button>
      </div>
    </form>
  );
}
