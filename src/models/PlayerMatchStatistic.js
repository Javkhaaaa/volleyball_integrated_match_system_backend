import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

// Per-player aggregate within a single match.
// Recomputed after every event (and after step-back) by
// services/stats-persistence.js → persistMatchStats(matchId).
export const PlayerMatchStatistic = sequelize.define('PlayerMatchStatistic', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  playerId: { type: DataTypes.INTEGER, allowNull: false },
  matchId: { type: DataTypes.INTEGER, allowNull: false },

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
  tableName: 'player_match_statistics',
  indexes: [
    { unique: true, fields: ['player_id', 'match_id'], name: 'pms_player_match_uniq' },
    { fields: ['match_id'] },
  ],
});
