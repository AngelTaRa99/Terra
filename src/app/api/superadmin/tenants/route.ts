import { NextResponse } from 'next/server';
import { crearTenant, listTenantsSuper } from '@/lib/db/superadmin';
import { MarcaBody, TenantIdSchema } from '@/lib/marcas';
import { requireSuper } from '@/lib/superAuth';

export async function GET() {
  const { res } = await requireSuper();
  if (res) return res;
  return NextResponse.json(await listTenantsSuper(), { headers: { 'Cache-Control': 'no-store' } });
}

const Body = MarcaBody.extend({ id: TenantIdSchema });

export async function POST(request: Request) {
  const { res } = await requireSuper();
  if (res) return res;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }, { status: 400 });
  }
  const { id, ...datos } = parsed.data;
  const r = await crearTenant(id, datos);
  if (r.tipo === 'id_ocupado') return NextResponse.json({ error: 'Ya existe una marca con ese identificador.' }, { status: 409 });
  if (r.tipo === 'dominio_ocupado') return NextResponse.json({ error: 'Ese dominio ya lo usa otra marca.' }, { status: 409 });
  return NextResponse.json({ id }, { status: 201 });
}

