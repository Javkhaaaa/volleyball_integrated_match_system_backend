import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

// Career-level (all-time) aggregate for a single team.
export const TeamCareerStatistic = sequelize.define('TeamCareerStatistic', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  teamId: { type: DataTypes.INTEGER, allowNull: false },

  matchesPlayed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  matchesWon: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  matchesLost: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },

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
  tableName: 'team_career_statistics',
  indexes: [
    { unique: true, fields: ['team_id'], name: 'tcs_team_uniq' },
  ],
});
