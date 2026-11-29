import { describe, expect, it } from 'vitest';
import { mergeLww, type FieldMap } from './lww';
import { canEnqueueOffline, gateBlockedOffline } from './gates';

describe('mergeLww por campo (P2-03)', () => {
  it('gana el timestamp mayor por campo, sin pisar campos del servidor más nuevos', () => {
    const local: FieldMap = {
      a: { value: 'local-a', updatedAt: 200 },
      b: { value: 'local-b', updatedAt: 100 },
    };
    const server: FieldMap = {
      a: { value: 'server-a', updatedAt: 100 },
      b: { value: 'server-b', updatedAt: 300 },
      c: { value: 'server-c', updatedAt: 50 },
    };
    const result = mergeLww(local, server);
    expect(result.merged.a.value).toBe('local-a');
    expect(result.merged.b.value).toBe('server-b');
    expect(result.merged.c.value).toBe('server-c');
    expect(result.conflicts).toEqual(['a']);
  });

  it('empate: gana local determinista y marca conflicto si difiere', () => {
    const result = mergeLww(
      { a: { value: 'l', updatedAt: 10 } },
      { a: { value: 's', updatedAt: 10 } },
    );
    expect(result.merged.a.value).toBe('l');
    expect(result.conflicts).toEqual(['a']);
    const same = mergeLww(
      { a: { value: 'x', updatedAt: 10 } },
      { a: { value: 'x', updatedAt: 10 } },
    );
    expect(same.conflicts).toEqual([]);
  });

  it('campo sólo local se conserva', () => {
    const result = mergeLww(
      { nuevo: { value: 1, updatedAt: 1 } },
      {},
    );
    expect(result.merged.nuevo).toEqual({ value: 1, updatedAt: 1 });
  });
});

describe('gates no encolables offline (P2-03)', () => {
  it('bloquea gates EF/R y custodia sin conexión', () => {
    for (const operation of [
      'EF-01 advance-phase',
      'EF-04 cat/validate-r2',
      'EF-05 balances/validate-r3',
      'EF-07 emit-report',
      'EF-10 samples/dictamen',
      'EF-12 reprogram-milestone',
      'custody/sign',
    ]) {
      expect(gateBlockedOffline(operation, false)).toEqual({
        allowed: false,
        reason: 'offline_gate',
      });
      expect(canEnqueueOffline(operation)).toBe(false);
    }
  });

  it('permite captura no-gate offline y permite gates online', () => {
    expect(gateBlockedOffline('cat/answer', false).allowed).toBe(true);
    expect(canEnqueueOffline('cat_answer')).toBe(true);
    expect(gateBlockedOffline('EF-01 advance-phase', true).allowed).toBe(true);
  });
});
