'use client';
import { useEffect, useState } from 'react';
import { publicApi } from '@/lib/client';
import { ballLabel, buildScorecard, economy, strikeRate } from '@/lib/scorecard';
import { Notice, card } from './ui';

const Table = ({ title, head, rows }) => (
  <table className="data-table">
    <caption className="sr-only">{title}</caption>
    <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map(([key, ...cells]) => <tr key={key}>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
  </table>
);

export function Card({ balls, error, allOvers = false }) {
  const data = buildScorecard(balls);
  if (!data) return null;
  const x = data.extras;
  return (
    <section className={`${card} space-y-4 overflow-x-auto`} aria-label="Scorecard">
      <h2 className="font-bold">Scorecard</h2>
      {error && <Notice error={error} />}
      {!data.complete && <Notice>Partial: earlier balls of this innings are not loaded.</Notice>}
      <p className="text-sm">Partnership <b>{data.partnership.runs}</b> off {data.partnership.balls}</p>
      <Table title="Batting" head={['Batter', 'R', 'B', '4s', '6s', 'SR']} rows={data.batting.map((p) => [p.name, <>{p.name}<span className="block text-xs text-slate-400">{p.out ?? 'not out'}</span></>, p.runs, p.balls, p.fours, p.sixes, strikeRate(p.runs, p.balls)])} />
      <p className="text-sm">Extras <b>{x.wides + x.noBalls + x.byes + x.legByes}</b> (wd {x.wides}, nb {x.noBalls}, b {x.byes}, lb {x.legByes})</p>
      <p className="text-sm text-slate-300">Partnerships: {data.partnerships.map((p, i) => `${i + 1}) ${p.runs} (${p.balls})`).join(' · ')}</p>
      <Table title="Bowling" head={['Bowler', 'O', 'M', 'R', 'W', 'Econ']} rows={data.bowling.map((p) => [p.name, p.name, `${Math.floor(p.balls / 6)}.${p.balls % 6}`, p.maidens ?? 0, p.runs, p.wickets, economy(p.runs, p.balls)])} />
      {data.fallOfWickets.length > 0 && <p className="text-sm text-slate-300">Fall of wickets: {data.fallOfWickets.map((f) => `${f.wicket}-${f.runs} (${f.player}, ${f.over})`).join(' · ')}</p>}
      <ul className="space-y-2" aria-label="Recent overs">
        {(allOvers ? data.overs : data.overs.slice(0, 4)).map(([over, list]) => <li key={over} className="flex flex-wrap items-center gap-2 text-sm"><span className="w-14 text-slate-400">Over {over + 1} · {list.reduce((n, b) => n + b.totalRuns, 0)}</span>{list.map((b) => <span key={b.seq} className="ball-chip">{ballLabel(b)}</span>)}</li>)}
      </ul>
    </section>
  );
}

export function Scorecard({ matchId, balls }) {
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const head = balls.at(-1)?.seq;
  const ready = head !== undefined;
  useEffect(() => {
    if (ready) publicApi(`/${matchId}/balls?since=${Math.max(0, head - 300)}&limit=1000`).then((d) => { setHistory(d.balls); setError(''); }, (e) => setError(e.message));
  }, [matchId, ready, balls[0]?.seq]); // live updates arrive over the socket; no polling
  return <><Card balls={[...history, ...balls]} error={error} /><a className="block text-sm underline" href={`/matches/${matchId}/history`}>Match history</a></>;
}
