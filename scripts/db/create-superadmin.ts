/**
 * Crea tu usuario superadmin (dueño de la plataforma) o le pone una contraseña
 * temporal nueva si ya existe. Entra en /superadmin de cualquier dominio.
 *
 *   npm run db:superadmin -- <correo> "<Nombre>"
 *
 * Usa DATABASE_URL (conexión directa de Supabase, puerto 5432).
 */
import { randomBytes, randomInt, scryptSync } from 'node:crypto';
import postgres from 'postgres';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function passwordTemporal(largo = 16): string {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: largo }, () => abc[randomInt(abc.length)]).join('');
}

async function main() {
  const [emailArg, ...nombrePartes] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  const nombre = nombrePartes.join(' ').trim() || 'Superadmin';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('Uso: npm run db:superadmin -- <correo> "<Nombre>"');
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL');
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const temporal = passwordTemporal();
    const hash = hashPassword(temporal);
    const [existente] = await sql<{ rol: string; tenant_id: string | null }[]>`
      SELECT rol, tenant_id FROM usuarios WHERE email = ${email}`;
    if (existente && (existente.rol !== 'superadmin' || existente.tenant_id !== null)) {
      throw new Error(`El correo ${email} ya es un usuario de una marca. Usa otro correo para el superadmin.`);
    }
    if (existente) {
      await sql`UPDATE usuarios SET password_hash = ${hash}, activo = true, session_version = session_version + 1 WHERE email = ${email}`;
    } else {
      await sql`INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol) VALUES (NULL, ${nombre}, ${email}, ${hash}, 'superadmin')`;
    }
    console.log(`✓ Superadmin ${email} ${existente ? 'actualizado' : 'creado'}.`);
    console.log(`  Contraseña temporal: ${temporal}`);
    console.log('  Entra en https://<tu-dominio>/superadmin');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
