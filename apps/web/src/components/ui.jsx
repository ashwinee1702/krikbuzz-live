export const card = 'rounded-2xl border border-white/10 bg-pitch-800 p-4 shadow-lg shadow-black/20';
export const badge = 'inline-block rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold uppercase';
export const button = 'min-h-11 transition active:scale-95 rounded-lg bg-pitch-500 px-4 font-semibold text-pitch-900 hover:bg-pitch-300 disabled:opacity-50';
export const input = 'min-h-11 w-full rounded-lg border border-white/40 bg-pitch-900 px-3 text-base';

export const Notice = ({ error, children }) =>
  error ? <p role="alert" className="text-sm text-red-300">{error}</p> : <p role="status" className="text-sm text-slate-300">{children}</p>;
