// Tournament-team registration: coach applies to enter their team into a
// tournament; admin approves or rejects. On approve we set Team.tournamentId
// so the team appears in the tournament roster + standings.

import { Router } from 'express';
import Joi from 'joi';
import { TournamentRegistration, REGISTRATION_STATUS } from '../models/TournamentRegistration';
import { Tournament } from '../models/Tournament';
import { Team } from '../models/Team';
import { User, ROLES } from '../models/User';
import { validate } from '../middlewares/validate';
import { requireAuth, requireAdmin } from '../middlewares/auth';
import { httpError } from '../core/errors';

const router = Router();

// ---- LIST endpoints ------------------------------------------------------

// Admin: list all registrations (filterable). Coach: list own.
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const where = {};
    if (req.query.tournamentId) where.tournamentId = parseInt(req.query.tournamentId, 10);
    if (req.query.teamId)       where.teamId       = parseInt(req.query.teamId, 10);
    if (req.query.status)       where.status       = req.query.status;

    if (req.session.role !== ROLES.ADMIN) {
      // non-admin can only see registrations of teams they coach
      where.coachId = req.session.userId;
    } else if (req.query.coachId) {
      where.coachId = parseInt(req.query.coachId, 10);
    }

    const items = await TournamentRegistration.findAll({
      where,
      include: [
        { model: Tournament, attributes: ['id', 'name', 'status', 'startDate', 'endDate'] },
        { model: Team, attributes: ['id', 'name', 'shortName', 'logoUrl', 'tournamentId'] },
        { model: User, as: 'coach', attributes: ['id', 'name', 'email', 'picture'] },
      ],
      order: [['createdAt', 'DESC']],
    });
    res.json({ registrations: items });
  } catch (e) { next(e); }
});

// ---- APPLY -------------------------------------------------------------

// Coach (or admin) creates a registration request.
router.post('/', requireAuth, validate(Joi.object({
  tournamentId: Joi.number().integer().required(),
  teamId:       Joi.number().integer().required(),
  note:         Joi.string().max(500).allow('', null),
})), async (req, res, next) => {
  try {
    // Up-front role gate — only COACH or ADMIN may submit. UNASSIGNED /
    // STATISTICIAN / etc. get an immediate, descriptive 403 instead of
    // failing the team-ownership check later.
    const role = req.session.role;
    const userId = req.session.userId;
    if (role !== ROLES.ADMIN && role !== ROLES.COACH) {
      throw httpError(403, 'Зөвхөн дасгалжуулагч эсвэл админ хүсэлт илгээх боломжтой');
    }

    const { tournamentId, teamId, note } = req.body;
    const tournament = await Tournament.findByPk(tournamentId);
    if (!tournament) throw httpError(404, 'Tournament not found');
    if (tournament.status === 'FINISHED') {
      throw httpError(400, 'Энэ тэмцээн дууссан байна — бүртгэл хийх боломжгүй');
    }

    const team = await Team.findByPk(teamId);
    if (!team) throw httpError(404, 'Team not found');

    // Permission: ADMIN ok, COACH only if owns the team.
    if (role !== ROLES.ADMIN && team.coachId !== userId) {
      throw httpError(403, 'Зөвхөн өөрийн багаа бүртгүүлж болно');
    }

    // Prevent duplicate active registration
    const existing = await TournamentRegistration.findOne({
      where: { tournamentId, teamId },
    });
    if (existing && [REGISTRATION_STATUS.PENDING, REGISTRATION_STATUS.APPROVED].includes(existing.status)) {
      throw httpError(409, 'Энэ багийг тэмцээнд аль хэдийнэ бүртгүүлсэн байна');
    }

    const reg = existing
      ? await existing.update({
          status: REGISTRATION_STATUS.PENDING,
          coachId: team.coachId || userId,
          note: note || null,
          decidedAt: null, decidedBy: null, adminNote: null,
        })
      : await TournamentRegistration.create({
          tournamentId, teamId,
          coachId: team.coachId || userId,
          status: REGISTRATION_STATUS.PENDING,
          note: note || null,
        });
    res.status(201).json({ registration: reg });
  } catch (e) { next(e); }
});

// ---- DECIDE (admin) -----------------------------------------------------

router.patch('/:id', requireAdmin, validate(Joi.object({
  status:    Joi.string().valid('APPROVED', 'REJECTED').required(),
  adminNote: Joi.string().max(500).allow('', null),
})), async (req, res, next) => {
  try {
    const reg = await TournamentRegistration.findByPk(req.params.id);
    if (!reg) throw httpError(404, 'Registration not found');
    if (reg.status !== REGISTRATION_STATUS.PENDING) {
      throw httpError(400, 'Зөвхөн PENDING төлөвт байгаа хүсэлтийг шийдэх боломжтой');
    }

    reg.status = req.body.status;
    reg.adminNote = req.body.adminNote || null;
    reg.decidedAt = new Date();
    reg.decidedBy = req.session.userId;
    await reg.save();

    if (req.body.status === REGISTRATION_STATUS.APPROVED) {
      const team = await Team.findByPk(reg.teamId);
      if (team) { team.tournamentId = reg.tournamentId; await team.save(); }
    }

    res.json({ registration: reg });
  } catch (e) { next(e); }
});

// ---- WITHDRAW (coach can withdraw their own pending one) ----------------

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const reg = await TournamentRegistration.findByPk(req.params.id);
    if (!reg) throw httpError(404, 'Registration not found');
    const role = req.session.role;
    const userId = req.session.userId;
    if (role !== ROLES.ADMIN && reg.coachId !== userId) {
      throw httpError(403, 'Зөвхөн өөрийн хүсэлтээ цуцлах боломжтой');
    }
    if (reg.status === REGISTRATION_STATUS.APPROVED) {
      // Withdraw an approved registration → unassign team from tournament
      const team = await Team.findByPk(reg.teamId);
      if (team && team.tournamentId === reg.tournamentId) {
        team.tournamentId = null; await team.save();
      }
    }
    reg.status = REGISTRATION_STATUS.WITHDRAWN;
    await reg.save();
    res.json({ ok: true, registration: reg });
  } catch (e) { next(e); }
});

export default router;
