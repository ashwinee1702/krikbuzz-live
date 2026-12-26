import { randomUUID } from 'node:crypto';

// Atomic fixed window: count, set expiry on first hit, return remaining ttl.
export const HIT_SCRIPT = `local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('PTTL', KEYS[1])}`;

export const UNDO_SCRIPT = `if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then redis.call('DECR', KEYS[1]) end
return 0`;

/** Optional shared layer. Every operation degrades to a no-op/null when Redis is unavailable. */
export function createRedisLayer({ url, loadClient, prefix = 'krikbuzz', timeoutMs = 500, log = () => {} }) {
  const origin = randomUUID();
  const listeners = new Set();
  const seen = new Set();
  const channel = `${prefix}:events`;
  let client = null;
  let subscriber = null;

  const bounded = (promise) => {
    let timer;
    const timeout = new Promise((_r, reject) => { timer = setTimeout(() => reject(new Error('redis timeout')), timeoutMs); });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  };

  function receive(raw) {
    try {
      const { from, id, type, payload } = JSON.parse(raw);
      if (from === origin || seen.has(id)) return; // own echo or redelivery
      seen.add(id);
      if (seen.size > 1000) seen.delete(seen.values().next().value);
      for (const fn of listeners) fn(type, payload);
    } catch {
      log('redis message rejected');
    }
  }

  return {
    async start() {
      if (!url) return;
      try {
        const createClient = await loadClient();
        const options = { url, disableOfflineQueue: true, socket: { connectTimeout: 3000, reconnectStrategy: (n) => Math.min(100 * 2 ** n, 5000) } };
        client = createClient(options);
        subscriber = client.duplicate();
        for (const [name, c] of [['commands', client], ['subscriber', subscriber]]) {
          c.on('error', (err) => log(`redis ${name} error ${err.code ?? err.name}`));
          c.on('reconnecting', () => log(`redis ${name} reconnecting`));
          c.on('ready', () => log(`redis ${name} ready`));
        }
        // not awaited: startup must not depend on Redis. node-redis resubscribes after reconnects.
        client.connect().catch(() => log('redis connect failed'));
        subscriber.connect().then(() => subscriber.subscribe(channel, receive)).catch(() => log('redis subscribe failed'));
      } catch (err) {
        log(`redis unavailable ${err.code ?? err.name}`);
      }
    },
    status: () => (!url ? 'disabled' : client?.isReady && subscriber?.isReady ? 'up' : 'down'),
    async publish(type, payload) {
      if (!client?.isReady) return false;
      try {
        await bounded(client.publish(channel, JSON.stringify({ from: origin, id: randomUUID(), type, payload })));
        return true;
      } catch {
        log(`redis publish failed type=${type}`); // never log the payload
        return false;
      }
    },
    async hit(key, windowMs) {
      if (!client?.isReady) return null;
      try {
        const [count, ttl] = await bounded(client.eval(HIT_SCRIPT, { keys: [`${prefix}:rl:${key}`], arguments: [String(windowMs)] }));
        return { count: Number(count), ttl: Number(ttl) };
      } catch {
        log('redis rate limit unavailable');
        return null;
      }
    },
    async undo(key) {
      if (!client?.isReady) return;
      await bounded(client.eval(UNDO_SCRIPT, { keys: [`${prefix}:rl:${key}`], arguments: [] })).catch(() => log('redis rate limit unavailable'));
    },
    onRemote: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    async close() {
      await Promise.allSettled([client, subscriber].map((c) => c?.disconnect()));
    },
  };
}

/** express-rate-limit store. A local count runs alongside, so an outage never resets a user's allowance. */
export function createSharedStore(redis, name) {
  const local = new Map();
  let windowMs = 60_000;
  return {
    init: (options) => { windowMs = options.windowMs; },
    async increment(key) {
      const now = Date.now();
      let entry = local.get(key);
      if (!entry || entry.reset <= now) local.set(key, (entry = { count: 0, reset: now + windowMs }));
      entry.count++;
      if (local.size > 10_000) for (const [k, v] of local) if (v.reset <= now) local.delete(k);
      const shared = await redis.hit(`${name}:${key}`, windowMs);
      return {
        totalHits: Math.max(entry.count, shared?.count ?? 0),
        resetTime: new Date(shared ? now + shared.ttl : entry.reset),
      };
    },
    async decrement(key) {
      const e = local.get(key);
      if (e) e.count--;
      await redis.undo?.(`${name}:${key}`);
    },
    resetKey: (key) => { local.delete(key); },
  };
}

/** Server-wide allowance. fallback: 'deny' or 'local' when a configured Redis cannot answer. */
export function createSharedBudget({ redis, local, limit, fallback, name = 'ai-public', log = () => {} }) {
  return async () => {
    if (redis.status() === 'disabled') return local();
    const shared = await redis.hit(name, 60_000);
    const allowed = shared ? shared.count <= limit : fallback === 'local' && local();
    if (!allowed) log(`ai budget denied source=${shared ? 'redis' : 'fallback'}`);
    return allowed;
  };
}
