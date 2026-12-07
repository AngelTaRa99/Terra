import { describe, expect, it } from 'vitest';
import { leerPrecio, parsePreciosCsv, preciosACsv } from './preciosCsv';

describe('leerPrecio', () => {
  it.each([
    ['850', 850],
    ['$1,250.50', 1250.5],
    ['1,250', 1250],
    ['1,250,000', 1250000],
    ['1250,5', 1250.5],
    ['$ 900 /m²', 900],
    ['abc', NaN],
    ['', NaN],
    ['-5', NaN],
  ])('%s -> %s', (txt, n) => {
    expect(leerPrecio(txt)).toEqual(n);
  });
});

describe('parsePreciosCsv', () => {
  it('acepta coma, punto y coma o tabulador, con o sin encabezado', () => {
    expect(parsePreciosCsv('clave,precio\nA-1,850\nA-2,900.5').filas).toEqual([
      { clave: 'A-1', precio: 850 },
      { clave: 'A-2', precio: 900.5 },
    ]);
    expect(parsePreciosCsv('A-1;1.250,00\nA-2;900').filas).toEqual([
      { clave: 'A-1', precio: 1250 },
      { clave: 'A-2', precio: 900 },
    ]);
    expect(parsePreciosCsv('﻿A-1\t850\r\n').filas).toEqual([{ clave: 'A-1', precio: 850 }]);
  });

  it('une el precio partido por comas de miles y respeta comillas', () => {
    expect(parsePreciosCsv('A-1,1,250\n"B,2","$2,000.00"').filas).toEqual([
      { clave: 'A-1', precio: 1250 },
      { clave: 'B,2', precio: 2000 },
    ]);
  });

  it('acepta de vuelta el CSV que se descarga', () => {
    const csv = preciosACsv([{ clave: 'A-1', precio: 850, area: 250, estado: 'libre' }]);
    expect(parsePreciosCsv(csv).filas).toEqual([{ clave: 'A-1', precio: 850 }]);
  });

  it('reporta filas inválidas y la última repetida gana', () => {
    const r = parsePreciosCsv('clave,precio\nA-1,850\n,100\nA-2,caro\nA-1,900');
    expect(r.filas).toEqual([{ clave: 'A-1', precio: 900 }]);
    expect(r.errores).toHaveLength(2);
    expect(parsePreciosCsv('').errores).toEqual(['El archivo está vacío.']);
  });
});
