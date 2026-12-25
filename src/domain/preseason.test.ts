import { describe, expect, it } from 'vitest';
import { buildBracket } from './buildBracket';
import { buildGameDetail } from './gameDetail';
import { rateGames } from './interest';
import { ladderSettled } from './ladder';
import { computeLocks } from './locks';
import { projectedOrder } from './projection';
import { simulateSeason } from './simulate';
import type { Game, Snapshot, Standing } from './types';

/**
 * The weeks between a fixture landing and every club having played, when the
 * ladder exists but its order is only the clubs' ids. Nothing may argue from it.
 */
function standing(id: number, played = 0): Standing {
  const pts = played * 4;
  return { id, rank: id, played, wins: played, losses: 0, draws: 0, pts, percentage: 0, for: 0, against: 0 };
}

function fixture(id: number, hteamid: number, ateamid: number, opts: Partial<Game> = {}): Game {
  return {
    id,
    round: 1,
    year: 2027,
    complete: 0,
    hteamid,
    ateamid,
    hscore: null,
    ascore: null,
    date: '2027-03-20 19:40:00',
    unixtime: 1805532000 + id * 3600,
    venue: 'M.C.G.',
    is_final: 0,
    winnerteamid: null,
    ...opts
  };
}

const ids = Array.from({ length: 18 }, (_, i) => i + 1);
const games = ids.slice(0, 9).map((id) => fixture(id, id, id + 9));
// last season as a round robin the higher id always won: the reverse of alphabetical.
// Everyone meets everyone and hosting alternates, because the model reads a margin
// against the opponent's strength and the home ground before crediting the club
const history = ids.flatMap((lo) =>
  ids
    .filter((hi) => hi > lo)
    .map((hi) => {
      const hiHosts = (lo + hi) % 2 === 0;
      return fixture(1000 + lo * 20 + hi, hiHosts ? hi : lo, hiHosts ? lo : hi, {
        year: 2026,
        complete: 100,
        hscore: hiHosts ? 120 : 80,
        ascore: hiHosts ? 80 : 120,
        winnerteamid: hi,
        unixtime: 1780000000 + ((lo + hi) % 17) * 604800
      });
    })
);

function snap(standings: Standing[]): Snapshot {
  return {
    games,
    standings,
    tips: [],
    meta: { fetchedAt: '', year: 2027, source: 'squiggle', currentRound: 0, totalRounds: 24 }
  };
}

const preseason = snap(ids.map((id) => standing(id)));
const underway = snap(ids.map((id) => standing(id, 1)));

describe('before every club has played', () => {
  it('counts the ladder as settled only once the last club has played', () => {
    expect(ladderSettled([])).toBe(false);
    expect(ladderSettled(preseason.standings)).toBe(false);
    expect(ladderSettled([standing(1, 1), standing(2)])).toBe(false);
    expect(ladderSettled(underway.standings)).toBe(true);
  });

  it('makes no ladder claim about a game, and makes them again afterwards', () => {
    const ladderKinds = (s: Snapshot) =>
      rateGames(s, s.games)
        .flatMap((r) => r.reasons)
        .filter((r) => ['sixpointer', 'cutline', 'topsides'].includes(r.kind));
    expect(ladderKinds(preseason)).toEqual([]);
    expect(ladderKinds(underway).length).toBeGreaterThan(0);
  });

  it('gives the game sheet no ladder position to show', () => {
    expect(buildGameDetail(preseason, games[0], history, null).home.rank).toBeNull();
    expect(buildGameDetail(underway, games[0], history, null).home.rank).toBe(1);
  });

  it('seeds the bracket from the simulation, and leaves it open without one', () => {
    const locks = computeLocks(preseason.standings, preseason.games);
    const waiting = buildBracket(preseason, null, locks, history);
    expect(waiting.every((m) => m.home.teamId == null && m.away.teamId == null)).toBe(true);

    const sim = simulateSeason(preseason, 300, 1, history);
    const order = projectedOrder(sim);
    const qf1 = buildBracket(preseason, sim, locks, history).find((m) => m.key === 'QF1')!;
    expect([qf1.home.teamId, qf1.away.teamId]).toEqual([order[0], order[3]]);
    expect(order[0]).toBeGreaterThan(9);
  });
});
