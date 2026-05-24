import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const TEAM_GENDERS = Object.freeze(['MEN', 'WOMEN']);

export const Team = sequelize.define('Team', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(160), allowNull: false },
  shortName: { type: DataTypes.STRING(20), allowNull: true },
  color: { type: DataTypes.STRING(20), allowNull: true },
  logoUrl: { type: DataTypes.STRING(500), allowNull: true },
  logoPublicId: { type: DataTypes.STRING(200), allowNull: true },
  tournamentId: { type: DataTypes.INTEGER, allowNull: true },
  // MEN | WOMEN. Nullable for existing rows on first migration; admin must
  // set it before the team can be registered into any tournament's
  // gender-aware standings/stats. UI shows "Hii — gender тохируулна уу"
  // warning when null.
  gender: { type: DataTypes.ENUM(...TEAM_GENDERS), allowNull: true },
  // Coach who manages this team's roster + may upload logo. Diploma UC-008,
  // UC-009: дасгалжуулагч багийн бүрэлдэхүүн бүртгүүлж, тоглогчийн мэдээлэл
  // шинэчилнэ. Admin can override regardless.
  coachId: { type: DataTypes.INTEGER, allowNull: true },
  isFeatured: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  featuredOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  // When true, the team's coach can no longer edit roster, logo, or
  // metadata — only admins can. Used to freeze a roster once the
  // tournament has started so coaches can't add/remove players mid-event.
  rosterLocked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  rosterLockedAt: { type: DataTypes.DATE, allowNull: true },
}, { tableName: 'teams' });
