'use client';
import { useState } from 'react';
import { session } from '@/lib/client';
import { Notice, button, card, input } from './ui';

export function ChangePassword() {
  const [state, setState] = useState({});
  async function submit(e) {
    e.preventDefault();
    const form = e.target;
    const { currentPassword, newPassword, repeat } = Object.fromEntries(new FormData(form));
    if (newPassword !== repeat) return setState({ error: 'The new passwords do not match.' });
    setState({ busy: true });
    try {
      await session({ currentPassword, newPassword }, 'PUT');
      form.reset();
      setState({ note: 'Password changed. Your other sessions have been signed out.' });
    } catch (err) {
      if (err.status === 401) return window.location.assign('/login?expired=1');
      setState({ error: err.message });
    }
  }
  const field = (name, label, props) => (
    <label className="block text-sm">{label}<input name={name} type="password" required maxLength={72} className={input} {...props} /></label>
  );
  return (
    <form onSubmit={submit} method="post" aria-label="Change password" className={`${card} max-w-sm space-y-3`}>
      <h2 className="font-bold">Change password</h2>
      {field('currentPassword', 'Current password', { autoComplete: 'current-password' })}
      {field('newPassword', 'New password', { autoComplete: 'new-password', minLength: 8 })}
      {field('repeat', 'Repeat new password', { autoComplete: 'new-password', minLength: 8 })}
      <Notice error={state.error}>{state.note}</Notice>
      <button className={button} disabled={state.busy}>{state.busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}
