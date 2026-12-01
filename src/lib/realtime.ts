import 'server-only';
import { EventEmitter } from 'node:events';
import pg from 'pg';
import { query } from './db';

// In-process fan-out, fed by Postgres LISTEN/NOTIFY so multiple app instances stay in sync.
type G = { __rt?: { bus: EventEmitter; listening: Promise<void> | null; presence: Map<string, number> } };
const g = globalThis as unknown as G;
function rt() {
  if (!g.__rt) {
    const bus = new EventEmitter();
    bus.setMaxListeners(0);
    g.__rt = { bus, listening: null, presence: new Map() };
  }
  return g.__rt;
}

const CHANNEL = 'game_events';

export async function ensureListener() {
  const r = rt();
  if (!r.listening) {
    r.listening = (async () => {
      const client = new pg.Client({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      });
      client.on('notification', (n) => {
        try {
          const msg = JSON.parse(n.payload || '{}');
          if (msg.gameId) r.bus.emit(`game:${msg.gameId}`, msg);
        } catch {}
      });
      client.on('error', (e) => { console.error('[realtime] listener error', e); r.listening = null; });
      client.on('end', () => { r.listening = null; });
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
    })().catch((e) => { r.listening = null; throw e; });
  }
  return r.listening;
}

export async function publish(gameId: string, type: string, extra: Record<string, unknown> = {}) {
  await query('SELECT pg_notify($1, $2)', [CHANNEL, JSON.stringify({ gameId, type, ...extra })]);
}

export function subscribe(gameId: string, fn: (msg: any) => void) {
  const r = rt();
  r.bus.on(`game:${gameId}`, fn);
  return () => r.bus.off(`game:${gameId}`, fn);
}

const key = (gameId: string, userId: number) => `${gameId}:${userId}`;
export function addPresence(gameId: string, userId: number) {
  const p = rt().presence;
  p.set(key(gameId, userId), (p.get(key(gameId, userId)) || 0) + 1);
}
export function removePresence(gameId: string, userId: number) {
  const p = rt().presence;
  const n = (p.get(key(gameId, userId)) || 1) - 1;
  if (n <= 0) p.delete(key(gameId, userId)); else p.set(key(gameId, userId), n);
}
export const isPresent = (gameId: string, userId: number) => (rt().presence.get(key(gameId, userId)) || 0) > 0;
