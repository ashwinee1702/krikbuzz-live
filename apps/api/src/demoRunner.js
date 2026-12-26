import pg from 'pg';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { simulator } from './lib/status.js';
import { appendNextDelivery } from './services/ball.service.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from './services/match.service.js';

/**
 * Drives an always-live match forever. Every API instance starts a runner, but only the one
 * holding a PostgreSQL session advisory lock (on its own connection) generates deliveries.
 * The others retry, and take over when that connection closes.
 */
export function startDemoRunner({ matchId = DEMO_MATCH_ID, tickMs = env.DEMO_TICK_MS, retryMs = 500 } = {}) {
  let stopped = false;
  let timer;
  let lock = null; // connection that holds the advisory lock
  let running = Promise.resolve();

  const release = async () => {
    const client = lock;
    lock = null;
    await client?.end().catch(() => {});
  };

  const acquire = async () => {
    const client = new pg.Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 2000, query_timeout: 2000 });
    client.on('error', (err) => {
      logger.error({ err }, 'simulator lock connection lost');
      if (lock === client) lock = null;
    });
    try {
      await client.connect();
      const { rows } = await client.query(
        "SELECT pg_try_advisory_lock(hashtext('krikbuzz:simulator'), hashtext($1)) AS ok", [matchId]);
      if (rows[0].ok) lock = client;
      else await client.end();
    } catch (err) {
      await client.end().catch(() => {});
      throw err;
    }
  };

  const tick = async () => {
    const started = Date.now();
    let delay = retryMs;
    try {
      if (!lock) await acquire();
      simulator.state = lock ? 'leader' : 'standby';
      if (lock && !stopped) {
        await lock.query('SELECT 1'); // never produce without a live lock
        if (matchId === DEMO_MATCH_ID) await ensureDemoMatch();
        await appendNextDelivery(matchId);
        delay = Math.max(0, tickMs - (Date.now() - started));
      }
    } catch (err) {
      logger.error({ err }, 'simulator tick failed');
      simulator.state = 'error';
      await release();
    }
    if (!stopped) timer = setTimeout(() => { running = tick(); }, delay);
  };
  running = tick();

  return {
    isLeader: () => lock !== null,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
      await release();
    },
  };
}
