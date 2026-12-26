import { Ask } from '@/components/Ask';

export default async function Page({ params }) {
  return <Ask matchId={(await params).id} />;
}
