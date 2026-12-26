import { MatchList } from '@/components/MatchList';

export default function HomePage() {
  return (<div className="space-y-6">
    <section>
    <h1 className="text-2xl font-bold sm:text-3xl">Live cricket, ball by ball</h1>
    <p className="mt-1 text-slate-300">An always-live simulated match streams over WebSockets.</p>
    </section>
    <MatchList />
  </div>);
}
