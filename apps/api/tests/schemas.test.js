// DB-free unit tests: validation schemas and shared helpers.
import { describe, expect, it } from 'vitest';
import {
  bucketForRuns,
  PREDICTION_BUCKETS,
  chatSchema,
  inningsNumberOf,
  loginSchema,
  predictionSchema,
  scorePrediction,
  signupSchema,
  splitInningsNumber,
} from '@krikbuzz/shared';

const validSignup = { email: 'Fan@Example.com ', password: 'securepassword', name: '  Cricket   Fan ' };

describe('signupSchema', () => {
  it('normalises email and name', () => {
    const r = signupSchema.parse(validSignup);
    expect(r).toEqual({ email: 'fan@example.com', password: 'securepassword', name: 'Cricket Fan' });
  });

  it('rejects a role field (mass assignment)', () => {
    expect(signupSchema.safeParse({ ...validSignup, role: 'ADMIN' }).success).toBe(false);
  });

  it('rejects unknown fields such as id', () => {
    expect(signupSchema.safeParse({ ...validSignup, id: 'x' }).success).toBe(false);
  });

  it('rejects bad email, short password and unsafe names', () => {
    expect(signupSchema.safeParse({ ...validSignup, email: 'nope' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, password: 'short' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, name: '<script>alert(1)</script>' }).success).toBe(false);
    expect(signupSchema.safeParse({ ...validSignup, name: '   ' }).success).toBe(false);
  });

  it('rejects passwords longer than bcrypt can use', () => {
    expect(signupSchema.safeParse({ ...validSignup, password: 'a'.repeat(73) }).success).toBe(false);
  });
});

describe('loginSchema / predictionSchema / chatSchema', () => {
  it('login requires email and password and rejects extras', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'a@b.co' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x', role: 'ADMIN' }).success).toBe(false);
  });

  it('prediction accepts exactly the three bucket strings', () => {
    expect(PREDICTION_BUCKETS).toEqual(['0-5', '6-10', '11+']);
    for (const bucket of PREDICTION_BUCKETS) {
      expect(predictionSchema.parse({ innings: 1, over: 3, bucket }).bucket).toBe(bucket);
    }
    for (const bucket of ['LOW', 'MEDIUM', 'HIGH', 'EXTREME', '11', '6-9', ' 0-5', '']) {
      expect(predictionSchema.safeParse({ innings: 1, over: 3, bucket }).success).toBe(false);
    }
  });

  it('prediction needs integer over/innings and rejects extra fields', () => {
    expect(predictionSchema.safeParse({ innings: 1, over: -1, bucket: '0-5' }).success).toBe(false);
    expect(predictionSchema.safeParse({ innings: 1, over: 3, bucket: '0-5', userId: 'x' }).success).toBe(false);
  });

  it('chat strips control characters and rejects empty text', () => {
    expect(chatSchema.parse({ text: '  hello\u0000 world\u0007 ' }).text).toBe('hello world');
    expect(chatSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(chatSchema.safeParse({ text: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('shared helpers', () => {
  it('maps over runs to buckets at the boundaries', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketForRuns)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });

  it.each([
    ['0-5', '0-5', 10], ['0-5', '6-10', 3], ['0-5', '11+', 0],
    ['6-10', '0-5', 3], ['6-10', '6-10', 10], ['6-10', '11+', 3],
    ['11+', '0-5', 0], ['11+', '6-10', 3], ['11+', '11+', 10],
  ])('scores predicted %s against actual %s as %i', (predicted, actual, points) => {
    expect(scorePrediction(predicted, actual)).toBe(points);
  });

  it('converts between (round, innings) and the cumulative innings number', () => {
    expect(inningsNumberOf(1, 1)).toBe(1);
    expect(inningsNumberOf(1, 2)).toBe(2);
    expect(inningsNumberOf(3, 2)).toBe(6);
    for (const n of [1, 2, 3, 4, 17, 18]) {
      const { round, innings } = splitInningsNumber(n);
      expect(inningsNumberOf(round, innings)).toBe(n);
    }
  });
});
