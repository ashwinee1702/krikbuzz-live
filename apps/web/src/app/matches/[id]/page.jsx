import { LiveMatchCentre } from '@/components/LiveMatchCentre';
import { getUser } from '@/lib/serverSession';

export default async function Page({ params }) {
  return <LiveMatchCentre matchId={(await params).id} user={await getUser()} />;
}
