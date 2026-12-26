'use client';
import { useState } from 'react';
import { publicApi } from '@/lib/client';
import { Notice, button, card } from './ui';

/** Loaded on request, because each new summary can spend AI quota. */
export function Summary({ matchId, innings }) {
  const [state, setState] = useState({});
  const load = () => {
    setState({ busy: true });
    publicApi(`/${matchId}/innings/${innings}/summary`).then((data) => setState({ data }), (e) => setState({ error: e.message }));
  };
  const d = state.data;
  return (
    <section className={`${card} space-y-2`} aria-label="Innings summary">
      <h2 className="font-bold">Innings summary{d && !d.final && ' (so far)'}</h2>
      {!d && <button className={button} disabled={state.busy} onClick={load}>{state.busy ? 'Loading…' : 'Show summary'}</button>}
      {d && <>
        <p>{d.battingTeam} {d.score} ({d.overs} overs)</p>
        <ul className="list-disc pl-5 text-sm">{d.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
        {d.narrative ? <p className="text-sm text-slate-300">AI picks: {d.narrative}</p> : <Notice>AI summary unavailable; figures above are from recorded balls.</Notice>}
      </>}
      <Notice error={state.error} />
    </section>
  );
}
