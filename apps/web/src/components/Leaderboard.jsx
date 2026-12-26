'use client';
import { useEffect, useState } from 'react';
import { publicApi } from '@/lib/client';
import { Notice, card } from './ui';

export function LeaderboardTable({ rows, userId }) {
  if (!rows.length) return <Notice>No settled predictions yet.</Notice>;
  return (
    <table className="data-table">
      <thead><tr><th>Rank</th><th>Name</th><th>Points</th><th>Correct</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.userId} aria-current={r.userId === userId ? 'true' : undefined} className={r.userId === userId ? 'bg-pitch-700 font-bold' : ''}><td>{r.rank}</td><td>{r.name}</td><td>{r.points}</td><td>{r.correct}</td></tr>)}</tbody>
    </table>
  );
}

export function Leaderboard({ matchId, refresh, userId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    publicApi(`/${matchId}/leaderboard`).then((d) => { setRows(d.leaderboard); setError(''); }, (e) => setError(e.message));
  }, [matchId, refresh]);
  return (
    <section className={card} aria-label="Leaderboard">
      <h2 className="mb-2 font-bold">Leaderboard</h2>
      {rows ? <LeaderboardTable rows={rows} userId={userId} /> : <Notice error={error}>Loading…</Notice>}
      {rows && error && <Notice error={error} />}
    </section>
  );
}
