import {
  diagnosticTopic,
  orgTopic,
  topicKind,
  type RealtimeChannelLike,
  type RealtimeClientLike,
  type RealtimeEvent,
  type RealtimeHandler,
} from './types';

export const DIAGNOSTIC_EVENTS = [
  'phase_changed',
  'logbook_closed',
  'checklist_updated',
  'cat_validated',
  'bhe_validated',
  'ivoh_validated',
  'report_emitted',
  'lab_results',
] as const;

export const ORG_EVENTS = ['kanban_refresh'] as const;
export const USER_EVENTS = ['notification'] as const;
export const INACTIVITY_MS = 10 * 60 * 1000;
export const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000] as const;

interface HandlerEntry {
  events: readonly string[];
  handler: RealtimeHandler;
}

interface TopicEntry {
  topic: string;
  kind: 'diagnostic' | 'org' | 'user' | 'unknown';
  refs: number;
  handlers: Set<HandlerEntry>;
  channel: RealtimeChannelLike | null;
  attempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
}

export interface RealtimeManagerOptions {
  client: RealtimeClientLike;
  userId?: string | null;
  /** Estado inicial de red; por defecto el del navegador (nunca asumir online). */
  online?: boolean;
}

/**
 * Gestor de suscripciones Realtime (ADR-021).
 *
 * - Un canal por topic con N listeners (ref-count); se cierra al llegar a 0.
 * - Canales privados; `setAuth` lo controla el provider.
 * - Offline: no crea canales; al volver online reintenta con backoff.
 * - Inactividad global 10 min para diagnostic/org; `user` permanece.
 * - Sólo entrega eventos (no escribe estado ni Dexie).
 */
export class RealtimeManager {
  private readonly client: RealtimeClientLike;
  private readonly userId: string | null;
  private readonly entries = new Map<string, TopicEntry>();
  private online: boolean;
  private ready = false;
  private destroyed = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleClosed = false;

  constructor(options: RealtimeManagerOptions) {
    this.client = options.client;
    this.userId = options.userId ?? null;
    this.online =
      options.online ??
      (typeof navigator === 'undefined' ? true : navigator.onLine);
    this.armIdleTimer();
  }

  isOnline(): boolean {
    return this.online;
  }

  hasTopic(topic: string): boolean {
    return this.entries.has(topic);
  }

  subscribe(topic: string, events: readonly string[], handler: RealtimeHandler): () => void {
    if (this.destroyed) return () => {};
    let entry = this.entries.get(topic);
    if (!entry) {
      entry = {
        topic,
        kind: topicKind(topic),
        refs: 0,
        handlers: new Set(),
        channel: null,
        attempts: 0,
        reconnectTimer: null,
      };
      this.entries.set(topic, entry);
    }
    const handlerEntry: HandlerEntry = { events, handler };
    entry.handlers.add(handlerEntry);
    entry.refs += 1;
    this.markActivity(entry);
    this.ensureChannel(entry);
    return () => {
      const current = this.entries.get(topic);
      if (!current || !current.handlers.has(handlerEntry)) return;
      current.handlers.delete(handlerEntry);
      current.refs = Math.max(0, current.refs - 1);
      if (current.refs === 0) this.closeTopic(current);
    };
  }

  setOnline(online: boolean): void {
    if (this.destroyed || this.online === online) return;
    this.online = online;
    if (!online) {
      for (const entry of this.entries.values()) this.closeChannel(entry);
      return;
    }
    if (!this.ready) return;
    for (const entry of this.entries.values()) {
      if (entry.refs > 0) this.ensureChannel(entry);
    }
  }

  setReady(ready: boolean): void {
    if (this.destroyed || this.ready === ready) return;
    this.ready = ready;
    if (!ready) {
      for (const entry of this.entries.values()) this.closeChannel(entry);
      return;
    }
    if (!this.online) return;
    for (const entry of this.entries.values()) {
      if (entry.refs > 0) this.ensureChannel(entry);
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    for (const entry of this.entries.values()) {
      if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
      this.closeChannel(entry);
    }
    this.entries.clear();
  }

  private armIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      this.idleClosed = true;
      for (const entry of this.entries.values()) {
        if (entry.kind === 'diagnostic' || entry.kind === 'org') this.closeChannel(entry);
      }
    }, INACTIVITY_MS);
  }

  private markActivity(entry: TopicEntry): void {
    if (entry.kind !== 'diagnostic' && entry.kind !== 'org') return;
    if (this.destroyed) return;
    if (this.idleClosed) {
      this.idleClosed = false;
      if (this.online && this.ready && entry.refs > 0) this.ensureChannel(entry);
    }
    this.armIdleTimer();
  }

  private ensureChannel(entry: TopicEntry): void {
    if (!this.ready || !this.online || this.destroyed || entry.channel || entry.refs === 0) return;
    if (entry.kind === 'unknown') return;
    const channel = this.client.channel(entry.topic, { config: { private: true } });
    const dispatch = (event: string, payload: unknown) => {
      if (this.destroyed) return;
      this.markActivity(entry);
      const realtimeEvent: RealtimeEvent = { topic: entry.topic, event, payload };
      for (const item of entry.handlers) {
        if (item.events.includes(event) || item.events.includes('*')) item.handler(realtimeEvent);
      }
    };

    const events =
      entry.kind === 'diagnostic'
        ? DIAGNOSTIC_EVENTS
        : entry.kind === 'org'
          ? ORG_EVENTS
          : USER_EVENTS;
    for (const event of events) {
      channel.on('broadcast', { event }, (payload) => dispatch(event, payload));
    }
    if (entry.kind === 'user' && this.userId) {
      channel.on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${this.userId}`,
        },
        (payload) => dispatch('notification', payload),
      );
    }

    entry.channel = channel;
    channel.subscribe((status) => {
      if (this.destroyed || entry.channel !== channel) return;
      if (status === 'SUBSCRIBED') {
        entry.attempts = 0;
        return;
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.scheduleReconnect(entry);
      }
    });
  }

  private scheduleReconnect(entry: TopicEntry): void {
    if (!this.online || this.destroyed || entry.refs === 0 || entry.reconnectTimer) return;
    const delay = BACKOFF_MS[Math.min(entry.attempts, BACKOFF_MS.length - 1)];
    entry.attempts += 1;
    entry.reconnectTimer = setTimeout(() => {
      entry.reconnectTimer = null;
      if (!this.online || this.destroyed) return;
      this.closeChannel(entry);
      this.ensureChannel(entry);
    }, delay);
  }

  private closeTopic(entry: TopicEntry): void {
    if (entry.reconnectTimer) {
      clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    this.closeChannel(entry);
    this.entries.delete(entry.topic);
  }

  private closeChannel(entry: TopicEntry): void {
    const channel = entry.channel;
    if (!channel) return;
    entry.channel = null;
    try {
      void this.client.removeChannel(channel);
    } catch {
      /* el canal pudo cerrarse ya; no romper la UI */
    }
  }
}

export function topicForDiagnostic(id: string): string {
  return diagnosticTopic(id);
}

export function topicForOrg(id: string): string {
  return orgTopic(id);
}

export function topicForUser(id: string): string {
  return `user:${id}`;
}
