'use client';
import Link from 'next/link';
import { useState } from 'react';
import { session } from '@/lib/client';
import { Notice, button, card, input } from './ui';

export function AuthForm({ mode, expired, partial }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await session({ mode, ...Object.fromEntries(new FormData(e.target)) });
      window.location.assign('/matches/demo');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  const field = (name, label, props) => (
    <label className="block text-sm">{label}<input name={name} required className={input} {...props} /></label>
  );
  return (
    <form onSubmit={submit} method="post" className={`${card} mx-auto max-w-sm space-y-3`}>
      <h1 className="text-2xl font-bold">{signup ? 'Sign up' : 'Log in'}</h1>
      {expired && <Notice>Your session expired. Please log in again.</Notice>}
      {partial && <Notice>Signed out on this device. The server could not be reached to cancel the session, so it stays valid until it expires.</Notice>}
      {signup && field('name', 'Name', { maxLength: 60, autoComplete: 'name' })}
      {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
      {field('password', 'Password', { type: 'password', minLength: signup ? 8 : 1, maxLength: 72, autoComplete: signup ? 'new-password' : 'current-password' })}
      <Notice error={error} />
      <button className={`${button} w-full`} disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}</button>
      <Link className="block text-sm underline" href={signup ? '/login' : '/signup'}>{signup ? 'I already have an account' : 'Create an account'}</Link>
    </form>
  );
}
