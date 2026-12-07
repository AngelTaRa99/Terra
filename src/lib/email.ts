import 'server-only';

/**
 * Envío de correo con Resend (https://resend.com) por su API HTTP, sin SDK.
 * Es opcional: sin RESEND_API_KEY no se envía nada y el prospecto igual queda
 * guardado en la bandeja. Nunca lanza: un fallo de correo no debe perder el lead.
 */
export function correoConfigurado(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export async function enviarCorreo(msg: {
  to: string[];
  subject: string;
  text: string;
  replyTo?: string | null;
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key || msg.to.length === 0) return false;
  const from = process.env.RESEND_FROM || 'Terra <onboarding@resend.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error('[email] Resend respondió', res.status, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error('[email] no se pudo enviar', err);
    return false;
  }
}
