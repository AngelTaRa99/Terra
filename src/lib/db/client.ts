import 'server-only';
import postgres from 'postgres';

declare global {
  // Reutiliza la conexión entre recargas en desarrollo.
  var __terraSql: postgres.Sql | undefined;
}

function createClient(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está configurada');
  return postgres(url, {
    // El pooler de Supabase en modo transacción (puerto 6543) no admite
    // sentencias preparadas.
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
  });
}

/** Conexión perezosa: el build no necesita base de datos. */
export function getSql(): postgres.Sql {
  if (!globalThis.__terraSql) globalThis.__terraSql = createClient();
  return globalThis.__terraSql;
}
