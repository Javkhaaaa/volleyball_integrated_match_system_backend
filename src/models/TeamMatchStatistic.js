import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

// Per-team aggregate within a single match.
// Two rows per match — one for the home team, one for the away team.
export const TeamMatchStatistic = sequelize.define('TeamMatchStatistic', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  teamId: { type: DataTypes.INTEGER, allowNull: false },
  matchId: { type: DataTypes.INTEGER, allowNull: false },

  totalPoints: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  attackPercentage: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
  blockPoints: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  servePoints: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  opponentErrors: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  totalErrors: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  sideOutPercentage: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
  pointDifferential: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

  computedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'team_match_statistics',
  indexes: [
    { unique: true, fields: ['team_id', 'match_id'], name: 'tms_team_match_uniq' },
    { fields: ['match_id'] },
  ],
});
