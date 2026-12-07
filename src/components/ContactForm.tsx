'use client';

import { FormEvent, useState } from 'react';

interface ContactFormProps {
  proyectoId: string;
  idTerreno: string;
}

type Estado =
  | { tipo: 'editando'; error?: string }
  | { tipo: 'enviando' }
  | { tipo: 'enviado'; whatsapp: string | null };

const inputCls =
  'w-full rounded border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-offset-1';
const inputStyle = { borderColor: 'var(--color-primary)', borderWidth: 1 };

/** Formulario de contacto del terreno: guarda el prospecto y ofrece seguir por WhatsApp. */
export function ContactForm({ proyectoId, idTerreno }: ContactFormProps) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'editando' });

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const campo = (k: string) => String(data.get(k) ?? '').trim();
    if (!campo('email') && !campo('telefono')) {
      setEstado({ tipo: 'editando', error: 'Deja un correo o un teléfono para contactarte.' });
      return;
    }
    setEstado({ tipo: 'enviando' });
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: campo('nombre'),
          email: campo('email'),
          telefono: campo('telefono'),
          mensaje: campo('mensaje'),
          website: campo('website'),
          proyecto_id: proyectoId,
          id_terreno: idTerreno,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setEstado({ tipo: 'editando', error: body?.error ?? 'No pudimos enviar tu mensaje. Inténtalo de nuevo.' });
        return;
      }
      setEstado({ tipo: 'enviado', whatsapp: body?.whatsapp ?? null });
    } catch {
      setEstado({ tipo: 'editando', error: 'Sin conexión. Revisa tu internet e inténtalo de nuevo.' });
    }
  };

  if (estado.tipo === 'enviado') {
    return (
      <div role="status" className="mt-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">
        <p className="font-semibold">¡Gracias! Recibimos tus datos.</p>
        <p className="mt-1 text-emerald-800">Un asesor te contactará pronto sobre el terreno {idTerreno}.</p>
        {estado.whatsapp && (
          <a
            href={estado.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex w-full items-center justify-center gap-2 rounded bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Escribir por WhatsApp
          </a>
        )}
      </div>
    );
  }

  const enviando = estado.tipo === 'enviando';
  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-3" noValidate={false}>
      <h4 className="text-sm font-semibold text-gray-700">Agendar una cita</h4>
      <input type="text" name="nombre" placeholder="Tu nombre" aria-label="Tu nombre"
        autoComplete="name" minLength={2} maxLength={120} required className={inputCls} style={inputStyle} />
      <input type="email" name="email" placeholder="Tu correo electrónico" aria-label="Tu correo electrónico"
        autoComplete="email" maxLength={255} className={inputCls} style={inputStyle} />
      <input type="tel" name="telefono" placeholder="Tu teléfono o WhatsApp" aria-label="Tu teléfono o WhatsApp"
        autoComplete="tel" maxLength={30} className={inputCls} style={inputStyle} />
      <p className="text-xs text-gray-500">Con un correo o un teléfono basta.</p>
      <textarea name="mensaje" placeholder="Mensaje (opcional)" aria-label="Mensaje (opcional)"
        rows={3} maxLength={2000} className={inputCls} style={inputStyle} />
      {/* Campo trampa para bots: oculto a personas y lectores de pantalla. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {estado.tipo === 'editando' && estado.error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{estado.error}</p>
      )}
      <button type="submit" disabled={enviando}
        className="w-full rounded px-4 py-2 text-sm font-medium text-white transition-colors hover:opacity-90 disabled:opacity-60"
        style={{ backgroundColor: 'var(--color-primary)' }}>
        {enviando ? 'Enviando…' : 'Solicitar cita'}
      </button>
    </form>
  );
}
