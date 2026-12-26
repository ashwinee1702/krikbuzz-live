'use client';
import { useState } from 'react';
import { publicApi } from '@/lib/client';
import { Notice, button, card, input } from './ui';

export function Ask({ matchId }) {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState({});
  const [log, setLog] = useState([]);
  async function ask(q) {
    setQuestion(q);
    setResult({ busy: true });
    try {
      const reply = await publicApi(`/${matchId}/ask`, { question: q });
      setLog((l) => [...l, { q, a: reply.answer }].slice(-20));
      setResult({});
      setQuestion('');
    } catch (err) {
      setResult({ error: err.message });
    }
  }
  return (
    <section className={`${card} mx-auto max-w-xl space-y-3`}>
      <h1 className="text-2xl font-bold">Ask the match</h1>
      <Notice>Answers are based on stored match data only.</Notice>
      <a className="block text-sm underline" href={`/matches/${matchId}`}>Back to live match</a>
      <div className="flex flex-wrap gap-2">
        {['What is the score?', 'What is the target?', 'Who is batting?', 'What happened recently?'].map((q) => <button key={q} className="min-h-11 rounded-full border border-white/30 px-3 text-sm" disabled={result.busy} onClick={() => ask(q)}>{q}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }} className="flex gap-2">
        <input aria-label="Your question" className={input} value={question} required minLength={3} maxLength={500} onChange={(e) => setQuestion(e.target.value)} />
        <button className={button} disabled={result.busy}>Ask</button>
      </form>
      <ol aria-live="polite" className="space-y-2">{log.map((t, i) => <li key={i}><p className="ml-8 rounded-2xl bg-pitch-700 p-3">{t.q}</p><p className="mr-8 mt-1 rounded-2xl bg-white/10 p-3">{t.a}</p></li>)}</ol>
      <Notice error={result.error}>{result.busy && 'Thinking…'}</Notice>
    </section>
  );
}
