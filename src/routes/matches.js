import { Router } from 'express';
import Joi from 'joi';
import { Match, MATCH_STATUS } from '../models/Match';
import { MatchSet } from '../models/Set';
import { Team } from '../models/Team';
import { Player } from '../models/Player';
import { Rally } from '../mongodb/Rally';
import { validate } from '../middlewares/validate';
import { requireAuth, requireAdmin, requireMatchStatistician } from '../middlewares/auth';
import { httpError } from '../core/errors';
import {
  createMatch, startMatch, recordEvent, substitute, stepBackLast, buildScoreboard, startNextSet,
} from '../services/match';
import { buildMatchStats } from '../services/stats';
import { pdfMatchReport, xlsxMatchReport } from '../services/report';
import { publishScoreboard } from '../realtime/publisher';
import { SIDE } from '../domain/rules';

const router = Router();

// --- listing / fetching ----------------------------------------------------

router.get('/', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.tournamentId) where.tournamentId = req.query.tournamentId;
    if (req.query.status) where.status = req.query.status;
    const limit = req.query.limit ? Math.min(parseInt(req.query.limit, 10), 100) : undefined;
    // Smart sort: finished matches by finishedAt desc; everything else by
    // scheduledAt asc (upcoming first), with a fallback to createdAt desc.
    let order;
    if (req.query.status === 'FINISHED') {
      order = [['finishedAt', 'DESC'], ['scheduledAt', 'DESC']];
    } else if (req.query.status === 'SCHEDULED') {
      order = [['scheduledAt', 'ASC'], ['createdAt', 'ASC']];
    } else {
      order = [['scheduledAt', 'DESC'], ['createdAt', 'DESC']];
    }
    const matches = await Match.findAll({
      where, order, limit,
      include: [
        { model: Team, as: 'homeTeam' },
        { model: Team, as: 'awayTeam' },
        { model: MatchSet, as: 'sets', required: false },
      ],
    });
    res.json({ matches });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const snap = await buildScoreboard(req.params.id);
    if (!snap) throw httpError(404, 'Match not found');
    res.json(snap);
  } catch (e) { next(e); }
});

router.get('/:id/play-by-play', async (req, res, next) => {
  try {
    const matchId = parseInt(req.params.id, 10);
    const setNumber = req.query.setNumber ? parseInt(req.query.setNumber, 10) : null;
    const where = { matchId };
    if (setNumber) where.setNumber = setNumber;
    const rallies = await Rally.find(where).sort({ setNumber: 1, rallyNumber: 1 }).lean();
    res.json({ rallies });
  } catch (e) { next(e); }
});

// Aggregate stats: per-player + team totals (UC-011)
router.get('/:id/stats', async (req, res, next) => {
  try {
    const data = await buildMatchStats(parseInt(req.params.id, 10));
    res.json(data);
  } catch (e) { next(e); }
});

// PDF report (UC-013) — auth-gated. Live scoreboards stay public, but the
// full per-player report is a tactical artefact: viewers must at least be
// signed in (UNASSIGNED is fine, blocks anonymous scraping).
router.get('/:id/report.pdf', requireAuth, async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="match-${req.params.id}-report.pdf"`);
    await pdfMatchReport(parseInt(req.params.id, 10), res);
  } catch (e) { next(e); }
});

// Excel report (UC-013) — same gating as the PDF.
router.get('/:id/report.xlsx', requireAuth, async (req, res, next) => {
  try {
    await xlsxMatchReport(parseInt(req.params.id, 10), res);
  } catch (e) { next(e); }
});

// --- mutations -------------------------------------------------------------

const createSchema = Joi.object({
  tournamentId: Joi.number().integer().allow(null),
  homeTeamId: Joi.number().integer().required(),
  awayTeamId: Joi.number().integer().required(),
  scheduledAt: Joi.date().iso().allow(null),
  statisticianId: Joi.number().integer().allow(null),
  venue: Joi.string().max(200).allow('', null),
  description: Joi.string().allow('', null),
});

router.post('/', requireAdmin, validate(createSchema), async (req, res, next) => {
  try {
    const m = await createMatch(req.body);
    res.status(201).json({ match: m });
  } catch (e) { next(e); }
});

const startSchema = Joi.object({
  lineupHome: Joi.array().items(Joi.number().integer()).length(6).required(),
  lineupAway: Joi.array().items(Joi.number().integer()).length(6).required(),
  liberoHome: Joi.number().integer().allow(null),
  liberoAway: Joi.number().integer().allow(null),
  servingSide: Joi.string().valid(SIDE.HOME, SIDE.AWAY).default(SIDE.HOME),
});

router.post('/:id/start', requireMatchStatistician('id'), validate(startSchema), async (req, res, next) => {
  try {
    const result = await startMatch(parseInt(req.params.id, 10), {
      ...req.body,
      statisticianId: req.session.userId,
    });
    publishScoreboard(req.params.id).catch(() => {});
    res.json({ match: result.match, set: result.set });
  } catch (e) { next(e); }
});

router.post('/:id/start-next-set', requireMatchStatistician('id'), validate(startSchema), async (req, res, next) => {
  try {
    const result = await startNextSet(parseInt(req.params.id, 10), req.body);
    publishScoreboard(req.params.id).catch(() => {});
    res.json({ match: result.match, set: result.set });
  } catch (e) { next(e); }
});

const eventSchema = Joi.object({
  type: Joi.string().valid('SERVE', 'RECEPTION', 'SET', 'ATTACK', 'BLOCK', 'DIG', 'BHE').required(),
  result: Joi.string().required(),
  actorSide: Joi.string().valid(SIDE.HOME, SIDE.AWAY).required(),
  playerId: Joi.number().integer().required(),
  receptionQuality: Joi.number().integer().min(0).max(3),
  attackZone: Joi.number().integer(),
  notes: Joi.string().max(300),
});

router.post('/:id/events', requireMatchStatistician('id'), validate(eventSchema), async (req, res, next) => {
  try {
    const result = await recordEvent(parseInt(req.params.id, 10), req.body);
    publishScoreboard(req.params.id).catch(() => {});
    res.status(201).json(result);
  } catch (e) { next(e); }
});

const subSchema = Joi.object({
  side: Joi.string().valid(SIDE.HOME, SIDE.AWAY).required(),
  courtPlayerId: Joi.number().integer().required(),
  benchPlayerId: Joi.number().integer().required(),
});

router.post('/:id/substitute', requireMatchStatistician('id'), validate(subSchema), async (req, res, next) => {
  try {
    const result = await substitute(parseInt(req.params.id, 10), req.body);
    publishScoreboard(req.params.id).catch(() => {});
    res.json(result);
  } catch (e) { next(e); }
});

router.post('/:id/step-back', requireMatchStatistician('id'), async (req, res, next) => {
  try {
    const result = await stepBackLast(parseInt(req.params.id, 10));
    publishScoreboard(req.params.id).catch(() => {});
    res.json(result);
  } catch (e) { next(e); }
});

// Admin assigns / re-assigns the statistician for a match.
router.patch('/:id/statistician', requireAdmin, validate(Joi.object({
  statisticianId: Joi.number().integer().allow(null).required(),
})), async (req, res, next) => {
  try {
    const m = await Match.findByPk(req.params.id);
    if (!m) throw httpError(404, 'Match not found');
    m.statisticianId = req.body.statisticianId;
    await m.save();
    res.json({ match: m });
  } catch (e) { next(e); }
});

export default router;
