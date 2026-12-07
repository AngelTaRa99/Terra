/**
 * CSV de precios: dos columnas, clave y precio por m². Acepta coma, punto y
 * coma o tabulador (lo que exporta Excel en español), encabezado opcional,
 * comillas y precios con "$" o separador de miles.
 */
export interface FilaPrecio {
  clave: string;
  precio: number;
}

export const PRECIOS_CSV_MAX_FILAS = 5000;

function partirLinea(linea: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (ch === '"') {
      if (comillas && linea[i + 1] === '"') {
        cur += '"';
        i++;
      } else comillas = !comillas;
    } else if (ch === sep && !comillas) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function detectarSeparador(lineas: string[]): string {
  const muestra = lineas.slice(0, 5).join('\n');
  if (muestra.includes('\t')) return '\t';
  if (muestra.includes(';')) return ';';
  return ',';
}

/** "$1,250.50" -> 1250.5 ; "1250,5" -> 1250.5 ; inválido -> NaN. */
export function leerPrecio(texto: string): number {
  let s = texto.replace(/[$\s]/g, '').replace(/MXN|\/m2|\/m²/gi, '');
  if (!s) return NaN;
  if (s.includes(',') && s.includes('.')) {
    // El último separador es el decimal: "1,250.50" o "1.250,50".
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  }
  else if (s.includes(',')) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

export function parsePreciosCsv(texto: string): { filas: FilaPrecio[]; errores: string[] } {
  const lineas = texto
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const errores: string[] = [];
  if (lineas.length === 0) return { filas: [], errores: ['El archivo está vacío.'] };
  if (lineas.length > PRECIOS_CSV_MAX_FILAS + 1) {
    return { filas: [], errores: [`Máximo ${PRECIOS_CSV_MAX_FILAS} filas.`] };
  }
  const sep = detectarSeparador(lineas);
  const porClave = new Map<string, FilaPrecio>();

  lineas.forEach((linea, i) => {
    let cols = partirLinea(linea, sep);
    // Con coma como separador, "ALT-001,1,250" trae el precio partido.
    // Se unen las columnas que parecen grupos de miles (3 dígitos).
    if (sep === ',' && cols.length > 2) {
      let precio = cols[1];
      let j = 2;
      while (j < cols.length && /^\d{3}(\.\d+)?$/.test(cols[j]) && /^\$?\d{1,3}$/.test(cols[1])) {
        precio += ',' + cols[j];
        j++;
      }
      cols = [cols[0], precio];
    }
    const [clave = '', precioTxt = ''] = cols;
    const precio = leerPrecio(precioTxt);
    if (i === 0 && Number.isNaN(precio)) return; // encabezado
    if (!clave || clave.length > 50) {
      errores.push(`Fila ${i + 1}: falta la clave del terreno.`);
      return;
    }
    if (Number.isNaN(precio) || precio < 0 || precio > 1e9) {
      errores.push(`Fila ${i + 1} (${clave}): el precio "${precioTxt}" no es válido.`);
      return;
    }
    porClave.set(clave, { clave, precio: Math.round(precio * 100) / 100 });
  });
  return { filas: Array.from(porClave.values()), errores };
}

export function preciosACsv(filas: { clave: string; precio: number; area?: number; estado?: string }[]): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return ['clave,precio_m2,area_m2,estado', ...filas.map((f) =>
    [esc(f.clave), f.precio.toFixed(2), f.area?.toFixed(2) ?? '', f.estado ?? ''].join(',')
  )].join('\n');
}
