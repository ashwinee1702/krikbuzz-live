'use client';
export default function ErrorPage({ reset }) {
  return <div role="alert" className="space-y-3"><p>Something went wrong on this page.</p><button className="underline" onClick={reset}>Try again</button></div>;
}
