/**
 * Somebody keeps the place they were given: the first free one, ring by ring
 * from the middle. Who leaves keeps it too, until somebody new needs it, so
 * a short absence moves nobody.
 */
export function assign(targets: string[], before: Record<string, number>): Record<string, number> {
  const here = new Set(targets), after: Record<string, number> = { ...before };
  const taken = new Set(targets.filter(target => target in before).map(target => before[target]));
  let next = 0;
  for (const target of targets) {
    if (target in after) continue;
    while (taken.has(next)) next++;
    for (const gone of Object.keys(after)) if (after[gone] === next && !here.has(gone)) delete after[gone];
    after[target] = next;
    taken.add(next);
  }
  return after;
}

/** The same, remembered in this browser, for each server by itself. */
export function places(targets: string[], server: string): Map<string, number> {
  const key = `village-places ${server}`;
  let before: Record<string, number> = {};
  try { before = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, number>; } catch { /* a new village */ }
  const after = assign(targets, before);
  try { if (targets.length) localStorage.setItem(key, JSON.stringify(after)); } catch { /* not kept */ }
  return new Map(targets.map(target => [target, after[target]]));
}

/** Place n as column and row; 0 is the middle, 1 to 8 the ring around it. */
export function spot(n: number): [column: number, row: number] {
  if (!n) return [0, 0];
  const ring = Math.ceil((Math.sqrt(n + 1) - 1) / 2), side = 2 * ring;
  const along = n - (side - 1) ** 2, edge = Math.floor(along / side), step = along % side;
  if (edge === 0) return [step - ring, -ring];
  if (edge === 1) return [ring, step - ring];
  if (edge === 2) return [ring - step, ring];
  return [-ring, ring - step];
}
