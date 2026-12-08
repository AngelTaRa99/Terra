import { describe, expect, it } from 'vitest';
import { contarEnUpstash, rateLimitByIp } from './rateLimit';

describe('rateLimitByIp (memoria)', () => {
  it('deja pasar hasta el máximo y luego bloquea', () => {
    const k = `t-${Math.random()}`;
    expect([1, 2, 3].map(() => rateLimitByIp(k, 60_000, 2))).toEqual([true, true, false]);
  });
});

describe('contarEnUpstash', () => {
  const env = { url: 'https://x.upstash.io/', token: 'tok' };

  it('sin configuración no llama a nadie', async () => {
    let llamado = false;
    const f = (async () => ((llamado = true), new Response('[]'))) as typeof fetch;
    expect(await contarEnUpstash('k', 1000, {}, f)).toBeNull();
    expect(llamado).toBe(false);
  });

  it('manda INCR y PEXPIRE a la ventana actual y devuelve el contador', async () => {
    let cuerpo: unknown;
    let url = '';
    let auth = '';
    const f = (async (u: string, init: RequestInit) => {
      url = u;
      auth = new Headers(init.headers).get('Authorization') ?? '';
      cuerpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify([{ result: 3 }, { result: 1 }]));
    }) as unknown as typeof fetch;
    expect(await contarEnUpstash('login:1.2.3.4', 60_000, env, f, 120_500)).toBe(3);
    expect(url).toBe('https://x.upstash.io/pipeline');
    expect(auth).toBe('Bearer tok');
    expect(cuerpo).toEqual([
      ['INCR', 'terra:rl:login:1.2.3.4:2'],
      ['PEXPIRE', 'terra:rl:login:1.2.3.4:2', '60000', 'NX'],
    ]);
  });

  it('si Upstash falla devuelve null (se usa el contador en memoria)', async () => {
    const roto = (async () => {
      throw new Error('red');
    }) as unknown as typeof fetch;
    const error = (async () => new Response('x', { status: 500 })) as unknown as typeof fetch;
    expect(await contarEnUpstash('k', 1000, env, roto)).toBeNull();
    expect(await contarEnUpstash('k', 1000, env, error)).toBeNull();
  });
});
