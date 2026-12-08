import { describe, expect, it } from 'vitest';
import { nuevoNonce, politicaCsp } from './csp';

describe('politicaCsp', () => {
  it('scripts solo con nonce, sin objetos ni marcos ajenos', () => {
    const p = politicaCsp('abc');
    expect(p).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(p).not.toContain('unsafe-eval');
    expect(p).toContain("object-src 'none'");
    expect(p).toContain("frame-ancestors 'self'");
    expect(p).toContain("connect-src 'self';");
  });

  it('permite el tiempo real de Supabase solo de su host', () => {
    const p = politicaCsp('n', { supabaseUrl: 'https://abcd.supabase.co' });
    expect(p).toContain("connect-src 'self' https://abcd.supabase.co wss://abcd.supabase.co");
    expect(politicaCsp('n', { supabaseUrl: 'no es url' })).toContain("connect-src 'self';");
  });

  it('nonce distinto en cada petición', () => {
    expect(nuevoNonce()).not.toBe(nuevoNonce());
    expect(nuevoNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});
