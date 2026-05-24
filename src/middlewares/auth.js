import { httpError } from '../core/errors';
import { ROLES } from '../models/User';
import { Team } from '../models/Team';
import { Match } from '../models/Match';

export function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return next(httpError(401, 'Authentication required'));
  }
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session?.userId) return next(httpError(401, 'Authentication required'));
    const role = req.session.role;
    if (!allowedRoles.includes(role)) {
      return next(httpError(403, `Forbidden: requires one of ${allowedRoles.join(', ')}`));
    }
    next();
  };
}

export const requireAdmin = requireRole(ROLES.ADMIN);

// Team owner = ADMIN OR the COACH whose user.id == team.coachId.
// `paramName` is the route param holding the team id; defaults to "id".
//
// Once `team.rosterLocked` is set, only ADMIN can mutate. Coaches get a
// clear 403 explaining their team has been frozen.
export function requireTeamOwner(paramName = 'id') {
  return async (req, res, next) => {
    try {
      if (!req.session?.userId) return next(httpError(401, 'Authentication required'));
      const role = req.session.role;
      const userId = req.session.userId;
      if (role === ROLES.ADMIN) return next();
      if (role !== ROLES.COACH) {
        return next(httpError(403, 'Зөвхөн дасгалжуулагч эсвэл админ хийх боломжтой'));
      }
      const teamId = parseInt(req.params[paramName], 10);
      const team = await Team.findByPk(teamId, { attributes: ['id', 'coachId', 'rosterLocked'] });
      if (!team) return next(httpError(404, 'Team not found'));
      if (team.coachId !== userId) {
        return next(httpError(403, 'Зөвхөн өөрийн багийн бүрэлдэхүүн дээр үйлдэл хийнэ'));
      }
      if (team.rosterLocked) {
        return next(httpError(403, 'Багийн бүрэлдэхүүн түгжигдсэн байна — админд хандана уу'));
      }
      next();
    } catch (e) { next(e); }
  };
}

// Match statistician guard. Only the assigned statistician (or ADMIN) can
// drive match lifecycle (start, events, sub, step-back). Admin MUST assign
// a statistician via PATCH /matches/:id/statistician before any recording
// can happen — no auto-claim of unassigned matches.
export function requireMatchStatistician(paramName = 'id') {
  return async (req, res, next) => {
    try {
      if (!req.session?.userId) return next(httpError(401, 'Authentication required'));
      const role = req.session.role;
      const userId = req.session.userId;
      if (role === ROLES.ADMIN) return next();
      if (role !== ROLES.STATISTICIAN) {
        return next(httpError(403, 'Зөвхөн статистикч эсвэл админ хийх боломжтой'));
      }
      const matchId = parseInt(req.params[paramName], 10);
      const match = await Match.findByPk(matchId, { attributes: ['id', 'statisticianId'] });
      if (!match) return next(httpError(404, 'Match not found'));
      if (match.statisticianId == null) {
        return next(httpError(403, 'Энэ тоглолтод статистикч оноогдоогүй байна — админд хандана уу'));
      }
      if (match.statisticianId !== userId) {
        return next(httpError(403, 'Энэ тоглолт өөр статистикчид оноосон байна'));
      }
      next();
    } catch (e) { next(e); }
  };
}
