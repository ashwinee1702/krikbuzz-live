'use client';
import { useEffect, useState } from 'react';
import { useMatchStream } from '@/hooks/useMatchStream';
import { getMatches } from '@/lib/api';
import { publicApi } from '@/lib/client';
import { settleKey } from '@/lib/view';
import { BallFeed } from './BallFeed';
import { Chat } from './Chat';
import { ConnectionBadge } from './ConnectionBadge';
import { Leaderboard } from './Leaderboard';
import { Predictions } from './Predictions';
import { Scorecard } from './Scorecard';
import { Scoreboard } from './Scoreboard';
import { Notice } from './ui';

export function LiveMatchCentre({ matchId, user, predict }) {
  const { balls, chat, status } = useMatchStream(matchId);
  const latest = balls.at(-1) ?? null;
  const [match, setMatch] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getMatches().then(({ matches }) => { setMatch(matches.find((m) => m.id === matchId) ?? null); setError(''); }, (e) => setError(e.message));
  }, [matchId, latest?.seq]);
  // Batters come from a second request: show them only when it matches the last ball received.
  const crease = match?.lastSeq === latest?.seq ? match?.atCrease : null;
  const [ai, setAi] = useState({});
  useEffect(() => {
    const load = () => publicApi(`/${matchId}/commentary`).then(({ commentary }) => setAi(Object.fromEntries(commentary.map((c) => [c.seq, c]))), () => {});
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [matchId]);
  if (status === 'not_found') return <Notice error="Match not found." />;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2"><h1 className="text-2xl font-bold">{match?.name ?? 'Match centre'}</h1><ConnectionBadge status={status} /></div>
      {error && <Notice error={error} />}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Scoreboard latest={latest} crease={crease} recent={balls.slice(-6)} overs={match?.atCrease?.oversPerInnings} />
          {predict ? <Predictions matchId={matchId} balls={balls} oversPerInnings={match?.atCrease?.oversPerInnings} /> : <><Scorecard matchId={matchId} balls={balls} /><BallFeed balls={balls} ai={ai} /></>}
        </div>
        <div className="space-y-4">
          <Leaderboard matchId={matchId} refresh={settleKey(balls)} userId={user?.id} />
          <Chat matchId={matchId} live={chat} user={user} status={status} />
        </div>
      </div>
    </div>
  );
}
