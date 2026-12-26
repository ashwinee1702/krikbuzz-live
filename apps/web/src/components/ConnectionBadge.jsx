const LABEL = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  not_found: 'Match not found',
};

const DOT = {
  connecting: 'bg-amber-400',
  live: 'bg-green-400',
  reconnecting: 'bg-amber-400',
  not_found: 'bg-red-500',
};

export function ConnectionBadge({ status }) {
  return (<span role="status" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium">
    <span aria-hidden className={`h-2 w-2 rounded-full ${DOT[status]}`}/>
    {LABEL[status]}
  </span>);
}
