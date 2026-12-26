/** Runs steps in order, once. A failing step does not stop later ones; a hang is cut off. */
export function createShutdown({ steps, timeoutMs = 10_000, exit = process.exit, log = () => {} }) {
  let running = null;
  return (reason) => (running ??= (async () => {
    log(`shutting down: ${reason}`);
    const force = setTimeout(() => { log('shutdown timed out'); exit(1); }, timeoutMs);
    let failed = false;
    for (const [name, step] of steps) {
      try { await step(); } catch { failed = true; log(`shutdown step failed: ${name}`); }
    }
    clearTimeout(force);
    exit(failed ? 1 : 0);
  })());
}
