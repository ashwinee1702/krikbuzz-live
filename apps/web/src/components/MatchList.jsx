'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getMatches } from '@/lib/api';

export function MatchList() {
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const load = () => getMatches()
      .then((r) => { setMatches(r.matches); setError(null); })
      .catch((e) => setError(e.message));
    void load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);
  if (error && !matches) {
    return (<p role="alert" className="rounded-lg bg-red-900/40 p-4">
    Could not reach the API ({error}). Is it running on the configured NEXT_PUBLIC_API_URL?
    </p>);
  }
  if (!matches)
    return <p className="text-slate-300">Loading matches…</p>;
  if (matches.length === 0) {
    return <p className="text-slate-300">No matches yet. Start the API with the demo runner enabled.</p>;
  }
  return (<ul className="grid gap-4 sm:grid-cols-2">
    {[...matches].sort((a, b) => (b.status === 'LIVE') - (a.status === 'LIVE')).map((m) => (<li key={m.id} className={m.status === 'LIVE' ? 'sm:col-span-2' : ''}>
      <Link href={`/matches/${m.id}`} className={`block rounded-2xl border bg-pitch-800 p-5 transition hover:bg-pitch-700 ${m.status === 'LIVE' ? 'border-pitch-500' : 'border-white/10'}`}>
      <p className="text-xs uppercase tracking-wide text-pitch-300">{m.status}</p>
      <h2 className="mt-1 text-lg font-semibold">{m.name}</h2>
      {m.battingTeam && (<p className="mt-2 tabular-nums text-slate-200">
        <span aria-hidden="true" className="mr-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-pitch-700 text-xs font-bold">{m.battingTeam.split(' ').map((w) => w[0]).join('').slice(0, 3)}</span>{m.battingTeam} <b className="text-2xl">{m.runs}/{m.wickets}</b> ({m.overs} ov)
        </p>)}
      {m.result && <p className="mt-1 text-sm font-semibold text-pitch-300">{m.result}</p>}
      </Link>
    </li>))}
  </ul>);
}
