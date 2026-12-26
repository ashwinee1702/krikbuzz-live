'use client';
import { useEffect, useRef, useState } from 'react';
import { privateApi, publicApi } from '@/lib/client';
import { mergeMessages } from '@/lib/view';
import { Notice, button, card, input } from './ui';

export function Chat({ matchId, live, user, status }) {
  const [history, setHistory] = useState([]);
  const [text, setText] = useState('');
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    publicApi(`/${matchId}/chat`).then((d) => { setHistory((h) => mergeMessages(h, d.messages)); setState({}); }, (e) => setState({ error: e.message }));
  }, [matchId]);
  async function submit(e) {
    e.preventDefault();
    setState({ busy: true });
    try {
      const { message } = await privateApi(`${matchId}/chat`, { text });
      setHistory((h) => mergeMessages(h, [message]));
      setText('');
      setState({ note: 'Sent.' });
    } catch (err) {
      setState({ error: err.message });
    }
  }
  const messages = mergeMessages(history, live);
  const box = useRef(null);
  const pinned = useRef(true); // follow new messages only while the reader is at the bottom
  const newest = messages.at(-1)?.id;
  useEffect(() => { if (pinned.current && box.current) box.current.scrollTop = box.current.scrollHeight; }, [newest]);
  // the socket does not replay chat, so refetch history after a reconnect
  useEffect(() => { if (status === 'live') publicApi(`/${matchId}/chat`).then((d) => setHistory((h) => mergeMessages(h, d.messages)), () => {}); }, [matchId, status]);
  return (
    <section className={`${card} space-y-2`} aria-label="Fan chat">
      <h2 className="font-bold">Fan chat</h2>
      <ul ref={box} onScroll={(e) => { const t = e.currentTarget; pinned.current = t.scrollHeight - t.scrollTop - t.clientHeight < 40; }} aria-live="polite" tabIndex={0} className="max-h-64 space-y-1 overflow-y-auto break-words text-sm">
        {messages.map((m) => <li key={m.id}><b>{m.name}</b> <time className="text-slate-400" dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleTimeString()}</time><br />{m.text}</li>)}
      </ul>
      {!state.loading && !messages.length && <Notice>No messages yet.</Notice>}
      {user ? (
        <form onSubmit={submit} className="flex gap-2">
          <input enterKeyHint="send" autoComplete="off" aria-label="Message" className={input} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          <button className={button} disabled={state.busy || !text.trim()}>Send</button>
        </form>
      ) : <a href="/login" className="underline">Log in to chat</a>}
      <Notice error={state.error}>{state.loading ? 'Loading…' : state.busy ? 'Sending…' : state.note}</Notice>
    </section>
  );
}
