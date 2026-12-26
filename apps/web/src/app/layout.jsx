import { BottomNav } from '@/components/BottomNav';
import { LogoutButton } from '@/components/LogoutButton';
import { getUser } from '@/lib/serverSession';
import Link from 'next/link';
import './globals.css';

export const metadata = {
  title: 'Krikbuzz Live',
  description: 'Real-time cricket match centre',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }) {
  const user = await getUser();
  return (<html lang="en">
    <body className="min-h-screen">
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-black">
      Skip to content
    </a>
    <header className="border-b border-white/10 bg-pitch-800">
      <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center flex-wrap justify-between gap-2 px-4 py-2">
      <Link href="/" className="text-lg font-bold tracking-tight">
        Krik<span className="text-pitch-300">buzz</span> Live
      </Link>
      <div className="flex flex-wrap items-center justify-end gap-1 text-sm">
        {[['/matches/demo', 'Live'], ['/matches/demo/predict', 'Predict'], ['/matches/demo/ask', 'Ask'], ['/leaderboard', 'Ranks']].map(([href, label]) => <Link key={href} href={href} className="hidden min-h-11 items-center px-2 sm:flex">{label}</Link>)}
        {user?.role === 'ADMIN' && <Link href="/admin" className="flex min-h-11 items-center px-2">Admin</Link>}
        {user ? <><Link href="/profile" className="flex min-h-11 items-center px-2 font-semibold">{user.name}</Link><LogoutButton /></> : <Link href="/login" className="flex min-h-11 items-center px-2 font-semibold">Log in</Link>}
      </div>
      </nav>
    </header>
    <main id="main" className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:pb-6">
      {children}
    </main>
    <BottomNav items={[['/', 'Home'], ['/matches/demo', 'Live'], ['/matches/demo/predict', 'Predict'], ['/leaderboard', 'Ranks'], ['/matches/demo/ask', 'Ask'], [user ? '/profile' : '/login', user ? 'Me' : 'Log in']]} />
    </body>
  </html>);
}
