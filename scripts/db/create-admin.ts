/**
 * Crea (o recupera) el primer admin de una marca y muestra una contraseña
 * temporal. Útil para marcas reales cuando el modo demo está apagado, o si el
 * admin olvidó su contraseña.
 *
 *   npm run db:admin -- <tenant_id> <correo> "<Nombre>"
 *
 * Si el correo ya es de esa marca, lo vuelve admin activo con contraseña nueva
 * y cierra sus sesiones. Usa DATABASE_URL (conexión directa, puerto 5432).
 */
import { randomBytes, randomInt, scryptSync } from 'node:crypto';
import postgres from 'postgres';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

function passwordTemporal(largo = 14): string {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: largo }, () => abc[randomInt(abc.length)]).join('');
}

async function main() {
  const [tenantId, emailArg, ...nombrePartes] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  const nombre = nombrePartes.join(' ').trim() || 'Administrador';
  if (!tenantId || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('Uso: npm run db:admin -- <tenant_id> <correo> "<Nombre>"');
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL');
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const [tenant] = await sql<{ nombre: string }[]>`SELECT nombre FROM tenants WHERE id = ${tenantId}`;
    if (!tenant) throw new Error(`No existe la marca "${tenantId}".`);
    const temporal = passwordTemporal();
    const hash = hashPassword(temporal);
    const [existente] = await sql<{ tenant_id: string | null }[]>`SELECT tenant_id FROM usuarios WHERE email = ${email}`;
    if (existente && existente.tenant_id !== tenantId) {
      throw new Error(`El correo ${email} ya pertenece a otra marca.`);
    }
    if (existente) {
      await sql`
        UPDATE usuarios SET rol = 'admin', activo = true, password_hash = ${hash},
               session_version = session_version + 1
         WHERE email = ${email}`;
    } else {
      await sql`
        INSERT INTO usuarios (tenant_id, nombre, email, password_hash, rol)
        VALUES (${tenantId}, ${nombre}, ${email}, ${hash}, 'admin')`;
    }
    console.log(`✓ ${existente ? 'Actualizado' : 'Creado'} el admin ${email} de ${tenant.nombre}.`);
    console.log(`  Contraseña temporal: ${temporal}`);
    console.log('  Entra con "Acceso vendedor" y cámbiala en "Mi contraseña".');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
