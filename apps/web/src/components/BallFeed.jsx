import { ballLabel, ballOverLabel, ballTone } from '@/lib/format';

export function BallFeed({ balls, ai = {} }) {
  const newestFirst = [...balls].reverse().slice(0, 50);
  return (<section aria-label="Commentary" className="rounded-xl bg-pitch-800 p-5">
    <h2 className="mb-3 text-lg font-semibold">Ball-by-ball</h2>
    {newestFirst.length === 0 ? (<p className="text-slate-300">No deliveries yet.</p>) : (<ul className="divide-y divide-white/10">
      {newestFirst.map((b) => (<li key={b.seq} className="flex items-start gap-3 py-2">
        <span className="w-10 shrink-0 pt-1 text-right text-xs tabular-nums text-slate-400">{ballOverLabel(b)}</span>
        <span className={`grid h-7 min-w-7 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold ${ballTone(b)}`}>
        {ballLabel(b)}
        </span>
        <span className="text-sm">{b.commentary}
          {ai[b.seq] && <span className="block text-slate-400">{ai[b.seq].source === 'gemini' ? 'Gemini' : 'Fallback'}: {ai[b.seq].commentary}</span>}
        </span>
      </li>))}
    </ul>)}
  </section>);
}
