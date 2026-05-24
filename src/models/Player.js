import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const POSITIONS = Object.freeze({
  OUTSIDE_HITTER: 'OH',
  OPPOSITE: 'OPP',
  MIDDLE_BLOCKER: 'MB',
  SETTER: 'S',
  LIBERO: 'L',
  DEFENSIVE_SPECIALIST: 'DS',
});

export const Player = sequelize.define('Player', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  teamId: { type: DataTypes.INTEGER, allowNull: false },
  jerseyNumber: { type: DataTypes.INTEGER, allowNull: false },
  fullName: { type: DataTypes.STRING(160), allowNull: false },
  position: { type: DataTypes.STRING(8), allowNull: true },
  isLibero: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  photoUrl: { type: DataTypes.STRING(500), allowNull: true },
  photoPublicId: { type: DataTypes.STRING(200), allowNull: true },
  isFeatured: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  featuredOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  spotlightNote: { type: DataTypes.STRING(200), allowNull: true },
}, {
  tableName: 'players',
  indexes: [{ name: 'team_jersey', unique: true, fields: ['team_id', 'jersey_number'] }],
});
