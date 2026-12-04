/**
 * Aplica en orden las migraciones de supabase/migrations que falten.
 * Uso: DATABASE_URL=postgres://... npm run db:migrate
 * (en Supabase usa la conexión directa o el pooler en modo sesión, puerto 5432).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

const DIR = path.join(process.cwd(), 'supabase', 'migrations');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está configurada');
  const sql = postgres(url, { max: 1, onnotice: () => {} });

  try {
    await sql`CREATE TABLE IF NOT EXISTS terra_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    const applied = new Set(
      (await sql<{ version: string }[]>`SELECT version FROM terra_migrations`).map((r) => r.version)
    );
    const files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (applied.has(file)) continue;
      const body = readFileSync(path.join(DIR, file), 'utf8');
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`INSERT INTO terra_migrations (version) VALUES (${file})`;
      });
      console.log(`✓ ${file}`);
    }
    console.log(`Migraciones al día (${files.length}).`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
