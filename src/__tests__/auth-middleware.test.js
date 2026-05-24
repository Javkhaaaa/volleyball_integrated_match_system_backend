// TC-U-20..U-24: RBAC middleware тестүүд (FR-2, FR-3, NFR-S4, UC-002, UC-004).
// Team / Match model-ийг jest mock-оор орлуулна.

jest.mock('../models/Team', () => ({
  Team: { findByPk: jest.fn() },
}));
jest.mock('../models/Match', () => ({
  Match: { findByPk: jest.fn() },
}));

import {
  requireAuth, requireRole, requireAdmin,
  requireTeamOwner, requireMatchStatistician,
} from '../middlewares/auth';
import { Team } from '../models/Team';
import { Match } from '../models/Match';
import { HttpError } from '../core/errors';

const mkReq = (session, params = {}) => ({ session, params });
const mkNext = () => jest.fn();

beforeEach(() => {
  Team.findByPk.mockReset();
  Match.findByPk.mockReset();
});

describe('requireAuth (FR-2)', () => {
  test('TC-U-20a — session байхгүй → 401', () => {
    const next = mkNext();
    requireAuth({}, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(401);
  });

  test('TC-U-20b — session.userId байгаа → next() алдаагүй', () => {
    const next = mkNext();
    requireAuth({ session: { userId: 1 } }, {}, next);
    expect(next).toHaveBeenCalledWith();
  });
});

describe('requireRole (NFR-S4, UC-002)', () => {
  test('TC-U-21a — session байхгүй → 401', () => {
    const next = mkNext();
    requireRole('ADMIN')({}, {}, next);
    expect(next.mock.calls[0][0].status).toBe(401);
  });

  test('TC-U-21b — буруу role → 403', () => {
    const next = mkNext();
    requireRole('ADMIN')(mkReq({ userId: 5, role: 'COACH' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });

  test('TC-U-21c — зөв role → next()', () => {
    const next = mkNext();
    requireRole('ADMIN')(mkReq({ userId: 5, role: 'ADMIN' }), {}, next);
    expect(next).toHaveBeenCalledWith();
  });

  test('TC-U-22 — олон role-той хувилбар: COACH-ыг зөвшөөрнө', () => {
    const next = mkNext();
    requireRole('ADMIN', 'COACH')(mkReq({ userId: 5, role: 'COACH' }), {}, next);
    expect(next).toHaveBeenCalledWith();
  });

  test('requireAdmin нь requireRole("ADMIN")-тай тэнцүү', () => {
    const next = mkNext();
    requireAdmin(mkReq({ userId: 5, role: 'STATISTICIAN' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });
});

describe('requireTeamOwner (FR-3, NFR-S4)', () => {
  const owner = requireTeamOwner('id');

  test('TC-U-23a — Login хийгээгүй → 401', async () => {
    const next = mkNext();
    await owner({ session: {}, params: { id: '1' } }, {}, next);
    expect(next.mock.calls[0][0].status).toBe(401);
  });

  test('TC-U-23b — ADMIN бол шууд next()', async () => {
    const next = mkNext();
    await owner(mkReq({ userId: 1, role: 'ADMIN' }, { id: '99' }), {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(Team.findByPk).not.toHaveBeenCalled();
  });

  test('TC-U-23c — COACH өөрийн багт → next()', async () => {
    Team.findByPk.mockResolvedValue({ id: 7, coachId: 42, rosterLocked: false });
    const next = mkNext();
    await owner(mkReq({ userId: 42, role: 'COACH' }, { id: '7' }), {}, next);
    expect(next).toHaveBeenCalledWith();
  });

  test('TC-U-23d — COACH өөр багт → 403', async () => {
    Team.findByPk.mockResolvedValue({ id: 7, coachId: 99, rosterLocked: false });
    const next = mkNext();
    await owner(mkReq({ userId: 42, role: 'COACH' }, { id: '7' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });

  test('TC-U-23e — Roster locked → 403 (тусгай мессеж)', async () => {
    Team.findByPk.mockResolvedValue({ id: 7, coachId: 42, rosterLocked: true });
    const next = mkNext();
    await owner(mkReq({ userId: 42, role: 'COACH' }, { id: '7' }), {}, next);
    const err = next.mock.calls[0][0];
    expect(err.status).toBe(403);
    expect(err.message).toMatch(/түгжиг/);
  });

  test('TC-U-23f — Баг олдохгүй → 404', async () => {
    Team.findByPk.mockResolvedValue(null);
    const next = mkNext();
    await owner(mkReq({ userId: 42, role: 'COACH' }, { id: '7' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(404);
  });

  test('STATISTICIAN зэрэг бусад role → 403 (хязгаар)', async () => {
    const next = mkNext();
    await owner(mkReq({ userId: 42, role: 'STATISTICIAN' }, { id: '7' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });
});

describe('requireMatchStatistician (UC-004, NFR-S4)', () => {
  const guard = requireMatchStatistician('id');

  test('TC-U-24a — ADMIN бол шууд next() (тоглолт олохгүй ч гэсэн)', async () => {
    const next = mkNext();
    await guard(mkReq({ userId: 1, role: 'ADMIN' }, { id: '99' }), {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(Match.findByPk).not.toHaveBeenCalled();
  });

  test('TC-U-24b — Өөр статистикчид оноогдсон тоглолт → 403', async () => {
    Match.findByPk.mockResolvedValue({ id: 5, statisticianId: 999 });
    const next = mkNext();
    await guard(mkReq({ userId: 42, role: 'STATISTICIAN' }, { id: '5' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });

  test('TC-U-24c — Auto-claim хийхгүй: статистикч оноогдоогүй → 403', async () => {
    Match.findByPk.mockResolvedValue({ id: 5, statisticianId: null });
    const next = mkNext();
    await guard(mkReq({ userId: 42, role: 'STATISTICIAN' }, { id: '5' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });

  test('TC-U-24d — Зөв статистикч → next()', async () => {
    Match.findByPk.mockResolvedValue({ id: 5, statisticianId: 42 });
    const next = mkNext();
    await guard(mkReq({ userId: 42, role: 'STATISTICIAN' }, { id: '5' }), {}, next);
    expect(next).toHaveBeenCalledWith();
  });

  test('Тоглолт олдохгүй → 404', async () => {
    Match.findByPk.mockResolvedValue(null);
    const next = mkNext();
    await guard(mkReq({ userId: 42, role: 'STATISTICIAN' }, { id: '5' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(404);
  });

  test('COACH role → 403 (зөвшөөрөгдөхгүй)', async () => {
    const next = mkNext();
    await guard(mkReq({ userId: 42, role: 'COACH' }, { id: '5' }), {}, next);
    expect(next.mock.calls[0][0].status).toBe(403);
  });
});
