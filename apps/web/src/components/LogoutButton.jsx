'use client';
import { session } from '@/lib/client';

// revoked: false means this browser is signed out but the server could not cancel the token.
const logout = () => session(undefined, 'DELETE').then(
  (r) => window.location.assign(r.revoked === false ? '/login?partial=1' : '/login'),
  () => window.alert('Could not log out. Check your connection and try again.'),
);

export const LogoutButton = () => <button className="min-h-11 px-2 underline" onClick={logout}>Log out</button>;
