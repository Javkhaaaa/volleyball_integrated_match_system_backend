import { Router } from 'express';
import Joi from 'joi';
import { Op } from 'sequelize';
import { Player } from '../models/Player';
import { Team } from '../models/Team';
import { PlayerCareerStatistic } from '../models/PlayerCareerStatistic';
import { PlayerTournamentStatistic } from '../models/PlayerTournamentStatistic';
import { PlayerMatchStatistic } from '../models/PlayerMatchStatistic';
import { Match } from '../models/Match';
import { Tournament } from '../models/Tournament';
import { validate } from '../middlewares/validate';
import { requireAdmin } from '../middlewares/auth';
import { buildPlayerStats } from '../services/stats';
import { httpError } from '../core/errors';

const router = Router();

// Public list — used by the homepage Featured Players section. We default
// to featured-only because a global "all players" list is large and not
// useful from the homepage.
router.get('/', async (req, res, next) => {
  try {
    const where = { isActive: true };
    if (req.query.featured === 'true') where.isFeatured = true;
    if (req.query.q) where.fullName = { [Op.like]: `%${req.query.q}%` };
    const players = await Player.findAll({
      where,
      include: [{ model: Team, attributes: ['id', 'name', 'shortName', 'logoUrl', 'color'] }],
      order: [['isFeatured', 'DESC'], ['featuredOrder', 'ASC'], ['fullName', 'ASC']],
      limit: parseInt(req.query.limit, 10) || 50,
    });
    res.json({ players });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const p = await Player.findByPk(req.params.id, {
      include: [{ model: Team, attributes: ['id', 'name', 'shortName', 'logoUrl', 'color'] }],
    });
    if (!p) throw httpError(404, 'Player not found');
    res.json({ player: p });
  } catch (e) { next(e); }
});

// Career stats (UC-010, UC-016) — public, used by viewer + coach views.
// Legacy: aggregates on-demand from MongoDB rallies.
router.get('/:id/stats', async (req, res, next) => {
  try {
    const data = await buildPlayerStats(
      parseInt(req.params.id, 10),
      { tournamentId: req.query.tournamentId ? parseInt(req.query.tournamentId, 10) : undefined },
    );
    res.json(data);
  } catch (e) { next(e); }
});

// Career-level aggregate read directly from PlayerCareerStatistic table.
// Updated whenever a match the player participated in transitions to
// FINISHED (services/stats-persistence.js → persistCareerStats).
router.get('/:id/career-stats', async (req, res, next) => {
  try {
    const playerId = parseInt(req.params.id, 10);
    const player = await Player.findByPk(playerId, {
      include: [{ model: Team, attributes: ['id', 'name', 'shortName', 'logoUrl', 'color'] }],
    });
    if (!player) throw httpError(404, 'Player not found');
    const career = await PlayerCareerStatistic.findOne({ where: { playerId } });
    res.json({ player, career });
  } catch (e) { next(e); }
});

// Tournament-level aggregate, optionally scoped to one tournament. With no
// tournamentId query, lists every tournament the player has appeared in.
router.get('/:id/tournament-stats', async (req, res, next) => {
  try {
    const playerId = parseInt(req.params.id, 10);
    const where = { playerId };
    if (req.query.tournamentId) {
      where.tournamentId = parseInt(req.query.tournamentId, 10);
    }
    const rows = await PlayerTournamentStatistic.findAll({
      where,
      include: [{ model: Tournament, attributes: ['id', 'name', 'startDate', 'endDate', 'status'] }],
      order: [[Tournament, 'startDate', 'DESC']],
    });
    res.json({ tournamentStats: rows });
  } catch (e) { next(e); }
});

// Match log for a player — used by Player profile page's "matches"
// tab. Returns one row per match the player has stats in.
router.get('/:id/match-log', async (req, res, next) => {
  try {
    const playerId = parseInt(req.params.id, 10);
    const rows = await PlayerMatchStatistic.findAll({
      where: { playerId },
      include: [{
        model: Match,
        include: [
          { model: Team, as: 'homeTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
          { model: Team, as: 'awayTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
          { model: Tournament, attributes: ['id', 'name'] },
        ],
      }],
      order: [[Match, 'scheduledAt', 'DESC']],
      limit: parseInt(req.query.limit, 10) || 30,
    });
    res.json({ matchLog: rows });
  } catch (e) { next(e); }
});

router.patch('/:id/featured', requireAdmin, validate(Joi.object({
  isFeatured: Joi.boolean().required(),
  featuredOrder: Joi.number().integer().min(0),
  spotlightNote: Joi.string().max(200).allow('', null),
})), async (req, res, next) => {
  try {
    const p = await Player.findByPk(req.params.id);
    if (!p) throw httpError(404, 'Player not found');
    p.isFeatured = req.body.isFeatured;
    if (req.body.featuredOrder != null) p.featuredOrder = req.body.featuredOrder;
    if (req.body.spotlightNote !== undefined) p.spotlightNote = req.body.spotlightNote;
    await p.save();
    res.json({ player: p });
  } catch (e) { next(e); }
});

export default router;
