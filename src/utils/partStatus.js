// Where a part stands, shown without sentences: one colour, one short tag and
// a dot per set of the weekly minimum. Under (blue) leaves dots empty, done
// (green) fills them, over (orange) adds the extra sets as "+n".
export function partStatus({ sets, band }) {
  if (!band) return null;
  if (sets > band.max) {
    return { key: 'over', color: '#f97316', tag: 'Rest it', dots: band.min, filled: band.min, extra: Math.max(1, Math.round(sets - band.min)) };
  }
  // Shared-head sets are fractions: a part-done set still counts as to do.
  const toGo = Math.max(0, Math.ceil(band.min - sets - 0.001));
  return toGo > 0
    ? { key: 'under', color: '#3b82f6', tag: `${toGo} to go`, dots: band.min, filled: Math.max(0, band.min - toGo), extra: 0 }
    : { key: 'done', color: '#10b981', tag: '✓ Done', dots: band.min, filled: band.min, extra: 0 };
}
