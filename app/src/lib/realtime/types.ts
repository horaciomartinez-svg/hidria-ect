/**
 * Contrato mínimo del cliente Realtime para poder inyectar un fake en pruebas.
 * El proveedor real usa `supabase.channel` / `supabase.removeChannel` / `supabase.realtime.setAuth`.
 */

export interface RealtimeChannelLike {
  on(
    type: string,
    filter: Record<string, unknown>,
    callback: (payload: unknown) => void,
  ): RealtimeChannelLike;
  subscribe(callback?: (status: string, error?: Error) => void): RealtimeChannelLike;
}

export interface RealtimeClientLike {
  channel(name: string, options?: { config?: { private?: boolean } }): RealtimeChannelLike;
  removeChannel(channel: RealtimeChannelLike): unknown;
  setAuth(token?: string | null): unknown;
}

export type RealtimeHandler = (event: RealtimeEvent) => void;

export interface RealtimeEvent {
  topic: string;
  event: string;
  payload: unknown;
}

export interface SubscriptionOptions {
  events: readonly string[];
  handler: RealtimeHandler;
}

export function diagnosticTopic(diagnosticId: string): string {
  return `diagnostic:${diagnosticId}`;
}

export function orgTopic(organizationId: string): string {
  return `org:${organizationId}`;
}

export function userTopic(userId: string): string {
  return `user:${userId}`;
}

export function topicKind(topic: string): 'diagnostic' | 'org' | 'user' | 'unknown' {
  if (topic.startsWith('diagnostic:')) return 'diagnostic';
  if (topic.startsWith('org:')) return 'org';
  if (topic.startsWith('user:')) return 'user';
  return 'unknown';
}
