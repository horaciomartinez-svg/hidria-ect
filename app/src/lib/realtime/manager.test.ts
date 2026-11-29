import { describe, expect, it, vi } from 'vitest';
import { RealtimeManager, INACTIVITY_MS } from './manager';
import { mergeNotifications, type NotificationRow } from './notifications';
import { diagnosticTopicForSample } from './topics';
import { diagnosticTopic } from './types';
import type { RealtimeChannelLike, RealtimeClientLike } from './types';

function makeFakeClient() {
  type FakeChannel = {
    topic: string;
    options?: { config?: { private?: boolean } };
    handlers: Array<{ type: string; filter: Record<string, unknown>; callback: (payload: unknown) => void }>;
    statusCallback?: (status: string) => void;
    removed: boolean;
  };
  const channels: FakeChannel[] = [];
  const channelTopics = new Map<RealtimeChannelLike, FakeChannel>();

  const client: RealtimeClientLike = {
    channel(topic, options) {
      const entry: FakeChannel = {
        topic,
        options,
        handlers: [],
        statusCallback: undefined,
        removed: false,
      };
      channels.push(entry);
      const channel: RealtimeChannelLike = {
        on(type, filter, callback) {
          entry.handlers.push({ type, filter, callback });
          return channel;
        },
        subscribe(callback) {
          entry.statusCallback = callback;
          return channel;
        },
      };
      channelTopics.set(channel, entry);
      return channel;
    },
    removeChannel(channel) {
      const entry = channelTopics.get(channel);
      if (entry) entry.removed = true;
      return Promise.resolve();
    },
    setAuth: vi.fn(),
  };
  return { client, channels };
}

describe('RealtimeManager', () => {
  it('no abre canales hasta que auth/online estén listos (B2)', () => {
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1', online: true });
    manager.subscribe('diagnostic:d1', ['phase_changed'], () => {});
    expect(channels).toHaveLength(0);
    manager.setReady(true);
    expect(channels).toHaveLength(1);
    manager.destroy();
  });

  it('comparte un canal por topic y lo cierra al llegar a 0 (ref-count)', () => {
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1' });
    manager.setReady(true);
    const a = manager.subscribe('diagnostic:d1', ['phase_changed'], () => {});
    const b = manager.subscribe('diagnostic:d1', ['phase_changed'], () => {});
    expect(channels).toHaveLength(1);
    expect(channels[0].options?.config?.private).toBe(true);
    a();
    expect(channels[0].removed).toBe(false);
    b();
    expect(channels[0].removed).toBe(true);
    manager.destroy();
  });

  it('no se suscribe offline y lo hace al volver online', () => {
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1' });
    manager.setReady(true);
    manager.setOnline(false);
    manager.subscribe('org:o1', ['kanban_refresh'], () => {});
    expect(channels).toHaveLength(0);
    manager.setOnline(true);
    expect(channels).toHaveLength(1);
    manager.destroy();
  });

  it('cierra diagnostic/org por inactividad y conserva user', () => {
    vi.useFakeTimers();
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1' });
    manager.setReady(true);
    manager.subscribe('diagnostic:d1', ['phase_changed'], () => {});
    manager.subscribe('org:o1', ['kanban_refresh'], () => {});
    manager.subscribe('user:u1', ['notification'], () => {});
    expect(channels).toHaveLength(3);
    vi.advanceTimersByTime(INACTIVITY_MS + 1);
    expect(channels.find((entry) => entry.topic === 'diagnostic:d1')?.removed).toBe(true);
    expect(channels.find((entry) => entry.topic === 'org:o1')?.removed).toBe(true);
    expect(channels.find((entry) => entry.topic === 'user:u1')?.removed).toBe(false);
    manager.destroy();
    vi.useRealTimers();
  });

  it('reintenta con backoff 1s y 2s tras error de canal', () => {
    vi.useFakeTimers();
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1' });
    manager.setReady(true);
    manager.subscribe('diagnostic:d1', ['phase_changed'], () => {});
    expect(channels).toHaveLength(1);
    channels[0].statusCallback?.('CHANNEL_ERROR');
    vi.advanceTimersByTime(1000);
    expect(channels.length).toBeGreaterThanOrEqual(2);
    const failed = channels[channels.length - 1];
    failed.statusCallback?.('CHANNEL_ERROR');
    vi.advanceTimersByTime(2000);
    expect(channels.length).toBeGreaterThanOrEqual(3);
    manager.destroy();
    vi.useRealTimers();
  });

  it('filtra eventos y entrega payload sólo a los handlers suscritos', () => {
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1' });
    manager.setReady(true);
    const received: string[] = [];
    manager.subscribe('diagnostic:d1', ['phase_changed'], (event) => received.push(event.event));
    const handler = channels[0].handlers.find((item) => item.filter.event === 'phase_changed');
    handler?.callback({ fase_actual: 2 });
    expect(received).toEqual(['phase_changed']);
    manager.destroy();
  });

  it('usa postgres_changes filtrado por user_id y canal privado', () => {
    const { client, channels } = makeFakeClient();
    const manager = new RealtimeManager({ client, userId: 'u1' });
    manager.setReady(true);
    manager.subscribe('user:u1', ['notification'], () => {});
    const change = channels[0].handlers.find((item) => item.type === 'postgres_changes');
    expect(change?.filter).toMatchObject({
      event: 'INSERT',
      table: 'notifications',
      filter: 'user_id=eq.u1',
    });
    expect(channels[0].options?.config?.private).toBe(true);
    manager.destroy();
  });
});

describe('topics', () => {
  it('usa diagnostic_id de la muestra, no el sampleId (B1/B4)', () => {
    expect(diagnosticTopicForSample({ diagnostic_id: 'diag-1' })).toBe(diagnosticTopic('diag-1'));
    expect(diagnosticTopicForSample(null)).toBeNull();
  });
});

describe('notifications dedupe', () => {
  it('deduplica por id entre broadcast y postgres_changes', () => {
    const base = {
      kind: 'hito',
      payload: {},
      read_at: null,
      created_at: '2026-11-29T10:00:00Z',
    };
    const previous: NotificationRow[] = [{ ...base, id: 1 }];
    const incoming: NotificationRow[] = [{ ...base, id: 1 }, { ...base, id: 2 }];
    expect(mergeNotifications(previous, incoming)).toHaveLength(2);
  });
});
