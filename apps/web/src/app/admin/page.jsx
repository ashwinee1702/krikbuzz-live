import { AdminPanel } from '@/components/AdminPanel';
import { requireUser } from '@/lib/serverSession';

export default async function Page() {
  await requireUser('ADMIN');
  return <AdminPanel />;
}
