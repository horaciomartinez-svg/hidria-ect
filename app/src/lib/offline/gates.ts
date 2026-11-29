/**
 * P2-03 — gates metodológicos **no encolables**.
 *
 * Regla dura (`docs/04` §6.4; TEAM.md §4/§5): ninguna validación/gate EF-01…EF-07,
 * EF-10, EF-12, R1–R4 ni firma de custodia se ejecuta ni se encola sin conexión.
 */

export const OFFLINE_BLOCKED_OPERATIONS = [
  'EF-01 advance-phase',
  'EF-02 logbook/close',
  'EF-03 checklist/transition',
  'EF-04 cat/submit',
  'EF-04 cat/validate-r2',
  'EF-05 balances/validate-r3',
  'EF-06 ivoh/validate-r4',
  'EF-07 emit-report',
  'EF-10 samples/dictamen',
  'EF-12 reprogram-milestone',
  'R1 checklist',
  'R2 cat',
  'R3 bhe',
  'R4 ivoh',
  'custody/sign',
] as const;

export type OfflineBlockedOperation = typeof OFFLINE_BLOCKED_OPERATIONS[number];

export interface GateDecision {
  readonly allowed: boolean;
  readonly reason?: 'offline_gate';
}

/** `true` si la operación es un gate y no hay conexión. */
export function gateBlockedOffline(
  operation: string,
  online: boolean,
): GateDecision {
  if (online) return { allowed: true };
  const match = OFFLINE_BLOCKED_OPERATIONS.some((blocked) =>
    operation.toLowerCase().includes(blocked.toLowerCase())
  );
  return match
    ? { allowed: false, reason: 'offline_gate' }
    : { allowed: true };
}

/** Los gates nunca se encolan: helper explícito para la cola/UI. */
export function canEnqueueOffline(operation: string): boolean {
  return !OFFLINE_BLOCKED_OPERATIONS.some((blocked) =>
    operation.toLowerCase().includes(blocked.toLowerCase())
  );
}
