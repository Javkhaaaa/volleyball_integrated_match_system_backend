import { Router } from 'express';
import Joi from 'joi';
import { Tournament, TOURNAMENT_STATUS } from '../models/Tournament';
import { Team } from '../models/Team';
import { Match } from '../models/Match';
import { Player } from '../models/Player';
import { User } from '../models/User';
import { PlayerTournamentStatistic } from '../models/PlayerTournamentStatistic';
import { validate } from '../middlewares/validate';
import { requireAdmin } from '../middlewares/auth';
import { singleImage } from '../middlewares/upload';
import { uploadBuffer, destroyByPublicId } from '../services/storage/cloudinary';
import { env } from '../config/env';
import { httpError } from '../core/errors';
import { buildStandings } from '../services/standings';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.featured === 'true') where.isFeatured = true;
    if (req.query.status) where.status = req.query.status;
    const items = await Tournament.findAll({
      where,
      order: [
        ['isFeatured', 'DESC'],
        ['featuredOrder', 'ASC'],
        ['createdAt', 'DESC'],
      ],
    });
    res.json({ tournaments: items });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const t = await Tournament.findByPk(req.params.id, {
      include: [{
        model: Team, as: 'teams',
        include: [{ model: User, as: 'coach', attributes: ['id', 'name', 'picture'] }],
      }],
    });
    if (!t) throw httpError(404, 'Tournament not found');
    res.json({ tournament: t });
  } catch (e) { next(e); }
});

// Tournament matches (public). Used by the public TournamentDetailPage.
router.get('/:id/matches', async (req, res, next) => {
  try {
    const matches = await Match.findAll({
      where: { tournamentId: req.params.id },
      order: [
        ['scheduledAt', 'ASC'],
        ['createdAt', 'ASC'],
      ],
      include: [
        { model: Team, as: 'homeTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
        { model: Team, as: 'awayTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
      ],
    });
    res.json({ matches });
  } catch (e) { next(e); }
});

// Round-robin / league standings (public). Computed on-demand.
router.get('/:id/standings', async (req, res, next) => {
  try {
    const data = await buildStandings(
      parseInt(req.params.id, 10),
      { gender: req.query.gender },
    );
    res.json(data);
  } catch (e) { next(e); }
});

// Top players within a tournament. Reads from PlayerTournamentStatistic,
// returns the leaders by metric (default: total_points). Used by the
// Statistics tab.
const LEADERBOARD_METRICS = [
  'totalPoints',       // Best Scorer
  'attackSuccesses',   // Best Attacker
  'blockSuccesses',    // Best Blocker
  'serveSuccesses',    // Best Server (aces)
  'setSuccesses',      // Best Setter (good sets)
  'digSuccesses',      // Best Digger
  'receptionSuccesses',// Best Receiver
];

router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const tournamentId = parseInt(req.params.id, 10);
    const metric = LEADERBOARD_METRICS.includes(req.query.metric) ? req.query.metric : 'totalPoints';
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 50);

    const teamWhere = {};
    if (['MEN', 'WOMEN'].includes(req.query.gender)) teamWhere.gender = req.query.gender;

    const rows = await PlayerTournamentStatistic.findAll({
      where: { tournamentId },
      include: [{
        model: Player,
        required: true,
        include: [{
          model: Team,
          required: Object.keys(teamWhere).length > 0,
          where: Object.keys(teamWhere).length > 0 ? teamWhere : undefined,
          attributes: ['id', 'name', 'shortName', 'logoUrl', 'gender'],
        }],
      }],
      order: [[metric, 'DESC']],
      limit,
    });
    res.json({ leaderboard: rows, metric, gender: req.query.gender || null });
  } catch (e) { next(e); }
});

const baseSchema = Joi.object({
  name: Joi.string().min(2).max(160).required(),
  format: Joi.string().max(60).allow('', null),
  description: Joi.string().allow('', null),
  location: Joi.string().max(200).allow('', null),
  startDate: Joi.date().iso().allow(null),
  endDate: Joi.date().iso().allow(null),
  status: Joi.string().valid(...Object.values(TOURNAMENT_STATUS)).default('DRAFT'),
  isFeatured: Joi.boolean().default(false),
  featuredOrder: Joi.number().integer().min(0).default(0),
});

router.post('/', requireAdmin, validate(baseSchema), async (req, res, next) => {
  try {
    const t = await Tournament.create(req.body);
    res.status(201).json({ tournament: t });
  } catch (e) { next(e); }
});

router.put('/:id', requireAdmin, validate(baseSchema), async (req, res, next) => {
  try {
    const t = await Tournament.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Tournament not found');
    await t.update(req.body);
    res.json({ tournament: t });
  } catch (e) { next(e); }
});

router.patch('/:id/featured', requireAdmin, validate(Joi.object({
  isFeatured: Joi.boolean().required(),
  featuredOrder: Joi.number().integer().min(0),
})), async (req, res, next) => {
  try {
    const t = await Tournament.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Tournament not found');
    t.isFeatured = req.body.isFeatured;
    if (req.body.featuredOrder != null) t.featuredOrder = req.body.featuredOrder;
    await t.save();
    res.json({ tournament: t });
  } catch (e) { next(e); }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const t = await Tournament.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Tournament not found');
    if (t.bannerPublicId) destroyByPublicId(t.bannerPublicId);
    await t.destroy();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/:id/banner', requireAdmin, singleImage, async (req, res, next) => {
  try {
    const t = await Tournament.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Tournament not found');
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/tournaments`,
      publicId: `tournament-${t.id}`,
    });
    const previousPublicId = t.bannerPublicId;
    t.bannerUrl = result.secureUrl;
    t.bannerPublicId = result.publicId;
    await t.save();
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({ tournament: t });
  } catch (e) { next(e); }
});

router.delete('/:id/banner', requireAdmin, async (req, res, next) => {
  try {
    const t = await Tournament.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Tournament not found');
    if (t.bannerPublicId) await destroyByPublicId(t.bannerPublicId);
    t.bannerUrl = null;
    t.bannerPublicId = null;
    await t.save();
    res.json({ tournament: t });
  } catch (e) { next(e); }
});

export default router;
