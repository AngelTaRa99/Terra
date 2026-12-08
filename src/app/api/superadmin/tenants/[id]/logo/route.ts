import { NextResponse } from 'next/server';
import { setLogoTenant } from '@/lib/db/superadmin';
import { LOGO_MAX_BYTES, TenantIdSchema, tipoDeImagen } from '@/lib/marcas';
import { requireSuper } from '@/lib/superAuth';

type Ctx = { params: Promise<{ id: string }> };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Sube el logo (multipart "archivo"): PNG, JPEG o WebP de hasta 300 KB. */
export async function PUT(request: Request, { params }: Ctx) {
  const { res } = await requireSuper();
  if (res) return res;
  const { id } = await params;
  if (!TenantIdSchema.safeParse(id).success) return fail('Marca no encontrada', 404);
  const form = await request.formData().catch(() => null);
  const file = form?.get('archivo');
  if (!file || typeof file === 'string') return fail('Elige una imagen.', 400);
  if (file.size > LOGO_MAX_BYTES) return fail('El logo pesa más de 300 KB. Redúcelo (ej. 512 × 512 px).', 400);
  const data = new Uint8Array(await file.arrayBuffer());
  const tipo = tipoDeImagen(data);
  if (!tipo) return fail('El logo debe ser PNG, JPG o WebP.', 400);
  const version = await setLogoTenant(id, { data, tipo });
  return version === null ? fail('Marca no encontrada', 404) : NextResponse.json({ logoUrl: `/api/logo/${id}?v=${version}` });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { res } = await requireSuper();
  if (res) return res;
  const { id } = await params;
  if (!TenantIdSchema.safeParse(id).success) return fail('Marca no encontrada', 404);
  const version = await setLogoTenant(id, null);
  return version === null ? fail('Marca no encontrada', 404) : NextResponse.json({ ok: true });
}
