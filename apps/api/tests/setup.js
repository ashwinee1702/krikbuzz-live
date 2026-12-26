// Runs before every test file. Establishes a SAFE test environment:
//  - tests never touch DATABASE_URL (your dev database); integration tests need TEST_DATABASE_URL
//  - a random JWT secret is generated per run (nothing secret is committed)
import { randomBytes } from 'node:crypto';

const dev = process.env.DATABASE_URL;
const testDb = process.env.TEST_DATABASE_URL;
if (testDb && dev && testDb === dev) {
  throw new Error('TEST_DATABASE_URL must be a different database from DATABASE_URL: tests create and delete data.');
}

process.env.NODE_ENV = 'test';
delete process.env.CHAT_FAIL_CLOSED; // test the default
delete process.env.GEMINI_API_KEY; // automated tests never use real quota
// Without TEST_DATABASE_URL this unreachable URL lets DB-free tests load; integration tests are skipped.
process.env.DATABASE_URL = testDb ?? 'postgresql://unused:unused@127.0.0.1:1/unused';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.JWT_EXPIRES_IN = '1h';
process.env.LOG_LEVEL = 'silent';
process.env.DEMO_RUNNER_ENABLED = 'false';
process.env.BCRYPT_COST = '4'; // fast hashing in tests only
process.env.AUTH_RATE_LIMIT_MAX = '1000'; // rateLimit.test.js lowers this for itself
process.env.WEB_ORIGIN = 'http://localhost:3000';
