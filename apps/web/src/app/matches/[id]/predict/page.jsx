import { LiveMatchCentre } from '@/components/LiveMatchCentre';
import { requireUser } from '@/lib/serverSession';

export default async function Page({ params }) {
  const user = await requireUser();
  return <LiveMatchCentre matchId={(await params).id} user={user} predict />;
}
