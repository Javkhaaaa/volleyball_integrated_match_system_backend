import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

// Per-player aggregate across a tournament.
// Recomputed when a match within the tournament reaches FINISHED status
// (persistTournamentStats).
export const PlayerTournamentStatistic = sequelize.define('PlayerTournamentStatistic', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  playerId: { type: DataTypes.INTEGER, allowNull: false },
  tournamentId: { type: DataTypes.INTEGER, allowNull: false },

  matchesPlayed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  setsPlayed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  totalPoints: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  attackAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  attackSuccesses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  blockAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  blockSuccesses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  serveAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  serveSuccesses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  receptionAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  receptionSuccesses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  digAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  digSuccesses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  setAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  setSuccesses: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  errors: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  efficiencyRate: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },

  computedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'player_tournament_statistics',
  indexes: [
    { unique: true, fields: ['player_id', 'tournament_id'], name: 'pts_player_tour_uniq' },
    { fields: ['tournament_id'] },
  ],
});
