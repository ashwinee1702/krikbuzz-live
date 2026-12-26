import { Rankings } from '@/components/Rankings';
import { getUser } from '@/lib/serverSession';

export default async function LeaderboardPage() {
  const user = await getUser();
  return <div className="space-y-4"><h1 className="page-title">Rankings</h1><Rankings userId={user?.id} /></div>;
}
