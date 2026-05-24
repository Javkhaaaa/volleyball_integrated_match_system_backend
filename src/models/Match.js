import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const MATCH_STATUS = Object.freeze({
  SCHEDULED: 'SCHEDULED',
  LIVE: 'LIVE',
  FINISHED: 'FINISHED',
  CANCELLED: 'CANCELLED',
});

export const Match = sequelize.define('Match', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  tournamentId: { type: DataTypes.INTEGER, allowNull: true },
  homeTeamId: { type: DataTypes.INTEGER, allowNull: false },
  awayTeamId: { type: DataTypes.INTEGER, allowNull: false },
  scheduledAt: { type: DataTypes.DATE, allowNull: true },
  status: {
    type: DataTypes.ENUM(...Object.values(MATCH_STATUS)),
    allowNull: false,
    defaultValue: MATCH_STATUS.SCHEDULED,
  },
  currentSetNumber: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  setsWonHome: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  setsWonAway: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  winnerSide: { type: DataTypes.STRING(8), allowNull: true },
  startedAt: { type: DataTypes.DATE, allowNull: true },
  finishedAt: { type: DataTypes.DATE, allowNull: true },
  statisticianId: { type: DataTypes.INTEGER, allowNull: true },
  venue: { type: DataTypes.STRING(200), allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: true },
}, { tableName: 'matches' });
