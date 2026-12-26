'use client';
import { useState } from 'react';
import { privateApi } from '@/lib/client';
import { Notice, button, card, input } from './ui';

export function AdminPanel() {
  const [count, setCount] = useState(1);
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState({});
  async function run() {
    setConfirming(false);
    setState({ busy: true });
    try {
      const d = await privateApi('demo/simulate', { count });
      setState({ note: `Added ${d.balls.length} deliveries (last seq ${d.lastSeq}).` });
    } catch (err) {
      setState({ error: err.message });
    }
  }
  return (
    <section className={`${card} mx-auto max-w-sm space-y-3`}>
      <h1 className="text-2xl font-bold">Admin: simulate</h1>
      <label className="block text-sm">Deliveries (1–50)<input type="number" min={1} max={50} className={input} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
      {confirming ? (
        <div role="group" aria-label="Confirm simulation" className="flex gap-2">
          <button className={button} onClick={run}>Confirm: add {count}</button>
          <button className="min-h-11 px-3 underline" onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      ) : <button className={button} disabled={state.busy || count < 1 || count > 50} onClick={() => setConfirming(true)}>Simulate</button>}
      <Notice error={state.error}>{state.busy ? 'Working…' : state.note}</Notice>
    </section>
  );
}
