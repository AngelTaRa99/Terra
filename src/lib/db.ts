import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { MOCK_PROYECTOS } from './mockData';
import { randomBytes } from 'crypto';
import { hashPassword } from './auth';
import { DEMO_USERS, isDemoMode } from './demo';
import { TerrenoEstado } from '@/types';

interface TerrenoRow {
  id_terreno: string;
  proyecto_id: string;
  area_m2: number;
  perimetro: number;
  precio_metro_cuadrado: number;
  estado: TerrenoEstado;
  ubicacion: string;
  medidas_lados: string;
}

interface ProyectoRow {
  id: string;
  nombre: string;
  archivo_kmz_url: string;
  coordenadas_centro: string;
}

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'terra.db');

let db: Database.Database | null = null;

function initSchema() {
  db!.exec(`
    CREATE TABLE IF NOT EXISTS proyectos (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      archivo_kmz_url TEXT NOT NULL,
      coordenadas_centro TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS terrenos (
      id_terreno TEXT NOT NULL,
      proyecto_id TEXT NOT NULL,
      area_m2 REAL NOT NULL,
      perimetro REAL NOT NULL,
      precio_metro_cuadrado REAL NOT NULL,
      estado TEXT NOT NULL DEFAULT 'libre',
      ubicacion TEXT NOT NULL,
      medidas_lados TEXT NOT NULL,
      PRIMARY KEY (id_terreno, proyecto_id),
      FOREIGN KEY (proyecto_id) REFERENCES proyectos(id)
    );

    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      nombre TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      rol TEXT NOT NULL
    );
  `);
}

function seedIfEmpty() {
  const count = db!.prepare('SELECT COUNT(*) as c FROM proyectos').get() as { c: number };
  if (count.c > 0) return;

  const insertProyecto = db!.prepare(
    'INSERT INTO proyectos (id, nombre, archivo_kmz_url, coordenadas_centro) VALUES (?, ?, ?, ?)'
  );
  const insertTerreno = db!.prepare(
    'INSERT INTO terrenos (id_terreno, proyecto_id, area_m2, perimetro, precio_metro_cuadrado, estado, ubicacion, medidas_lados) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );

  const tx = db!.transaction(() => {
    for (const p of MOCK_PROYECTOS) {
      insertProyecto.run(p.id, p.nombre, p.archivo_kmz_url, JSON.stringify(p.coordenadas_centro));
      for (const t of p.terrenos) {
        insertTerreno.run(
          t.id_terreno,
          t.proyecto_id,
          t.area_m2,
          t.perimetro,
          t.precio_metro_cuadrado,
          t.estado,
          JSON.stringify(t.ubicacion),
          JSON.stringify(t.medidas_lados)
        );
      }
    }
  });
  tx();

  seedDemoUsers();
}

/**
 * Solo en modo demo. La contraseña sale de DEMO_PASSWORD; si no está definida
 * se genera una aleatoria y únicamente funciona el botón "Modo demo".
 */
function seedDemoUsers() {
  if (!isDemoMode()) return;
  const userCount = db!.prepare('SELECT COUNT(*) as c FROM usuarios').get() as { c: number };
  if (userCount.c > 0) return;
  const insertUser = db!.prepare(
    'INSERT INTO usuarios (id, tenant_id, nombre, email, password_hash, rol) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const pwHash = hashPassword(process.env.DEMO_PASSWORD || randomBytes(24).toString('hex'));
  for (const [tenantId, u] of Object.entries(DEMO_USERS)) {
    insertUser.run(u.id, tenantId, u.nombre, u.email, pwHash, 'vendedor');
  }
}

export function getDb(): Database.Database {
  if (!db) {
    fs.mkdirSync(DB_DIR, { recursive: true });
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    initSchema();
    seedIfEmpty();
  }
  return db;
}

export function getTerrenosByProyecto(proyectoId: string) {
  const rows = getDb()
    .prepare('SELECT * FROM terrenos WHERE proyecto_id = ?')
    .all(proyectoId) as TerrenoRow[];

  return rows.map((r) => ({
    id_terreno: r.id_terreno,
    proyecto_id: r.proyecto_id,
    area_m2: r.area_m2,
    perimetro: r.perimetro,
    precio_metro_cuadrado: r.precio_metro_cuadrado,
    estado: r.estado,
    ubicacion: JSON.parse(r.ubicacion),
    medidas_lados: JSON.parse(r.medidas_lados),
  }));
}

export function getProyectos() {
  const rows = getDb()
    .prepare('SELECT * FROM proyectos')
    .all() as ProyectoRow[];

  return rows.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    archivo_kmz_url: r.archivo_kmz_url,
    coordenadas_centro: JSON.parse(r.coordenadas_centro),
    terrenos: getTerrenosByProyecto(r.id),
  }));
}

export function updateTerrenoEstado(id_terreno: string, proyecto_id: string, estado: string): number {
  const info = getDb()
    .prepare('UPDATE terrenos SET estado = ? WHERE id_terreno = ? AND proyecto_id = ?')
    .run(estado, id_terreno, proyecto_id);
  return info.changes;
}

export function findUsuarioByEmail(email: string) {
  const row = getDb().prepare('SELECT * FROM usuarios WHERE email = ?').get(email) as
    | {
        id: string;
        tenant_id: string;
        nombre: string;
        email: string;
        password_hash: string;
        rol: 'vendedor' | 'visitante';
      }
    | undefined;
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return { ...safe, passwordHash: password_hash };
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}
