import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const TOURNAMENT_STATUS = Object.freeze({
  DRAFT: 'DRAFT',
  ONGOING: 'ONGOING',
  FINISHED: 'FINISHED',
});

export const Tournament = sequelize.define('Tournament', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(160), allowNull: false },
  format: { type: DataTypes.STRING(60), allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: true },
  location: { type: DataTypes.STRING(200), allowNull: true },
  startDate: { type: DataTypes.DATEONLY, allowNull: true },
  endDate: { type: DataTypes.DATEONLY, allowNull: true },
  status: {
    type: DataTypes.ENUM(...Object.values(TOURNAMENT_STATUS)),
    allowNull: false,
    defaultValue: TOURNAMENT_STATUS.DRAFT,
  },
  bannerUrl: { type: DataTypes.STRING(500), allowNull: true },
  bannerPublicId: { type: DataTypes.STRING(200), allowNull: true },
  isFeatured: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  featuredOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, { tableName: 'tournaments' });
