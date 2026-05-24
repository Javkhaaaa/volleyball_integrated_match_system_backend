import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const Sponsor = sequelize.define('Sponsor', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(160), allowNull: false },
  logoUrl: { type: DataTypes.STRING(500), allowNull: true },
  logoPublicId: { type: DataTypes.STRING(200), allowNull: true },
  websiteUrl: { type: DataTypes.STRING(500), allowNull: true },
  displayOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'sponsors',
  indexes: [{ fields: ['is_active', 'display_order'] }],
});
