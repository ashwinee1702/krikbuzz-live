'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { publicApi } from '@/lib/client';
import { Card } from './Scorecard';
import { Summary } from './Summary';
import { Notice, badge, card } from './ui';

export function History({ matchId }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(0); // ignores responses for an innings the user has moved away from
  useEffect(() => { setList(null); setOpen(null); setError(''); publicApi(`/${matchId}/innings`).then((d) => setList(d.innings), (e) => setError(e.message)); }, [matchId]);
  const show = (n) => {
    const req = ++latest.current;
    setChosen(n);
    setOpen(null); setError('');
    publicApi(`/${matchId}/innings/${n}`).then((d) => req === latest.current && setOpen(d.balls), (e) => req === latest.current && setError(e.message));
  };
  if (!list) return error ? <Notice error={error} /> : <div role="status" aria-label="Loading" className="skeleton h-56" />;
  return (
    <div className="space-y-3">
      <a className="block text-sm underline" href={`/matches/${matchId}`}>Back to live match</a>
      {error && <Notice error={error} />}
      {!list.length && <Notice>No innings yet.</Notice>}
      {list.map((i) => (
        <Fragment key={i.inningsNumber}>
        <button aria-expanded={chosen === i.inningsNumber} className={`${card} block w-full text-left hover:border-pitch-500`} onClick={() => show(i.inningsNumber)}>
          <span className={badge}>{i.status === 'COMPLETED' ? 'Complete' : 'Live'}</span> Round {Math.ceil(i.inningsNumber / 2)}, innings {((i.inningsNumber - 1) % 2) + 1} · {i.battingTeam} <b>{i.runs}/{i.wickets}</b> ({Math.floor(i.legalBalls / 6)}.{i.legalBalls % 6})
          {i.result && <span className="block text-sm text-pitch-300">{i.result}</span>}
        </button>
        {chosen === i.inningsNumber && open && <><Summary matchId={matchId} innings={chosen} /><Card balls={open} allOvers /></>}
        </Fragment>
      ))}
    </div>
  );
}
