import { NextRequest, NextResponse } from 'next/server';
import { getProyectos, updateTerrenoEstado } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { TERRENO_ESTADOS } from '@/types';

export async function GET() {
  const proyectos = getProyectos();
  return NextResponse.json(proyectos);
}

export async function PATCH(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  if (session.rol !== 'vendedor') {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const { id_terreno, proyecto_id, estado } = body;

  if (
    typeof id_terreno !== 'string' ||
    typeof proyecto_id !== 'string' ||
    typeof estado !== 'string'
  ) {
    return NextResponse.json({ error: 'Faltan campos requeridos' }, { status: 400 });
  }

  if (!TERRENO_ESTADOS.includes(estado as (typeof TERRENO_ESTADOS)[number])) {
    return NextResponse.json({ error: 'Estado inválido' }, { status: 400 });
  }

  const changed = updateTerrenoEstado(id_terreno, proyecto_id, estado);
  if (changed === 0) {
    return NextResponse.json({ error: 'Terreno no encontrado' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}