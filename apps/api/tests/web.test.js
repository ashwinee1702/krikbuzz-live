import { describe, expect, it } from 'vitest';
import { proxy, readSession, signIn } from '../../web/src/lib/session.js';
import { nextOver, predictionState, settleKey } from '../../web/src/lib/view.js';

const token = (exp) => `a.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.c`;
const req = (origin) => new Request('http://web/x', { method: 'POST', headers: { host: 'web', origin }, body: '{}' });
const jar = (value) => ({ get: () => value && { value }, set() {}, delete() {} });
const ball = { round: 1, innings: 1, over: 3, ball: 6, isLegal: true, inningsEnded: false, seq: 9 };

describe('web session', () => {
  it('rejects expired or malformed cookies', () => {
    expect(readSession('nonsense')).toBeNull();
    expect(readSession(JSON.stringify({ token: token(1) }))).toBeNull();
    expect(readSession(JSON.stringify({ token: token(4e9), user: { name: 'n' } })).user.name).toBe('n');
  });
  it('refuses cross-site, anonymous and unlisted proxy requests', async () => {
    expect((await signIn(req('http://evil'), jar())).status).toBe(403);
    expect((await proxy(req('http://evil'), jar(), ['demo', 'chat'])).status).toBe(403);
    expect((await proxy(req('http://web'), jar(), ['demo', 'chat'])).status).toBe(401);
    expect((await proxy(req('http://web'), jar(), ['demo', 'secrets'])).status).toBe(404);
  });
});

describe('view logic', () => {
  it('works out the open over, lock state and settlement trigger', () => {
    expect(nextOver(ball)).toEqual({ innings: 1, over: 4 });
    expect(nextOver({ ...ball, over: 19 })).toBeNull();
    expect(nextOver({ ...ball, inningsEnded: true })).toEqual({ innings: 2, over: 0 });
    const p = { status: 'PENDING', innings: 1, over: 4 };
    expect([predictionState(p, ball), predictionState(p, { ...ball, over: 4 }), predictionState({ ...p, status: 'WON' }, ball)]).toEqual(['open', 'locked', 'settled']);
    expect(settleKey([ball, { ...ball, ball: 1, seq: 10 }])).toBe(9);
  });
});
