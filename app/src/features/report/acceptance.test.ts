import { describe, expect, it } from 'vitest';
import { acceptanceComplete } from './types';

const ITEMS = [
  { check_code: 'portada_firmas', label: 'Portada', orden: 1 },
  { check_code: 'anexos', label: 'Anexos', orden: 2 },
] as const;

describe('U4 checklist de aceptación TdR', () => {
  it('exige todos los criterios', () => {
    expect(acceptanceComplete([], [])).toBe(false);
    expect(acceptanceComplete([...ITEMS], [])).toBe(false);
    expect(acceptanceComplete([...ITEMS], [{ check_code: 'portada_firmas', label: 'Portada', checked_by: 'u', checked_at: '', note: null }])).toBe(false);
  });

  it('completa con todos los códigos', () => {
    expect(acceptanceComplete([...ITEMS], [
      { check_code: 'portada_firmas', label: 'Portada', checked_by: 'u', checked_at: '', note: null },
      { check_code: 'anexos', label: 'Anexos', checked_by: 'u', checked_at: '', note: null },
    ])).toBe(true);
  });
});
