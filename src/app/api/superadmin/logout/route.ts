import { NextResponse } from 'next/server';
import { clearSuperSession } from '@/lib/auth';

export async function POST() {
  await clearSuperSession();
  return NextResponse.json({ ok: true });
}
