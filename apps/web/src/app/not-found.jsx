import Link from 'next/link';

export default function NotFound() {
  return <div className="space-y-3"><h1 className="page-title">Page not found</h1><Link className="underline" href="/">Go to matches</Link></div>;
}
