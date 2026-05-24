import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

// Per-match aggregate. One row per finished match.
// Populated by services/stats-persistence.js after every event
// and finalised on match end (FINISHED status).
export const MatchStatistic = sequelize.define('MatchStatistic', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // unique constraint is added via indexes[] below with a stable name
  // (avoids exhausting MySQL's 64-keys limit on repeated alter:true sync).
  matchId: { type: DataTypes.INTEGER, allowNull: false },
  durationMinutes: { type: DataTypes.INTEGER, allowNull: true },
  totalSets: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  homeTeamStatId: { type: DataTypes.INTEGER, allowNull: true },
  awayTeamStatId: { type: DataTypes.INTEGER, allowNull: true },
  spectators: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  mvpPlayerId: { type: DataTypes.INTEGER, allowNull: true },
  computedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'match_statistics',
  indexes: [
    { unique: true, fields: ['match_id'], name: 'ms_match_uniq' },
  ],
});
