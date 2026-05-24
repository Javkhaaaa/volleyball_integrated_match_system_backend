import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

export const ANNOUNCEMENT_KIND = Object.freeze({
  HERO: 'HERO',     // big top-of-homepage slide
  NEWS: 'NEWS',     // news card lower on homepage
});

export const Announcement = sequelize.define('Announcement', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  kind: {
    type: DataTypes.ENUM(...Object.values(ANNOUNCEMENT_KIND)),
    allowNull: false,
    defaultValue: ANNOUNCEMENT_KIND.NEWS,
  },
  title: { type: DataTypes.STRING(200), allowNull: false },
  subtitle: { type: DataTypes.STRING(300), allowNull: true },
  body: { type: DataTypes.TEXT, allowNull: true },
  link: { type: DataTypes.STRING(500), allowNull: true },
  imageUrl: { type: DataTypes.STRING(500), allowNull: true },
  imagePublicId: { type: DataTypes.STRING(200), allowNull: true },
  publishedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  startsAt: { type: DataTypes.DATE, allowNull: true },
  endsAt: { type: DataTypes.DATE, allowNull: true },
  ctaText: { type: DataTypes.STRING(80), allowNull: true },
  // When true, the public hero hides the title/date/subtitle and shows
  // just the slide image. The slide remains clickable (link or in-app
  // detail page).
  imageOnly: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  displayOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'announcements',
  indexes: [
    { fields: ['kind', 'is_active', 'display_order'] },
    { fields: ['published_at'] },
  ],
});
