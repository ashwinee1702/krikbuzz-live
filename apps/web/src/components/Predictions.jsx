'use client';
import { useEffect, useState } from 'react';
import { privateApi } from '@/lib/client';
import { BUCKETS, nextOver, predictionState, settleKey } from '@/lib/view';
import { Notice, button, card } from './ui';

export function Predictions({ matchId, balls, oversPerInnings }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = balls.at(-1);
  const target = nextOver(latest, oversPerInnings);
  const load = () => privateApi(`${matchId}/predictions`).then((d) => { setList(d.predictions); setLoadError(''); }, (e) => setLoadError(e.message));
  const settled = settleKey(balls);
  useEffect(() => { load(); }, [matchId, settled]);
  const mine = target && list?.find((p) => p.innings === target.innings && p.over === target.over);
  async function predict(bucket) {
    setBusy(true);
    setError('');
    try {
      await privateApi(`${matchId}/predictions`, { ...target, bucket });
    } catch (err) {
      setError(err.message);
    }
    await load();
    setBusy(false);
  }
  return (
    <section className={`${card} space-y-3`} aria-label="Predictions">
      <h2 className="font-bold">{target ? `Runs in over ${target.over + 1}` : 'Predictions'}</h2>
      {target ? (
        <div className="grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => <button key={b} className={`${button} aria-pressed:opacity-100 aria-pressed:ring-4 aria-pressed:ring-white`} aria-pressed={mine?.bucket === b} disabled={busy || !list || Boolean(mine)} onClick={() => predict(b)}>{b}</button>)}
        </div>
      ) : <Notice>No over is open for predictions.</Notice>}
      <details className="text-sm text-slate-300"><summary className="flex min-h-11 cursor-pointer items-center">How scoring works</summary>Pick the runs range for an over before it starts. Exact range: 10 points. Neighbouring range: 3. Otherwise 0. An over that is never bowled is void.</details>
      <Notice error={error || loadError}>{!list ? 'Loading…' : mine ? `Submitted: ${mine.bucket}` : 'Exact 10 points, adjacent 3.'}</Notice>
      <ul className="divide-y divide-white/10 text-sm">
        {list?.map((p) => <li key={p.id} className="flex justify-between py-2"><span>Innings {p.innings}, over {p.over + 1}: {p.bucket}</span><span>{predictionState(p, latest)}{p.status !== 'PENDING' && ` · ${p.points} pts`}</span></li>)}
      </ul>
    </section>
  );
}
