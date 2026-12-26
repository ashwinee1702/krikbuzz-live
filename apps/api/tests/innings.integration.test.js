// Real PostgreSQL: routes with a second path parameter must receive it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from './helpers/server.js';

const RUN = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!RUN)('innings routes (real PostgreSQL)', () => {
  let srv, prisma;
  const id = `innings-${Date.now()}`;

  beforeAll(async () => {
    ({ prisma } = await import('../src/lib/prisma.js'));
    const { appendNextDelivery } = await import('../src/services/ball.service.js');
    await prisma.match.create({ data: { id, name: 'Innings routes', status: 'LIVE', currentInnings: 1, oversPerInnings: 1 } });
    // Two dot-ball overs' worth of singles: innings 1 has runs of 1, innings 2 has runs of 4.
    for (let i = 0; i < 6; i++) await appendNextDelivery(id, { outcome: { kind: 'legal', runsOffBat: 1 } });
    await appendNextDelivery(id, { outcome: { kind: 'legal', runsOffBat: 4 } });
    srv = await startServer();
  });
  afterAll(async () => {
    await srv?.close();
    await prisma.match.delete({ where: { id } });
  });

  it('returns the requested innings, not always the first', async () => {
    const second = await srv.request('GET', `/api/matches/${id}/innings/2`);
    expect(second.json.balls.map((b) => b.runsOffBat)).toEqual([4]);
    expect((await srv.request('GET', `/api/matches/${id}/innings/1`)).json.balls).toHaveLength(6);
    expect((await srv.request('GET', `/api/matches/${id}/innings/9`)).status).toBe(404);
  });
  it('summarises the requested innings and rejects a bad number', async () => {
    const r = await srv.request('GET', `/api/matches/${id}/innings/2/summary`);
    expect(r.status).toBe(200);
    expect(r.json.score).toBe('4/0');
    expect((await srv.request('GET', `/api/matches/${id}/innings/abc/summary`)).status).toBe(400);
  });
});
