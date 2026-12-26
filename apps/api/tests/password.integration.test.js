// Real PostgreSQL: password change, operator recovery and session invalidation.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from './helpers/server.js';

const RUN = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!RUN)('passwords (real PostgreSQL)', () => {
  let srv, prisma, setPassword;
  const email = `pw-${Date.now()}@example.com`;
  const post = (path, body, token) => srv.request('POST', `/api/auth/${path}`, { body, token });
  const whoami = (token) => srv.request('GET', '/api/me/stats', { token });
  const login = (password) => post('login', { email, password });

  beforeAll(async () => {
    ({ prisma } = await import('../src/lib/prisma.js'));
    ({ setPassword } = await import('../src/services/password.service.js'));
    srv = await startServer();
    await post('signup', { email, name: 'Pass Word', password: 'first-password' });
  });
  afterAll(async () => {
    await srv?.close();
    await prisma.user.deleteMany({ where: { email } });
  });

  it('rejects a wrong current password, a weak or unchanged one, and anonymous callers', async () => {
    const { token } = (await login('first-password')).json;
    const wrong = await post('password', { currentPassword: 'nope-nope', newPassword: 'second-password' }, token);
    expect([wrong.status, wrong.json.error.code]).toEqual([400, 'WRONG_PASSWORD']);
    expect((await post('password', { currentPassword: 'first-password', newPassword: 'short' }, token)).status).toBe(400);
    expect((await post('password', { currentPassword: 'first-password', newPassword: 'first-password' }, token)).status).toBe(400);
    expect((await post('password', { currentPassword: 'first-password', newPassword: 'second-password' })).status).toBe(401);
    expect((await whoami(token)).status).toBe(200);
  });
  it('changes the password, ends other sessions and keeps the caller signed in', async () => {
    const mine = (await login('first-password')).json.token;
    const other = (await login('first-password')).json.token;
    const r = await post('password', { currentPassword: 'first-password', newPassword: 'second-password' }, mine);
    expect(r.status).toBe(200);
    expect((await whoami(r.json.token)).status).toBe(200);
    expect((await whoami(mine)).status).toBe(401);
    expect((await whoami(other)).status).toBe(401);
    expect((await login('first-password')).status).toBe(401);
    expect((await login('second-password')).status).toBe(200);
  });
  it('operator recovery sets a new password and ends sessions', async () => {
    const before = (await login('second-password')).json.token;
    await setPassword(` ${email.toUpperCase()} `, 'recovered-password');
    expect((await whoami(before)).status).toBe(401);
    expect((await login('recovered-password')).status).toBe(200);
    await expect(setPassword('nobody@example.com', 'whatever-password')).rejects.toThrow('No account');
  });
});
