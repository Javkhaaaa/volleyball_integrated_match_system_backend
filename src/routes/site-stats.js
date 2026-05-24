import { Router } from 'express';
import { Op } from 'sequelize';
import { Tournament } from '../models/Tournament';
import { Team } from '../models/Team';
import { Player } from '../models/Player';
import { Match } from '../models/Match';

const router = Router();

// Lightweight, public homepage stats. Cached on the client; we do not
// hammer the DB because each query is a count(*).
router.get('/', async (req, res, next) => {
  try {
    const [tournaments, teams, players, matches, liveMatches] = await Promise.all([
      Tournament.count(),
      Team.count(),
      Player.count({ where: { isActive: true } }),
      Match.count(),
      Match.count({ where: { status: 'LIVE' } }),
    ]);
    res.json({ stats: { tournaments, teams, players, matches, liveMatches } });
  } catch (e) { next(e); }
});

export default router;
