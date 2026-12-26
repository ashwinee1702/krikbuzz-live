import { ballLabel } from '@/lib/format';
import { requiredRate } from '@/lib/scorecard';
import { Notice, card } from './ui';

export function Scoreboard({ latest, crease, recent, overs }) {
  if (!latest) return <div className={card}><Notice>Waiting for the first delivery…</Notice></div>;
  const s = latest.scoreAfter;
  const rrr = requiredRate(latest, overs);
  return (
    <section className={card} aria-label="Scoreboard">
      <p className="text-sm text-slate-300">Innings {latest.innings} · {latest.inningsEnded ? 'Complete' : 'In progress'}{latest.target && ` · Target ${latest.target}`}</p>
      <h2 className="font-bold">{latest.battingTeam} <span className="font-normal text-slate-300">v {latest.bowlingTeam}</span></h2>
      <p className="text-5xl font-extrabold tabular-nums">{s.runs}/{s.wickets} <span className="text-lg font-medium">({Math.floor(s.legalBalls / 6)}.{s.legalBalls % 6} ov) · RR {s.runRate.toFixed(2)}</span></p>
      {crease && <p className="text-sm">Batting: <b>{crease.striker}*</b>, {crease.nonStriker} · Bowling: <b>{crease.bowler}</b></p>}
      {rrr !== null && <p className="text-sm text-pitch-300">Need {Math.max(0, latest.target - s.runs)} · Required rate {rrr.toFixed(2)}</p>}
      {latest.result && <p className="font-semibold">{latest.result}</p>}
      <ol aria-label="Recent deliveries" className="mt-2 flex flex-wrap gap-2">
        {recent.map((b) => <li key={b.seq} className="flex h-9 min-w-9 items-center justify-center rounded-full bg-white/10 px-2 text-sm">{ballLabel(b)}</li>)}
      </ol>
    </section>
  );
}
