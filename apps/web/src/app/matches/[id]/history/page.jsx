import { History } from '@/components/History';

export default async function HistoryPage({ params }) {
  const { id } = await params;
  return <div className="space-y-4"><h1 className="page-title">Match history</h1><History matchId={id} /></div>;
}
