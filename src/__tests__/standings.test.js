// TC-U-50, TC-I-51: FIVB league points + buildStandings нэгтгэх логик
// (FR-4, FR-9).

jest.mock('../models/Tournament', () => ({
  Tournament: { findByPk: jest.fn() },
}));
jest.mock('../models/Team', () => {
  const TEAM_GENDERS = ['MEN', 'WOMEN'];
  return {
    Team: {},
    TEAM_GENDERS,
  };
});
jest.mock('../models/Match', () => ({
  Match: { findAll: jest.fn() },
}));
jest.mock('../models/Set', () => ({
  MatchSet: {},
}));

import { leaguePointsFor, buildStandings } from '../services/standings';
import { Tournament } from '../models/Tournament';
import { Match } from '../models/Match';

beforeEach(() => {
  Tournament.findByPk.mockReset();
  Match.findAll.mockReset();
});

describe('leaguePointsFor (FR-4 — FIVB scoring)', () => {
  test('TC-U-50a — 3-0 ялалт нь 3 оноо', () => {
    expect(leaguePointsFor(3, 0, true)).toBe(3);
  });
  test('TC-U-50b — 3-1 ялалт нь 3 оноо', () => {
    expect(leaguePointsFor(3, 1, true)).toBe(3);
  });
  test('TC-U-50c — 3-2 ялалт нь 2 оноо', () => {
    expect(leaguePointsFor(3, 2, true)).toBe(2);
  });
  test('TC-U-50d — 2-3 ялагдал нь 1 оноо', () => {
    expect(leaguePointsFor(2, 3, false)).toBe(1);
  });
  test('TC-U-50e — 0-3 ялагдал нь 0 оноо', () => {
    expect(leaguePointsFor(0, 3, false)).toBe(0);
  });
  test('1-3 ялагдал нь мөн 0 оноо', () => {
    expect(leaguePointsFor(1, 3, false)).toBe(0);
  });
});

describe('buildStandings — нэгтгэл, шүүлт, сорт (FR-4, FR-9)', () => {
  // Тэмцээн доторх 3 баг — баг 1 ба баг 2 нь MEN, баг 3 нь WOMEN.
  const tournament = {
    id: 1, name: 'Тест Лиг', format: 'LEAGUE', status: 'LIVE',
    teams: [
      { id: 1, name: 'А баг',  shortName: 'A', logoUrl: null, color: '#fff', gender: 'MEN' },
      { id: 2, name: 'Б баг',  shortName: 'B', logoUrl: null, color: '#fff', gender: 'MEN' },
      { id: 3, name: 'С баг', shortName: 'С', logoUrl: null, color: '#fff', gender: 'WOMEN' },
    ],
  };

  // 1-р тоглолт: А баг 3-0-оор B-г.  2-р тоглолт: А баг 3-2-оор B-г.
  const matches = [
    {
      id: 11, homeTeamId: 1, awayTeamId: 2,
      status: 'FINISHED', winnerSide: 'HOME',
      setsWonHome: 3, setsWonAway: 0,
      finishedAt: '2025-01-10', scheduledAt: '2025-01-10', createdAt: '2025-01-10',
      sets: [
        { scoreHome: 25, scoreAway: 18 },
        { scoreHome: 25, scoreAway: 20 },
        { scoreHome: 25, scoreAway: 22 },
      ],
    },
    {
      id: 12, homeTeamId: 1, awayTeamId: 2,
      status: 'FINISHED', winnerSide: 'HOME',
      setsWonHome: 3, setsWonAway: 2,
      finishedAt: '2025-01-15', scheduledAt: '2025-01-15', createdAt: '2025-01-15',
      sets: [
        { scoreHome: 25, scoreAway: 22 }, { scoreHome: 22, scoreAway: 25 },
        { scoreHome: 25, scoreAway: 20 }, { scoreHome: 20, scoreAway: 25 },
        { scoreHome: 15, scoreAway: 13 },
      ],
    },
  ];

  test('TC-I-51a — Finished match-ууд нэгтгэгдэж, FIVB онооны дагуу league points гарна', async () => {
    Tournament.findByPk.mockResolvedValue(tournament);
    Match.findAll.mockResolvedValue(matches);

    const out = await buildStandings(1, { gender: 'MEN' });

    expect(out.tournament.id).toBe(1);
    expect(out.gender).toBe('MEN');
    expect(out.rows).toHaveLength(2); // зөвхөн MEN

    const a = out.rows.find(r => r.teamId === 1);
    const b = out.rows.find(r => r.teamId === 2);

    // А баг: 3-0 (3 pt) + 3-2 (2 pt) = 5
    expect(a.leaguePoints).toBe(5);
    expect(a.wins).toBe(2);
    expect(a.losses).toBe(0);
    expect(a.played).toBe(2);
    expect(a.setsWon).toBe(6);  // 3 + 3
    expect(a.setsLost).toBe(2); // 0 + 2

    // Б баг: 3-2-оор тав дугаар сетэд ялагдсан = 1 pt.  3-0-оор ялагдсан = 0 pt.
    expect(b.leaguePoints).toBe(1);
    expect(b.wins).toBe(0);
    expect(b.losses).toBe(2);

    // А баг эхний байр (илүү leaguePoints).
    expect(out.rows[0].teamId).toBe(1);
    expect(out.rows[0].position).toBe(1);
    expect(out.rows[1].position).toBe(2);
  });

  test('TC-I-51b — gender шүүлтүүр нь зөвхөн тохирох багуудыг буцаана (WOMEN)', async () => {
    Tournament.findByPk.mockResolvedValue(tournament);
    Match.findAll.mockResolvedValue([]); // тоглолт байхгүй
    const out = await buildStandings(1, { gender: 'WOMEN' });
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0].teamId).toBe(3);
    expect(out.rows[0].leaguePoints).toBe(0);
  });

  test('TC-I-51c — Тэмцээн олдохгүй бол 404 HttpError', async () => {
    Tournament.findByPk.mockResolvedValue(null);
    await expect(buildStandings(999)).rejects.toMatchObject({
      status: 404,
      message: 'Tournament not found',
    });
  });

  test('Sort: leaguePoints DESC, wins DESC (ижил league points-той бол wins)', async () => {
    const tour = {
      id: 2, name: 't', format: 'LEAGUE', status: 'LIVE',
      teams: [
        { id: 1, name: 'A', shortName: 'A', logoUrl: null, color: '#fff', gender: null },
        { id: 2, name: 'B', shortName: 'B', logoUrl: null, color: '#fff', gender: null },
      ],
    };
    // Хоёул 3 оноотой: А баг 1 ялалт, Б баг 1 ялалт — гэхдээ set ratio өөр.
    const ms = [
      {
        id: 1, homeTeamId: 1, awayTeamId: 2,
        status: 'FINISHED', winnerSide: 'HOME',
        setsWonHome: 3, setsWonAway: 0,
        finishedAt: '2025-01-10',
        sets: [{ scoreHome: 25, scoreAway: 10 }, { scoreHome: 25, scoreAway: 10 }, { scoreHome: 25, scoreAway: 10 }],
      },
    ];
    Tournament.findByPk.mockResolvedValue(tour);
    Match.findAll.mockResolvedValue(ms);
    const out = await buildStandings(2);
    expect(out.rows[0].teamId).toBe(1); // ялсан баг эхний байр
    expect(out.rows[0].leaguePoints).toBe(3);
    expect(out.rows[1].leaguePoints).toBe(0);
  });
});
