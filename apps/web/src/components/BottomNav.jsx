'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function BottomNav({ items }) {
  const path = usePathname();
  return (
    <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-white/10 bg-pitch-800 pb-[env(safe-area-inset-bottom)] sm:hidden">
      {items.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="flex min-h-14 flex-1 items-center justify-center text-sm font-semibold text-slate-400 aria-[current=page]:text-pitch-300">{label}</Link>)}
    </nav>
  );
}
