import { describe, expect, it } from 'vitest';
import { isValidTenantId, normalizeHost } from './host';

describe('normalizeHost', () => {
  it.each([
    ['alpha.terra-saas.com', 'alpha.terra-saas.com'],
    ['Alpha.Terra-SaaS.com:443', 'alpha.terra-saas.com'],
    ['alpha.terra-saas.com.', 'alpha.terra-saas.com'],
    ['localhost:3000', 'localhost'],
    ['[::1]:3000', '[::1]'],
    ['  ', null],
    [null, null],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeHost(input)).toBe(expected);
  });
});

describe('isValidTenantId', () => {
  it('acepta slugs', () => {
    expect(isValidTenantId('inmobiliaria-alpha')).toBe(true);
  });
  it.each(['', 'Alpha', '-alpha', 'a b', "x'; DROP TABLE tenants;--", 'a'.repeat(64)])(
    'rechaza %j',
    (id) => expect(isValidTenantId(id)).toBe(false)
  );
});
