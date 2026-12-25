import type { Game } from './types';

/**
 * How many unplayed games in one round must share an identical start before the
 * time is read as filler. Real rounds are spread out for television: across the
 * 2022–2026 archive no home & away round ever started more than two games at the
 * same moment, while an unscheduled round arrives with most of its games stacked
 * on one midday. Three sits clear of the first and well under the second.
 */
export const PLACEHOLDER_MIN_SHARED = 3;

/**
 * Flag fixtures whose date and time are placeholders.
 *
 * The AFL publishes the closing rounds as a floating fixture: who plays whom and
 * where, with the day settled during the season. Squiggle has to put something in
 * the date field, so it files the whole round under one day at around noon, and
 * nothing in the snapshot says so. Shown as-is that is a kickoff somebody could
 * plan around, and it is wrong. The shape gives it away, so it is derived here.
 *
 * Once a round shows the pile-up, every unplayed game on that day of that round is
 * flagged, not only the ones sharing the commonest minute: venue timezones shift a
 * few of the fillers by half an hour or two. The flag clears by itself when real
 * times arrive. Finals are left alone, since each is scheduled individually.
 */
export function markUnscheduled(games: Game[]): Game[] {
  const dayOf = (g: Game): string => `${g.round}|${String(g.date ?? '').slice(0, 10)}`;
  const open = games.filter((g) => g.is_final === 0 && !g.complete && g.date);

  const sharing = new Map<string, number>();
  const fillerDays = new Set<string>();
  for (const g of open) {
    const start = `${g.round}|${g.date}`;
    const n = (sharing.get(start) ?? 0) + 1;
    sharing.set(start, n);
    if (n >= PLACEHOLDER_MIN_SHARED) fillerDays.add(dayOf(g));
  }
  if (fillerDays.size === 0) return games;

  const flagged = new Set(open.filter((g) => fillerDays.has(dayOf(g))));
  return games.map((g) => (flagged.has(g) ? { ...g, timeTbc: true } : g));
}
