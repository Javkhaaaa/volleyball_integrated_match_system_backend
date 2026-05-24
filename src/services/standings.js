// Tournament standings — computed on-demand from finished matches.
// FIVB scoring: 3-0/3-1 = 3 league points to winner, 0; 3-2 = 2 pts winner,
// 1 pt loser. Sort: leaguePoints desc, wins desc, set ratio desc, point
// ratio desc.

import { Tournament } from '../models/Tournament';
import { Team, TEAM_GENDERS } from '../models/Team';
import { Match } from '../models/Match';
import { MatchSet } from '../models/Set';
import { httpError } from '../core/errors';

export function leaguePointsFor(setsWon, setsLost, isWinner) {
  if (isWinner) {
    if (setsLost <= 1) return 3;       // 3-0 or 3-1
    return 2;                          // 3-2
  }
  if (setsWon === 2) return 1;         // 2-3 (lost in 5)
  return 0;                            // 0-3 or 1-3
}

export async function buildStandings(tournamentId, { gender, includeLive = true } = {}) {
  const tournament = await Tournament.findByPk(tournamentId, {
    include: [{ model: Team, as: 'teams' }],
  });
  if (!tournament) throw httpError(404, 'Tournament not found');

  // LIVE matches count toward the standings — completed sets contribute to
  // sets-won, the current set's points contribute to pointsFor/Against, and
  // league points are added on match finish (winnerSide check below).
  const statuses = includeLive ? ['FINISHED', 'LIVE'] : ['FINISHED'];
  const matches = await Match.findAll({
    where: { tournamentId, status: statuses },
    include: [{ model: MatchSet, as: 'sets' }],
  });

  const wantGender = TEAM_GENDERS.includes(gender) ? gender : null;

  // Initial row per team (zero-state), filtered by gender if requested.
  const rowByTeam = new Map();
  for (const t of tournament.teams || []) {
    if (wantGender && t.gender !== wantGender) continue;
    rowByTeam.set(t.id, {
      teamId: t.id,
      team: {
        id: t.id, name: t.name, shortName: t.shortName,
        logoUrl: t.logoUrl, color: t.color, gender: t.gender,
      },
      played: 0, wins: 0, losses: 0,
      setsWon: 0, setsLost: 0,
      pointsFor: 0, pointsAgainst: 0,
      leaguePoints: 0,
      form: [], // 'W' | 'L' chronological — for the Form column
    });
  }

  // Process matches in chronological order so the "form" column is meaningful.
  const sortedMatches = [...matches].sort((a, b) => {
    const ad = a.finishedAt || a.scheduledAt || a.createdAt;
    const bd = b.finishedAt || b.scheduledAt || b.createdAt;
    return new Date(ad) - new Date(bd);
  });

  for (const m of sortedMatches) {
    const home = rowByTeam.get(m.homeTeamId);
    const away = rowByTeam.get(m.awayTeamId);
    if (!home || !away) continue;
    const isFinished = m.status === 'FINISHED';
    if (isFinished) {
      home.played += 1; away.played += 1;
    }
    home.setsWon  += m.setsWonHome; home.setsLost += m.setsWonAway;
    away.setsWon  += m.setsWonAway; away.setsLost += m.setsWonHome;
    if (isFinished && m.winnerSide === 'HOME') {
      home.wins += 1; away.losses += 1;
      home.leaguePoints += leaguePointsFor(m.setsWonHome, m.setsWonAway, true);
      away.leaguePoints += leaguePointsFor(m.setsWonAway, m.setsWonHome, false);
      home.form.push('W'); away.form.push('L');
    } else if (isFinished && m.winnerSide === 'AWAY') {
      away.wins += 1; home.losses += 1;
      away.leaguePoints += leaguePointsFor(m.setsWonAway, m.setsWonHome, true);
      home.leaguePoints += leaguePointsFor(m.setsWonHome, m.setsWonAway, false);
      away.form.push('W'); home.form.push('L');
    }
    for (const s of m.sets || []) {
      home.pointsFor += s.scoreHome; home.pointsAgainst += s.scoreAway;
      away.pointsFor += s.scoreAway; away.pointsAgainst += s.scoreHome;
    }
  }

  const rows = Array.from(rowByTeam.values()).map(r => ({
    ...r,
    setRatio:   r.setsLost      === 0 ? (r.setsWon   ? 99 : 0) : r.setsWon   / r.setsLost,
    pointRatio: r.pointsAgainst === 0 ? (r.pointsFor ? 99 : 0) : r.pointsFor / r.pointsAgainst,
    // Keep the last 5 results for the Form column.
    form: r.form.slice(-5),
  })).sort((a, b) => {
    if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.setRatio !== a.setRatio) return b.setRatio - a.setRatio;
    if (b.pointRatio !== a.pointRatio) return b.pointRatio - a.pointRatio;
    return a.team.name.localeCompare(b.team.name);
  });

  rows.forEach((r, i) => { r.position = i + 1; });

  return {
    tournament: {
      id: tournament.id,
      name: tournament.name,
      format: tournament.format,
      status: tournament.status,
    },
    gender: wantGender,
    rows,
  };
}
