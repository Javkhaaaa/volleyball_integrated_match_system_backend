import { Router } from 'express';
import Joi from 'joi';
import { Op } from 'sequelize';
import { Team, TEAM_GENDERS } from '../models/Team';
import { Player } from '../models/Player';
import { Match } from '../models/Match';
import { Tournament } from '../models/Tournament';
import { TeamCareerStatistic } from '../models/TeamCareerStatistic';
import { TeamTournamentStatistic } from '../models/TeamTournamentStatistic';
import { validate } from '../middlewares/validate';
import { requireAdmin, requireAuth, requireTeamOwner } from '../middlewares/auth';
import { User } from '../models/User';
import { singleImage } from '../middlewares/upload';
import { uploadBuffer, destroyByPublicId } from '../services/storage/cloudinary';
import { buildTeamStats } from '../services/stats';
import { env } from '../config/env';
import { httpError } from '../core/errors';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.tournamentId) where.tournamentId = req.query.tournamentId;
    if (req.query.featured === 'true') where.isFeatured = true;
    if (req.query.coachId) where.coachId = parseInt(req.query.coachId, 10);
    if (req.query.mine === 'true' && req.session?.userId) {
      where.coachId = req.session.userId;
    }
    if (TEAM_GENDERS.includes(req.query.gender)) where.gender = req.query.gender;
    const teams = await Team.findAll({
      where,
      order: [['isFeatured', 'DESC'], ['featuredOrder', 'ASC'], ['name', 'ASC']],
      include: [{ model: User, as: 'coach', attributes: ['id', 'name', 'email', 'picture'] }],
    });
    res.json({ teams });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id, {
      include: [
        { model: Player, as: 'players' },
        { model: User, as: 'coach', attributes: ['id', 'name', 'email', 'picture'] },
      ],
    });
    if (!t) throw httpError(404, 'Team not found');
    res.json({ team: t });
  } catch (e) { next(e); }
});

// Team aggregate stats (UC-011) — on-demand aggregation from MongoDB.
router.get('/:id/stats', async (req, res, next) => {
  try {
    const data = await buildTeamStats(
      parseInt(req.params.id, 10),
      { tournamentId: req.query.tournamentId ? parseInt(req.query.tournamentId, 10) : undefined },
    );
    res.json(data);
  } catch (e) { next(e); }
});

// Career-level totals (read from TeamCareerStatistic — populated by
// stats-persistence whenever a match finishes).
router.get('/:id/career-stats', async (req, res, next) => {
  try {
    const teamId = parseInt(req.params.id, 10);
    const team = await Team.findByPk(teamId, {
      include: [{ model: User, as: 'coach', attributes: ['id', 'name', 'picture'] }],
    });
    if (!team) throw httpError(404, 'Team not found');
    const career = await TeamCareerStatistic.findOne({ where: { teamId } });
    res.json({ team, career });
  } catch (e) { next(e); }
});

// Per-tournament aggregates. Empty result means the team hasn't played
// any finished matches in that tournament yet.
router.get('/:id/tournament-stats', async (req, res, next) => {
  try {
    const teamId = parseInt(req.params.id, 10);
    const where = { teamId };
    if (req.query.tournamentId) {
      where.tournamentId = parseInt(req.query.tournamentId, 10);
    }
    const rows = await TeamTournamentStatistic.findAll({
      where,
      include: [{ model: Tournament, attributes: ['id', 'name', 'startDate', 'endDate', 'status'] }],
      order: [[Tournament, 'startDate', 'DESC']],
    });
    res.json({ tournamentStats: rows });
  } catch (e) { next(e); }
});

// Team matches (public). All matches the team played in.
router.get('/:id/matches', async (req, res, next) => {
  try {
    const teamId = parseInt(req.params.id, 10);
    const matches = await Match.findAll({
      where: { [Op.or]: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
      order: [['scheduledAt', 'DESC']],
      include: [
        { model: Team, as: 'homeTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
        { model: Team, as: 'awayTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
      ],
    });
    res.json({ matches });
  } catch (e) { next(e); }
});

const teamSchema = Joi.object({
  name: Joi.string().min(2).max(160).required(),
  shortName: Joi.string().max(20).allow('', null),
  color: Joi.string().max(20).allow('', null),
  logoUrl: Joi.string().max(500).allow('', null),
  tournamentId: Joi.number().integer().allow(null),
  coachId: Joi.number().integer().allow(null),
  gender: Joi.string().valid(...TEAM_GENDERS).allow(null),
  isFeatured: Joi.boolean().default(false),
  featuredOrder: Joi.number().integer().min(0).default(0),
  isActive: Joi.boolean().default(true),
  rosterLocked: Joi.boolean().default(false),
});

router.post('/', requireAdmin, validate(teamSchema), async (req, res, next) => {
  try {
    const t = await Team.create(req.body);
    res.status(201).json({ team: t });
  } catch (e) { next(e); }
});

router.put('/:id', requireAdmin, validate(teamSchema), async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Team not found');
    await t.update(req.body);
    res.json({ team: t });
  } catch (e) { next(e); }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id, { include: [{ model: Player, as: 'players' }] });
    if (!t) throw httpError(404, 'Team not found');
    // Best-effort cleanup of cloud assets before SQL delete.
    if (t.logoPublicId) destroyByPublicId(t.logoPublicId);
    (t.players || []).forEach((p) => {
      if (p.photoPublicId) destroyByPublicId(p.photoPublicId);
    });
    await Player.destroy({ where: { teamId: t.id } });
    await t.destroy();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// --- Logo upload (admin OR coach of this team) -------------------------
router.post('/:id/logo', requireAuth, requireTeamOwner('id'), singleImage, async (req, res, next) => {
  try {
    const team = await Team.findByPk(req.params.id);
    if (!team) throw httpError(404, 'Team not found');
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/teams`,
      publicId: `team-${team.id}`,
    });
    const previousPublicId = team.logoPublicId;
    team.logoUrl = result.secureUrl;
    team.logoPublicId = result.publicId;
    await team.save();
    // Cloudinary's overwrite=true replaces the asset under the same publicId
    // for free; only destroy the old one if it had a different id (rare —
    // happens if the publicId scheme ever changes).
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({ team });
  } catch (e) { next(e); }
});

router.delete('/:id/logo', requireAuth, requireTeamOwner('id'), async (req, res, next) => {
  try {
    const team = await Team.findByPk(req.params.id);
    if (!team) throw httpError(404, 'Team not found');
    if (team.logoPublicId) await destroyByPublicId(team.logoPublicId);
    team.logoUrl = null;
    team.logoPublicId = null;
    await team.save();
    res.json({ team });
  } catch (e) { next(e); }
});

// Admin-only roster lock / unlock. Locking freezes the team's coach out
// of all mutations (roster, logo, metadata). Admin can still edit anything.
router.patch('/:id/lock', requireAdmin, validate(Joi.object({
  locked: Joi.boolean().required(),
})), async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Team not found');
    t.rosterLocked = !!req.body.locked;
    t.rosterLockedAt = req.body.locked ? new Date() : null;
    await t.save();
    res.json({ team: t });
  } catch (e) { next(e); }
});

// Assign / unassign tournament (admin only). Pass tournamentId=null to
// remove the team from its current tournament.
router.patch('/:id/tournament', requireAdmin, validate(Joi.object({
  tournamentId: Joi.number().integer().allow(null).required(),
})), async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Team not found');
    if (req.body.tournamentId != null) {
      const tour = await Tournament.findByPk(req.body.tournamentId);
      if (!tour) throw httpError(400, 'Tournament not found');
    }
    t.tournamentId = req.body.tournamentId;
    await t.save();
    res.json({ team: t });
  } catch (e) { next(e); }
});

// Assign / unassign coach (admin only). Pass coachId=null to unassign.
router.patch('/:id/coach', requireAdmin, validate(Joi.object({
  coachId: Joi.number().integer().allow(null).required(),
})), async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Team not found');
    if (req.body.coachId != null) {
      const coach = await User.findByPk(req.body.coachId);
      if (!coach || !coach.isActive) throw httpError(400, 'Coach not found or inactive');
      // Soft check — admin can assign anyone but warn for sanity.
      // Allow ADMIN/COACH role assignment (admin might want to assign themselves).
    }
    t.coachId = req.body.coachId;
    await t.save();
    res.json({ team: t });
  } catch (e) { next(e); }
});

// Toggle team featured flag
router.patch('/:id/featured', requireAdmin, validate(Joi.object({
  isFeatured: Joi.boolean().required(),
  featuredOrder: Joi.number().integer().min(0),
})), async (req, res, next) => {
  try {
    const t = await Team.findByPk(req.params.id);
    if (!t) throw httpError(404, 'Team not found');
    t.isFeatured = req.body.isFeatured;
    if (req.body.featuredOrder != null) t.featuredOrder = req.body.featuredOrder;
    await t.save();
    res.json({ team: t });
  } catch (e) { next(e); }
});

// Players nested under teams
const playerSchema = Joi.object({
  jerseyNumber: Joi.number().integer().min(0).max(99).required(),
  fullName: Joi.string().min(2).max(160).required(),
  position: Joi.string().max(8).allow('', null),
  isLibero: Joi.boolean().default(false),
  isActive: Joi.boolean().default(true),
  isFeatured: Joi.boolean().default(false),
  featuredOrder: Joi.number().integer().min(0).default(0),
  spotlightNote: Joi.string().max(200).allow('', null),
});

router.post('/:id/players', requireAuth, requireTeamOwner('id'), validate(playerSchema), async (req, res, next) => {
  try {
    const team = await Team.findByPk(req.params.id);
    if (!team) throw httpError(404, 'Team not found');
    const player = await Player.create({ ...req.body, teamId: team.id });
    res.status(201).json({ player });
  } catch (e) { next(e); }
});

router.put('/:id/players/:playerId', requireAuth, requireTeamOwner('id'), validate(playerSchema), async (req, res, next) => {
  try {
    const player = await Player.findOne({ where: { id: req.params.playerId, teamId: req.params.id } });
    if (!player) throw httpError(404, 'Player not found');
    await player.update(req.body);
    res.json({ player });
  } catch (e) { next(e); }
});

router.delete('/:id/players/:playerId', requireAuth, requireTeamOwner('id'), async (req, res, next) => {
  try {
    const player = await Player.findOne({ where: { id: req.params.playerId, teamId: req.params.id } });
    if (!player) throw httpError(404, 'Player not found');
    if (player.photoPublicId) destroyByPublicId(player.photoPublicId);
    await player.destroy();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// --- Player photo upload (auth) -------------------------------------------
router.post('/:id/players/:playerId/photo', requireAuth, requireTeamOwner('id'), singleImage, async (req, res, next) => {
  try {
    const player = await Player.findOne({ where: { id: req.params.playerId, teamId: req.params.id } });
    if (!player) throw httpError(404, 'Player not found');
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/players`,
      publicId: `player-${player.id}`,
    });
    const previousPublicId = player.photoPublicId;
    player.photoUrl = result.secureUrl;
    player.photoPublicId = result.publicId;
    await player.save();
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({ player });
  } catch (e) { next(e); }
});

router.delete('/:id/players/:playerId/photo', requireAuth, requireTeamOwner('id'), async (req, res, next) => {
  try {
    const player = await Player.findOne({ where: { id: req.params.playerId, teamId: req.params.id } });
    if (!player) throw httpError(404, 'Player not found');
    if (player.photoPublicId) await destroyByPublicId(player.photoPublicId);
    player.photoUrl = null;
    player.photoPublicId = null;
    await player.save();
    res.json({ player });
  } catch (e) { next(e); }
});

export default router;
