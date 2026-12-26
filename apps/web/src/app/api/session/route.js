import { cookies } from 'next/headers';
import { changePassword, signIn, signOut } from '@/lib/session';

export const POST = async (req) => signIn(req, await cookies());
export const DELETE = async (req) => signOut(req, await cookies());
export const PUT = async (req) => changePassword(req, await cookies());
