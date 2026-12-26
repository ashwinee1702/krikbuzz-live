// Real-browser check. Needs a migrated, seeded DISPOSABLE database (with ADMIN_EMAIL/ADMIN_PASSWORD),
// `npm run build`, and the env from .env. Starts the API and web app itself on ports 4000 and 3000.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

const procs = [];
const run = (cwd, args, env) => { const p = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, stdio: 'ignore' }); procs.push(p); return p; };
const startApi = () => run('apps/api', ['src/server.js'], { PORT: '4000', DEMO_TICK_MS: '700', TRUSTED_PROXIES: '127.0.0.1,::1', DEMO_RUNNER_ENABLED: 'true' });
const up = async (url) => { for (let i = 0; i < 200; i++) { if (await fetch(url).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 200)); } throw new Error(`no ${url}`); };
const step = (name) => console.log('PASS', name);
const web = 'http://localhost:3000';
let browser;
try {
  let api = startApi();
  run('apps/web', ['../../node_modules/next/dist/bin/next', 'start', '-p', '3000'], {});
  await up('http://localhost:4000/api/health');
  await up(`${web}/login`);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const context = await browser.newContext({ viewport: { width: 375, height: 740 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const see = (text) => page.getByText(text).first().waitFor();
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const login = async (email, password) => {
    await page.goto(`${web}/login`);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await click('Log in');
  };

  await page.goto(`${web}/matches/demo/predict`);
  await page.waitForURL(/\/login/); step('protected page redirects');
  const email = `e2e${Date.now()}@example.com`;
  await page.goto(`${web}/signup`);
  await page.getByLabel('Name').fill('Browser Fan');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password123');
  await click('Create account');
  await page.waitForURL(/matches\/demo/);
  await page.reload();
  await see('Browser Fan');
  const [cookie] = await context.cookies();
  assert.equal(cookie.httpOnly, true);
  assert.equal(await page.evaluate(() => document.cookie), '');
  step('signup, persistence, HTTP-only cookie');

  const board = page.getByRole('region', { name: 'Scoreboard' });
  await board.getByText(/Batting:/).waitFor();
  const before = await board.innerText();
  await page.waitForTimeout(2000);
  assert.notEqual(await board.innerText(), before); step('live scoreboard updates');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 375)); step('no horizontal overflow at 375px');

  api.kill('SIGKILL');
  await see(/reconnecting/i);
  api = startApi();
  await up('http://localhost:4000/api/health');
  const stale = await board.innerText();
  await page.waitForTimeout(8000);
  assert.notEqual(await board.innerText(), stale); step('reconnects after API restart');

  for (let i = 1; i <= 6; i++) {
    await page.getByLabel('Message').fill(`hello ${i}`);
    await click('Send');
    if (i < 6) await see(`hello ${i}`);
  }
  await see('You can send 5 messages every 10 seconds'); step('chat send and limit error');

  await page.goto(`${web}/matches/demo/predict`);
  const choice = page.getByRole('button', { name: '6-10', exact: true });
  await choice.click();
  await see('Submitted: 6-10');
  assert.ok(await choice.isDisabled()); step('prediction submitted, second blocked');
  await see(/locked/);
  step('prediction locks');
  await see(/settled · (0|3|10) pts/);
  await page.getByRole('cell', { name: 'Browser Fan' }).first().waitFor(); step('settlement and leaderboard');

  await page.goto(`${web}/matches/demo/ask`);
  await click('What is the score?');
  await see(/overs\)/); step('ask the match');

  await page.goto(`${web}/matches/demo/history`);
  const oldest = page.getByRole('button', { name: /Round \d+, innings/ }).last();
  await oldest.click();
  await click('Show summary');
  await page.getByRole('region', { name: 'Innings summary' }).getByText(/Top scorer/).waitFor(); step('match history scorecard and innings summary');

  await page.goto(`${web}/admin`);
  await page.waitForURL(/matches\/demo$/); step('fan cannot open admin');
  await page.goto(`${web}/profile`);
  const form = page.getByRole('form', { name: 'Change password' });
  const change = async (current, next) => {
    await form.getByLabel('Current password').fill(current);
    await form.getByLabel('New password', { exact: true }).fill(next);
    await form.getByLabel('Repeat new password').fill(next);
    await form.getByRole('button', { name: 'Change password' }).click();
  };
  await change('not-my-password', 'password456');
  await see('Your current password is incorrect.');
  await change('password123', 'password456');
  await see('Password changed.');
  await page.reload();
  await see('Browser Fan'); step('password change keeps this session');

  await click('Log out');
  await page.waitForURL(/\/login/);
  await login(email, 'password456');
  await page.waitForURL(/matches\/demo/); step('new password works');
  await click('Log out');
  await page.waitForURL(/\/login/);
  await login(email, 'wrong-password');
  await see('Invalid email or password'); step('logout and invalid credentials');
  await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  await page.waitForURL(/matches\/demo/);
  await page.goto(`${web}/admin`);
  await click('Simulate');
  await click('Confirm: add 1');
  await see('Added 1 deliveries'); step('admin simulate with confirmation');
} finally {
  await browser?.close();
  procs.forEach((p) => p.kill('SIGKILL'));
}
