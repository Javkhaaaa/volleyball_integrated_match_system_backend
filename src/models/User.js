import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  COACH: 'COACH',
  STATISTICIAN: 'STATISTICIAN',
  UNASSIGNED: 'UNASSIGNED',
});

export const PROVIDERS = Object.freeze({
  LOCAL: 'local',
  GOOGLE: 'google',
});

export const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(120), allowNull: false },
  // Note: do NOT mark this column as `unique: true` directly. Sequelize
  // re-creates the constraint on every sync({alter:true}) without dropping
  // the previous one, exhausting the 64-keys MySQL limit.
  // Instead, declare the unique constraint via `indexes:` below with a
  // stable name so alter is a no-op once the index exists.
  email: { type: DataTypes.STRING(160), allowNull: false },
  passwordHash: { type: DataTypes.STRING(200), allowNull: true },
  role: {
    type: DataTypes.ENUM(...Object.values(ROLES)),
    allowNull: false,
    defaultValue: ROLES.UNASSIGNED,
  },
  provider: {
    type: DataTypes.ENUM(...Object.values(PROVIDERS)),
    allowNull: false,
    defaultValue: PROVIDERS.LOCAL,
  },
  googleId: { type: DataTypes.STRING(60), allowNull: true },
  picture: { type: DataTypes.STRING(500), allowNull: true },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'users',
  indexes: [
    { name: 'email', unique: true, fields: ['email'] },
    { name: 'google_id', unique: true, fields: ['google_id'] },
  ],
});
