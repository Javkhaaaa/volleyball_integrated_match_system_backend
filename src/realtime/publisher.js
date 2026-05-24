// Socket.IO live broadcast helpers.
import { buildScoreboard } from '../services/match';

let ioRef = null;
export function attachIo(io) { ioRef = io; }

export function getIo() { return ioRef; }

export async function publishScoreboard(matchId) {
  if (!ioRef) return;
  const snap = await buildScoreboard(matchId);
  if (!snap) return;
  ioRef.to(`match:${matchId}`).emit('scoreboard:update', snap);
}

// Fired after stats-persistence runs for a finished or in-progress match —
// signals to any subscriber of `tournament:${id}` that the standings /
// statistics / schedule data has shifted and they should re-fetch.
export function publishTournamentChange(tournamentId, reason) {
  if (!ioRef || tournamentId == null) return;
  ioRef.to(`tournament:${tournamentId}`).emit('tournament:stats-changed', {
    tournamentId,
    reason: reason || 'match-update',
    at: new Date().toISOString(),
  });
}
