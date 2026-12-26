import { redirect } from 'next/navigation';
import { ChangePassword } from '@/components/ChangePassword';
import { ProfileStats } from '@/components/ProfileStats';
import { getUser } from '@/lib/serverSession';

export default async function ProfilePage() {
  const user = await getUser();
  if (!user) redirect('/login');
  return <div className="space-y-4"><h1 className="text-2xl font-extrabold">{user.name}</h1><ProfileStats /><ChangePassword /></div>;
}
