import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const SET_STATUS = Object.freeze({
  PENDING: 'PENDING',
  LIVE: 'LIVE',
  FINISHED: 'FINISHED',
});

export const MatchSet = sequelize.define('MatchSet', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  matchId: { type: DataTypes.INTEGER, allowNull: false },
  setNumber: { type: DataTypes.INTEGER, allowNull: false },
  status: {
    type: DataTypes.ENUM(...Object.values(SET_STATUS)),
    allowNull: false,
    defaultValue: SET_STATUS.PENDING,
  },
  scoreHome: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  scoreAway: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  servingSide: { type: DataTypes.STRING(8), allowNull: true },
  lineupHome: { type: DataTypes.JSON, allowNull: true },
  lineupAway: { type: DataTypes.JSON, allowNull: true },
  liberoHome: { type: DataTypes.INTEGER, allowNull: true },
  liberoAway: { type: DataTypes.INTEGER, allowNull: true },
  subsUsedHome: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  subsUsedAway: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  winnerSide: { type: DataTypes.STRING(8), allowNull: true },
  startedAt: { type: DataTypes.DATE, allowNull: true },
  finishedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'match_sets',
  indexes: [{ name: 'match_set', unique: true, fields: ['match_id', 'set_number'] }],
});
