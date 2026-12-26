import { AuthForm } from '@/components/AuthForm';

export default async function Page({ searchParams }) {
  const q = await searchParams;
  return <AuthForm mode="login" expired={q.expired === '1'} partial={q.partial === '1'} />;
}
