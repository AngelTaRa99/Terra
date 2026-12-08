'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { calcularPlan } from '@/lib/ventas';

interface Props {
  proyectoId: string;
  idTerreno: string;
  areaM2: number;
  precioM2: number;
  onCerrar: () => void;
  /** El servidor ya marcó el terreno como vendido. */
  onVendido: () => void;
}

const dinero = (n: number) => '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const input = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300';
const etiqueta = 'block text-xs font-medium text-gray-600';

/**
 * Venta de un terreno: datos del comprador, beneficiario opcional y forma de
 * pago. Al registrarla el terreno queda vendido y se ofrecen el contrato y el
 * comprobante en PDF. En celular ocupa toda la pantalla.
 */
export function VentaForm({ proyectoId, idTerreno, areaM2, precioM2, onCerrar, onVendido }: Props) {
  const total = Math.round(areaM2 * precioM2 * 100) / 100;
  const [forma, setForma] = useState<'contado' | 'plazos'>('plazos');
  const [enganche, setEnganche] = useState(() => Math.round(total * 0.2));
  const [meses, setMeses] = useState(24);
  const [diaPago, setDiaPago] = useState(10);
  const [conBeneficiario, setConBeneficiario] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folio, setFolio] = useState<number | null>(null);
  const dialogo = useRef<HTMLDivElement>(null);
  const onCerrarRef = useRef(onCerrar);
  useEffect(() => {
    onCerrarRef.current = onCerrar;
  });

  useEffect(() => {
    dialogo.current?.querySelector<HTMLInputElement>('input[name="nombre"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCerrarRef.current();
      }
    };
    // En captura, para que Escape cierre el formulario y no la ficha del terreno.
    window.addEventListener('keydown', onKey, true);
    // Sin scroll de fondo mientras el formulario está abierto.
    const overflowAntes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflowAntes;
    };
  }, []);

  const plan = calcularPlan(total, forma, enganche, meses, diaPago);

  const enviar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if ('error' in plan) {
      setError(plan.error);
      return;
    }
    const d = new FormData(e.currentTarget);
    const s = (k: string) => String(d.get(k) ?? '').trim();
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch('/api/ventas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proyecto_id: proyectoId,
          id_terreno: idTerreno,
          comprador: {
            nombre: s('nombre'),
            telefono: s('telefono'),
            email: s('email') || null,
            domicilio: s('domicilio'),
            identificacion: s('identificacion') || null,
            ocupacion: s('ocupacion') || null,
          },
          beneficiario: conBeneficiario
            ? { nombre: s('b_nombre'), parentesco: s('b_parentesco') || null, telefono: s('b_telefono') || null }
            : null,
          forma_pago: forma,
          ...(forma === 'plazos' ? { enganche, meses, dia_pago: diaPago } : {}),
          notas: s('notas') || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `Error ${res.status}`);
        if (body?.estado === 'vendido') onVendido();
        return;
      }
      setFolio(body.folio);
      onVendido();
    } catch {
      setError('Sin conexión con el servidor. La venta no se registró.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-black/40 sm:items-center sm:p-4">
      <div
        ref={dialogo}
        role="dialog"
        aria-modal="true"
        aria-labelledby="venta-titulo"
        className="flex h-[100dvh] w-full flex-col bg-white sm:h-auto sm:max-h-[92vh] sm:max-w-xl sm:rounded-2xl sm:shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 sm:px-6">
          <div>
            <h2 id="venta-titulo" className="text-base font-bold text-gray-800">
              Vender {idTerreno}
            </h2>
            <p className="text-xs text-gray-500">
              {areaM2.toLocaleString('es-MX')} m² · {dinero(total)}
            </p>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar venta" className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {folio !== null ? (
          <div className="flex-1 overflow-y-auto px-4 py-8 text-center sm:px-6">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p role="status" className="mt-3 text-lg font-bold text-gray-800">
              Venta registrada
            </p>
            <p className="mt-1 text-sm text-gray-600">
              Folio {String(folio).padStart(6, '0')}. El terreno {idTerreno} ya aparece como vendido.
            </p>
            <div className="mx-auto mt-6 grid max-w-sm gap-2">
              <a
                href={`/api/ventas/${folio}/contrato`}
                target="_blank"
                rel="noopener"
                className="rounded-lg px-4 py-3 text-sm font-medium text-white hover:opacity-90"
                style={{ backgroundColor: 'var(--color-primary)' }}
              >
                Contrato de venta (PDF)
              </a>
              <a
                href={`/api/ventas/${folio}/comprobante`}
                target="_blank"
                rel="noopener"
                className="rounded-lg border px-4 py-3 text-sm font-medium hover:bg-gray-50"
                style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)' }}
              >
                Comprobante para el asesor (PDF)
              </a>
              <Link href={`/cuenta/ventas/${folio}`} className="mt-2 text-sm font-medium text-gray-600 underline">
                Ver el detalle en mi perfil
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={enviar} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
              <fieldset className="space-y-3">
                <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500">Comprador</legend>
                <label className={etiqueta}>
                  Nombre completo *
                  <input name="nombre" required minLength={3} maxLength={120} autoComplete="off" className={input} />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={etiqueta}>
                    Teléfono *
                    <input name="telefono" type="tel" inputMode="tel" required minLength={10} maxLength={20} className={input} />
                  </label>
                  <label className={etiqueta}>
                    Correo
                    <input name="email" type="email" maxLength={255} className={input} />
                  </label>
                </div>
                <label className={etiqueta}>
                  Domicilio *
                  <input name="domicilio" required minLength={5} maxLength={400} placeholder="Calle, número, colonia, ciudad, estado" className={input} />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={etiqueta}>
                    Identificación (INE, CURP o pasaporte)
                    <input name="identificacion" maxLength={60} className={input} />
                  </label>
                  <label className={etiqueta}>
                    Ocupación
                    <input name="ocupacion" maxLength={120} className={input} />
                  </label>
                </div>
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500">Beneficiario</legend>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={conBeneficiario} onChange={(e) => setConBeneficiario(e.target.checked)} className="h-4 w-4" />
                  Agregar beneficiario
                </label>
                {conBeneficiario && (
                  <>
                    <label className={etiqueta}>
                      Nombre completo *
                      <input name="b_nombre" required minLength={3} maxLength={120} className={input} />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className={etiqueta}>
                        Parentesco
                        <input name="b_parentesco" maxLength={60} placeholder="Esposa, hijo, hermana…" className={input} />
                      </label>
                      <label className={etiqueta}>
                        Teléfono
                        <input name="b_telefono" type="tel" inputMode="tel" maxLength={20} className={input} />
                      </label>
                    </div>
                  </>
                )}
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500">Pago</legend>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de pago">
                  {(['plazos', 'contado'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={forma === f}
                      onClick={() => setForma(f)}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium ${forma === f ? 'text-white' : 'border-gray-300 text-gray-700'}`}
                      style={forma === f ? { backgroundColor: 'var(--color-primary)', borderColor: 'var(--color-primary)' } : undefined}
                    >
                      {f === 'plazos' ? 'A plazos' : 'De contado'}
                    </button>
                  ))}
                </div>
                {forma === 'plazos' && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className={etiqueta}>
                      Enganche $
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        value={Number.isFinite(enganche) ? enganche : ''}
                        onChange={(e) => setEnganche(e.target.valueAsNumber)}
                        required
                        className={input}
                      />
                    </label>
                    <label className={etiqueta}>
                      Meses
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={360}
                        value={Number.isFinite(meses) ? meses : ''}
                        onChange={(e) => setMeses(e.target.valueAsNumber)}
                        required
                        className={input}
                      />
                    </label>
                    <label className={etiqueta}>
                      Día de pago
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={28}
                        value={Number.isFinite(diaPago) ? diaPago : ''}
                        onChange={(e) => setDiaPago(e.target.valueAsNumber)}
                        required
                        className={input}
                      />
                    </label>
                  </div>
                )}
                <div className="rounded-lg bg-gray-50 px-3 py-2.5 text-sm text-gray-700" aria-live="polite">
                  {'error' in plan ? (
                    <span className="text-amber-700">{plan.error}</span>
                  ) : forma === 'contado' ? (
                    <>
                      Pago único de <b>{dinero(plan.total)}</b> al firmar.
                    </>
                  ) : (
                    <>
                      Enganche <b>{dinero(plan.enganche)}</b> y {plan.meses} mensualidades de <b>{dinero(plan.mensualidad!)}</b>
                      {plan.ultimaMensualidad !== plan.mensualidad && <> (la última de {dinero(plan.ultimaMensualidad!)})</>}, el día {plan.diaPago} de cada mes.
                    </>
                  )}
                </div>
              </fieldset>

              <label className={etiqueta}>
                Notas o acuerdos adicionales
                <textarea name="notas" maxLength={1000} rows={2} className={input} />
              </label>
            </div>

            <div className="border-t border-gray-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
              {error && (
                <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}
              <p className="mb-2 text-xs text-gray-500">Al registrar la venta el terreno queda como vendido.</p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={ocupado}
                  className="flex-1 rounded-lg px-4 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                  style={{ backgroundColor: 'var(--color-primary)' }}
                >
                  {ocupado ? 'Registrando…' : 'Registrar venta'}
                </button>
                <button type="button" onClick={onCerrar} className="rounded-lg border border-gray-300 px-4 py-3 text-sm text-gray-600">
                  Cancelar
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

/** Botón "Vender" de la ficha del terreno; el formulario sigue abierto aunque el terreno ya quede vendido. */
export function BotonVender(p: Omit<Props, 'onCerrar'> & { disponible: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      {p.disponible && (
        <button
          onClick={() => setAbierto(true)}
          className="mt-4 w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
          style={{ backgroundColor: 'var(--color-primary)' }}
        >
          Vender
        </button>
      )}
      {/* En un portal: dentro de la ficha quedaría atrapado en su capa y la barra superior lo taparía. */}
      {abierto && createPortal(<VentaForm {...p} onCerrar={() => setAbierto(false)} />, document.body)}
    </>
  );
}
