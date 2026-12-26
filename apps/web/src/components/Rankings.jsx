'use client';
import { useEffect, useState } from 'react';
import { API_URL } from '@/lib/config';
import { Notice, button, card } from './ui';

export const Pager = ({ page, pages, onPage }) => pages > 1 && (
  <nav aria-label="Pages" className="flex items-center justify-between gap-2">
    <button className={button} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
    <span className="text-sm">{page} / {pages}</span>
    <button className={button} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
  </nav>
);

export function Rankings({ userId }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    setData(null); setError('');
    fetch(`${API_URL}/api/leaderboard?page=${page}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => !stale && setData(d), () => !stale && setError('Could not load rankings.'));
    return () => { stale = true; };
  }, [page]);
  if (!data) return error ? <Notice error={error} /> : <div role="status" aria-label="Loading" className="skeleton h-56" />;
  if (!data.leaderboard.length) return <Notice>No settled predictions yet.</Notice>;
  return (
    <div className="space-y-3">
      <div className={`${card} overflow-x-auto`}>
        <table className="data-table">
          <caption className="sr-only">Global rankings</caption>
          <thead><tr>{['Player', 'Pts', 'Exact', 'Adj', 'Acc'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{data.leaderboard.map((r) => <tr key={r.userId} className={r.userId === userId ? 'bg-pitch-700 font-bold' : ''}><td>{r.rank}. {r.name}{r.userId === userId && ' (you)'}</td><td>{r.points}</td><td>{r.exact}</td><td>{r.adjacent}</td><td>{Math.round(r.accuracy * 100)}%</td></tr>)}</tbody>
        </table>
      </div>
      <Pager page={page} pages={Math.ceil(data.players / data.pageSize)} onPage={setPage} />
    </div>
  );
}
