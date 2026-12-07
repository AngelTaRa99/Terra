import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { setRepartoLeads } from '@/lib/db/leads';
import { getValidSession } from '@/lib/session';
import { LEADS_REPARTOS, LeadsReparto } from '@/types/lead';

const Body = z.object({ modo: z.enum(LEADS_REPARTOS as [LeadsReparto, ...LeadsReparto[]]) });

/** Solo admin: cambia cómo se reparten los prospectos nuevos de su marca. */
export async function PUT(request: NextRequest) {
  const session = await getValidSession();
  if (!session) return NextResponse.json({ error: 'Tu sesión expiró. Vuelve a entrar.' }, { status: 401 });
  if (session.rol !== 'admin') {
    return NextResponse.json({ error: 'Solo un administrador puede cambiar el reparto.' }, { status: 403 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Modo inválido' }, { status: 400 });
  await setRepartoLeads(session.tenantId, parsed.data.modo);
  return NextResponse.json({ reparto: parsed.data.modo });
}
