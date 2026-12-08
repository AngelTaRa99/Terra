import { describe, expect, it } from 'vitest';
import { describirError, textoAlerta, tocaAvisar } from './alertas';

describe('alertas de errores', () => {
  it('describe el error sin query string', () => {
    const err = Object.assign(new Error('boom'), { digest: 'd1' });
    const e = describirError(err, { method: 'POST', path: '/api/ventas?token=secreto' }, { routePath: '/api/ventas' });
    expect(e).toMatchObject({ mensaje: 'boom', digest: 'd1', metodo: 'POST', ruta: '/api/ventas', rutaApp: '/api/ventas' });
    const t = textoAlerta(e);
    expect(t.subject).toBe('[Terra] Error en POST /api/ventas');
    expect(t.text).not.toContain('secreto');
  });

  it('avisa una vez por error y ruta cada 30 minutos', () => {
    const e = describirError(new Error(`x-${Math.random()}`), { method: 'GET', path: '/' });
    expect(tocaAvisar(e, 1_000)).toBe(true);
    expect(tocaAvisar(e, 1_000 + 60_000)).toBe(false);
    expect(tocaAvisar(e, 1_000 + 31 * 60_000)).toBe(true);
  });
});
