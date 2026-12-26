import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE, readSession } from './session';

export const getUser = async () => readSession((await cookies()).get(COOKIE)?.value)?.user ?? null;

export async function requireUser(role) {
  const user = await getUser();
  if (!user) redirect('/login');
  if (role && user.role !== role) redirect('/matches/demo');
  return user;
}
