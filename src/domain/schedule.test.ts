import { describe, expect, it } from 'vitest';
import { markUnscheduled } from './schedule';
import { formatKickoff } from './format';
import type { Game } from './types';

let nextId = 1;
function fixture(date: string, opts: Partial<Game> = {}): Game {
  return {
    id: nextId++,
    round: 17,
    year: 2027,
    complete: 0,
    hteamid: 1,
    ateamid: 2,
    hscore: null,
    ascore: null,
    date,
    venue: 'M.C.G.',
    is_final: 0,
    winnerteamid: null,
    ...opts
  };
}

const NOON = '2027-07-05 12:00:00';
const flags = (games: Game[]) => markUnscheduled(games).map((g) => Boolean(g.timeTbc));

describe('markUnscheduled', () => {
  it('flags the whole filler day, including the games on an odd minute', () => {
    const games = [
      fixture(NOON),
      fixture(NOON),
      fixture(NOON),
      fixture('2027-07-05 12:30:00'),
      fixture('2027-07-05 14:00:00')
    ];
    expect(flags(games)).toEqual([true, true, true, true, true]);
  });

  it('leaves a real round alone, even with two games starting together', () => {
    const games = [
      fixture('2027-07-01 19:30:00'),
      fixture('2027-07-03 13:35:00'),
      fixture('2027-07-03 13:35:00'),
      fixture('2027-07-03 16:35:00')
    ];
    expect(markUnscheduled(games)).toBe(games);
  });

  it('does not let one round flag another, or touch played games and finals', () => {
    const games = [
      fixture(NOON),
      fixture(NOON),
      fixture(NOON, { round: 18 }),
      fixture(NOON, { complete: 100 }),
      fixture(NOON, { is_final: 1 })
    ];
    expect(flags(games)).toEqual([false, false, false, false, false]);
  });

  it('never prints a placeholder as a kickoff', () => {
    const [first] = markUnscheduled([fixture(NOON), fixture(NOON), fixture(NOON)]);
    expect(formatKickoff(first)).toBe('Date and time TBC');
    expect(formatKickoff(fixture('2027-07-01 19:30:00'))).toContain('19:30');
  });
});
