import type { BracketMatch, BracketSide, Game, Snapshot, TeamLocks } from './types';
import type { SimOutput } from './simulate';
import {
  FINALS_WEEKS,
  MATCH_NAMES,
  MATCH_ORDER,
  classifyFinalsGame,
  matchParticipants,
  type MatchKey
} from './bracket';
import { finalsGames, ladderSettled, sortedStandings } from './ladder';
import { projectedOrder } from './projection';
import { computeRatings, squiggleProb, winProb } from './predict';

const PLACEHOLDERS: Partial<Record<MatchKey, { home?: string; away?: string }>> = {
  EF1: { away: 'Wildcard winner (lower seed)' },
  EF2: { away: 'Wildcard winner (higher seed)' },
  SF1: { home: 'Loser QF1', away: 'Winner EF1' },
  SF2: { home: 'Loser QF2', away: 'Winner EF2' },
  PF1: { home: 'Winner QF1', away: 'Winner SF2' },
  PF2: { home: 'Winner QF2', away: 'Winner SF1' },
  GF: { home: 'Winner PF1', away: 'Winner PF2' }
};

/**
 * Assemble the full 2026 bracket for display: projected from the current
 * ladder during the home & away season, filled with real fixtures/results
 * once finals begin. Undecided slots carry the simulation's most likely
 * occupants; decided/immovable slots are flagged locked.
 *
 * Until every club has played, the ladder is only an alphabetical list, so the
 * seeds come from the simulation's projected finishing order instead. Without a
 * simulation yet, the slots stay open rather than naming clubs for no reason.
 */
export function buildBracket(
  snapshot: Snapshot,
  sim: SimOutput | null,
  locks: TeamLocks[],
  history: Game[] = []
): BracketMatch[] {
  const ladder = sortedStandings(snapshot.standings);
  const priorHistory = history.filter((g) => g.year < snapshot.meta.year);
  const ratings = computeRatings(snapshot.standings, snapshot.games, { history: priorHistory });
  const lockByTeam = new Map(locks.map((l) => [l.teamId, l]));
  const finalsStarted = finalsGames(snapshot.games).length > 0;
  const order =
    finalsStarted || ladderSettled(snapshot.standings)
      ? ladder.map((s) => s.id)
      : projectedOrder(sim);
  const seeds = order.slice(0, 10);

  // fold real finals results into bracket slots, week by week
  const results: Partial<Record<MatchKey, number>> = {};
  const gameFor = new Map<MatchKey, (typeof snapshot.games)[number]>();
  const realFinals = [...finalsGames(snapshot.games)].sort((a, b) => a.is_final - b.is_final);
  for (const g of realFinals) {
    const key = classifyFinalsGame(g, seeds, results);
    if (key == null || gameFor.has(key)) continue;
    gameFor.set(key, g);
    if (g.complete && g.winnerteamid != null) results[key] = g.winnerteamid;
  }

  const seedOf = new Map(seeds.map((id, i) => [id, i + 1]));

  return MATCH_ORDER.map((key) => {
    const { home, away } = matchParticipants(key, seeds, results);
    const game = gameFor.get(key) ?? null;

    const side = (teamId: number | null, which: 'home' | 'away'): BracketSide => {
      const candidates = sim
        ? Object.entries(sim.slotOccupancy[`${key}:${which}`] ?? {})
            .map(([id, prob]) => ({ teamId: Number(id), prob }))
            .sort((a, b) => b.prob - a.prob)
            .slice(0, 3)
        : [];
      // a side is locked only when THIS team can no longer leave the slot:
      // once finals begin the ladder (and any decided results) fix it; before
      // that only a mathematically pinned ladder position counts
      const locked =
        teamId != null &&
        (finalsStarted ? true : (lockByTeam.get(teamId)?.lockedExact ?? false));
      return {
        teamId,
        seed: teamId != null ? (seedOf.get(teamId) ?? null) : null,
        placeholder: teamId == null ? (PLACEHOLDERS[key]?.[which] ?? 'TBD') : null,
        candidates,
        locked
      };
    };

    const bothKnown = home != null && away != null;
    const decided = results[key] != null;
    const locked = bothKnown && finalsStarted;

    return {
      key,
      round: key.startsWith('WC')
        ? 'WC'
        : key.startsWith('QF')
          ? 'QF'
          : key.startsWith('EF')
            ? 'EF'
            : key.startsWith('SF')
              ? 'SF'
              : key.startsWith('PF')
                ? 'PF'
                : 'GF',
      name: MATCH_NAMES[key],
      home: side(home, 'home'),
      away: side(away, 'away'),
      game,
      homeWinProb: bothKnown && !decided ? winProb(ratings, home, away, key === 'GF') : null,
      // once the final is fixtured its own id disambiguates a third meeting;
      // before that the pairing is hypothetical and the team pair is all we have
      squiggleHomeProb:
        bothKnown && !decided ? squiggleProb(snapshot, home, away, game?.id) : null,
      winnerTeamId: results[key] ?? null,
      locked
    } satisfies BracketMatch;
  });
}

/**
 * The finals week the bracket should open on: the earliest week that still has
 * an undecided match, or the Grand Final once everything is played. Arriving
 * mid-series should land on the games still to come rather than on a Wildcard
 * Round that finished a fortnight ago.
 */
export function currentBracketWeek(bracket: BracketMatch[]): number {
  for (let week = 1; week <= 5; week++) {
    const inWeek = bracket.filter((m) => FINALS_WEEKS[m.key] === week);
    if (inWeek.length > 0 && inWeek.some((m) => m.winnerTeamId == null)) return week;
  }
  return 5;
}
