/** Short label for a ball chip: W, 4, 6, wd, nb, •, 1... */
export function ballLabel(b) {
  if (b.wicket)
    return 'W';
  switch (b.extraType) {
    case 'wide': return b.totalRuns > 1 ? `${b.totalRuns}wd` : 'wd';
    case 'no_ball': return b.totalRuns > 1 ? `${b.totalRuns}nb` : 'nb';
    case 'bye': return `${b.extraRuns}b`;
    case 'leg_bye': return `${b.extraRuns}lb`;
    default: return b.runsOffBat === 0 ? '•' : String(b.runsOffBat);
  }
}

export function ballTone(b) {
  if (b.wicket)
    return 'bg-red-600 text-white';
  if (b.runsOffBat === 6)
    return 'bg-purple-600 text-white';
  if (b.runsOffBat === 4)
    return 'bg-pitch-500 text-pitch-900';
  if (b.extraType === 'wide' || b.extraType === 'no_ball')
    return 'bg-amber-500 text-black';
  return 'bg-white/10 text-slate-100';
}

export const ballOverLabel = (b) => `${b.over}.${b.ball}`;
