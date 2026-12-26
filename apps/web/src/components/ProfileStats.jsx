'use client';
import { useEffect, useState } from 'react';
import { privateApi } from '@/lib/client';
import { Pager } from './Rankings';
import { Notice, badge, card } from './ui';

export function ProfileStats() {
  const [me, setMe] = useState(null);
  const [history, setHistory] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  useEffect(() => { privateApi('me/stats').then(setMe, (e) => setError(e.message)); }, []);
  useEffect(() => {
    let stale = false;
    setError('');
    privateApi(`me/predictions?page=${page}`).then((d) => !stale && setHistory(d), (e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [page]);
  if (!me || !history) return error ? <Notice error={error} /> : <div role="status" aria-label="Loading" className="skeleton h-56" />;
  const s = me.stats;
  const tiles = [['Rank', s?.rank ?? '–'], ['Points', s?.points ?? 0], ['Exact', s?.exact ?? 0], ['Adjacent', s?.adjacent ?? 0], ['Incorrect', s?.incorrect ?? 0], ['Accuracy', s ? `${Math.round(s.accuracy * 100)}%` : '–']];
  return (
    <div className="space-y-4">
      {error && <Notice error={error} />}
      <p className="text-sm text-slate-300">{me.user.email} · joined {new Date(me.user.createdAt).toLocaleDateString()}</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{tiles.map(([label, value]) => <div key={label} className={card}><dt className="text-xs uppercase text-slate-400">{label}</dt><dd className="text-3xl font-extrabold tabular-nums">{value}</dd></div>)}</dl>
      <section className={card}><h2 className="font-bold">Matches played</h2>
        {me.matches.length ? me.matches.map((m) => <p key={m.matchId} className="py-1 text-sm"><a className="underline" href={`/matches/${m.matchId}/history`}>{m.matchName}</a> · {m.predictions} predictions · {m.points} pts</p>) : <Notice>None yet.</Notice>}
      </section>
      <section className={`${card} space-y-2`}><h2 className="font-bold">Prediction history</h2>
        {!history.total && <Notice>No predictions yet. <a className="underline" href="/matches/demo/predict">Make one</a>.</Notice>}
        <ul className="divide-y divide-white/10 text-sm">{history.predictions.map((p) => <li key={p.id} className="flex justify-between gap-2 py-2"><span>{p.matchName}: innings {p.innings}, over {p.over + 1}: {p.bucket}</span><span className={badge}>{p.status}{p.status !== 'PENDING' && ` · ${p.points}`}</span></li>)}</ul>
        <Pager page={page} pages={Math.ceil(history.total / history.pageSize)} onPage={setPage} />
      </section>
    </div>
  );
}
