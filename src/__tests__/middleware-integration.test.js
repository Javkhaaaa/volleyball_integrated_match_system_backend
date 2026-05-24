// TC-I-70..I-74: Express middleware chain дээрх integration test.
// Supertest-ээр бодит HTTP request гаргаж auth + validate + error handler-ийг
// бүхэлд нь шалгана.  DB-руу хандахгүй (хамгийн их  Team.findByPk mock).

jest.mock('../models/Team', () => ({
  Team: { findByPk: jest.fn() },
}));
jest.mock('../models/Match', () => ({
  Match: { findByPk: jest.fn() },
}));

import express from 'express';
import Joi from 'joi';
import request from 'supertest';

import { requireAuth, requireRole, requireTeamOwner } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { errorHandler } from '../middlewares/error-handler';
import { Team } from '../models/Team';

// Helper — build a fresh app with a fake session injected via header.
// Идэвхтэй session нь request header-аас уншигдана (тестэд зөвхөн ашиглана).
function buildApp() {
  const app = express();
  app.use(express.json());

  // Fake session middleware — `x-test-session` header-аас session уншина.
  app.use((req, _res, next) => {
    const raw = req.headers['x-test-session'];
    if (raw) {
      try { req.session = JSON.parse(raw); } catch { req.session = {}; }
    } else {
      req.session = {};
    }
    next();
  });

  app.get('/protected', requireAuth, (req, res) => res.json({ ok: true }));
  app.get('/admin', requireRole('ADMIN'), (req, res) => res.json({ ok: true }));
  app.get('/teams/:id/lock', requireTeamOwner('id'), (req, res) =>
    res.json({ ok: true, id: req.params.id })
  );

  const thingSchema = Joi.object({
    name: Joi.string().min(2).required(),
    count: Joi.number().integer().min(0).required(),
  });
  app.post('/things', validate(thingSchema), (req, res) => res.json({ saved: req.body }));

  app.get('/boom', () => { throw new Error('kaboom'); });

  app.use(errorHandler);
  return app;
}

beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => {
  console.error.mockRestore();
});

describe('Auth middleware end-to-end (FR-2, NFR-S4)', () => {
  test('TC-I-70 — Session-гүй request → 401 JSON', async () => {
    const app = buildApp();
    const r = await request(app).get('/protected');
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: 'Authentication required', details: undefined });
  });

  test('Session-той request → 200', async () => {
    const app = buildApp();
    const r = await request(app)
      .get('/protected')
      .set('x-test-session', JSON.stringify({ userId: 1, role: 'COACH' }));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
  });

  test('TC-I-71 — COACH /admin → 403', async () => {
    const app = buildApp();
    const r = await request(app)
      .get('/admin')
      .set('x-test-session', JSON.stringify({ userId: 1, role: 'COACH' }));
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/Forbidden/);
  });

  test('ADMIN /admin → 200', async () => {
    const app = buildApp();
    const r = await request(app)
      .get('/admin')
      .set('x-test-session', JSON.stringify({ userId: 1, role: 'ADMIN' }));
    expect(r.status).toBe(200);
  });

  test('requireTeamOwner: өөр багт COACH → 403', async () => {
    Team.findByPk.mockResolvedValue({ id: 5, coachId: 999, rosterLocked: false });
    const app = buildApp();
    const r = await request(app)
      .get('/teams/5/lock')
      .set('x-test-session', JSON.stringify({ userId: 42, role: 'COACH' }));
    expect(r.status).toBe(403);
  });

  test('requireTeamOwner: өөрийн багт COACH → 200', async () => {
    Team.findByPk.mockResolvedValue({ id: 5, coachId: 42, rosterLocked: false });
    const app = buildApp();
    const r = await request(app)
      .get('/teams/5/lock')
      .set('x-test-session', JSON.stringify({ userId: 42, role: 'COACH' }));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, id: '5' });
  });
});

describe('Validate + error handler (FR-5, FR-2)', () => {
  test('TC-I-72 — Алдаатай payload → 400 + details', async () => {
    const app = buildApp();
    const r = await request(app)
      .post('/things')
      .send({ name: 'a', count: -1 });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('Validation error');
    expect(Array.isArray(r.body.details)).toBe(true);
    expect(r.body.details.length).toBeGreaterThanOrEqual(2);
  });

  test('TC-I-73 — Зөв payload → 200, body cleaned', async () => {
    const app = buildApp();
    const r = await request(app)
      .post('/things')
      .send({ name: 'Жавхлан', count: 5, extra: 'should-strip' });
    expect(r.status).toBe(200);
    expect(r.body.saved).toEqual({ name: 'Жавхлан', count: 5 });
    expect(r.body.saved).not.toHaveProperty('extra');
  });
});

describe('errorHandler catches unhandled throws (FR-2)', () => {
  test('TC-I-74 — throw → 500 Internal server error', async () => {
    const app = buildApp();
    const r = await request(app).get('/boom');
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ error: 'Internal server error' });
  });
});
