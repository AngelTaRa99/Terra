import type { Instrumentation } from 'next';

/** Next.js llama a esto con cada error de servidor (páginas, API y proxy). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { describirError, tocaAvisar, textoAlerta } = await import('@/lib/alertas');
  const e = describirError(err, request, context);
  console.error(JSON.stringify({ nivel: 'error', ...e }));
  const destino = process.env.ALERTAS_EMAIL;
  if (!destino || !tocaAvisar(e)) return;
  const { enviarCorreo } = await import('@/lib/email');
  const { subject, text } = textoAlerta(e);
  await enviarCorreo({ to: destino.split(',').map((s) => s.trim()).filter(Boolean), subject, text });
};
