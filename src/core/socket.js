import { Server as SocketServer } from 'socket.io';
import { env } from '../config/env';
import { attachIo } from '../realtime/publisher';
import { redisClient } from '../config/redis';

// Track unique Socket.IO subscribers per match (for the
// MatchStatistic.spectators column). socket.id is a sufficient
// uniqueness anchor for the live duration of a match — refreshes
// produce a new id, which is the same behaviour a typical viewer
// counter would have.
async function trackViewer(matchId, socketId) {
  try {
    await redisClient.sAdd(`match:viewers:${matchId}`, socketId);
    // Keep around for 24h after the last subscribe so post-match
    // finalize can still read the count.
    await redisClient.expire(`match:viewers:${matchId}`, 60 * 60 * 24);
  } catch (e) {
    // Redis unavailable — silently degrade.
  }
}

export function createSocketServer(httpServer) {
  const io = new SocketServer(httpServer, {
    cors: { origin: env.clientOrigin, credentials: true },
  });

  io.on('connection', (socket) => {
    const subscribed = new Set();

    socket.on('match:subscribe', async (matchId) => {
      if (typeof matchId !== 'number' && typeof matchId !== 'string') return;
      socket.join(`match:${matchId}`);
      subscribed.add(String(matchId));
      await trackViewer(matchId, socket.id);
    });

    socket.on('match:unsubscribe', (matchId) => {
      socket.leave(`match:${matchId}`);
      subscribed.delete(String(matchId));
    });

    // Tournament-level subscriptions — used by the Statistics / Standings /
    // Schedule tabs on the Tournament detail page. Backend emits a
    // 'tournament:stats-changed' event whenever any match in the tournament
    // is rescored, so the frontend can re-fetch the affected board.
    socket.on('tournament:subscribe', (tournamentId) => {
      if (typeof tournamentId !== 'number' && typeof tournamentId !== 'string') return;
      socket.join(`tournament:${tournamentId}`);
    });

    socket.on('tournament:unsubscribe', (tournamentId) => {
      socket.leave(`tournament:${tournamentId}`);
    });

    // On disconnect we deliberately keep the socket.id in the Redis
    // set so the post-match spectator count includes every unique
    // viewer that *ever* watched — not only the ones still connected.
  });

  attachIo(io);
  return io;
}
