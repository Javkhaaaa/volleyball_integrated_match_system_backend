import { DataTypes } from 'sequelize';
import { sequelize } from '../config/mysql';

// Simple key-value store. Used by the homepage footer, contact details,
// social media links, and other admin-editable site-wide text.
export const SiteSetting = sequelize.define('SiteSetting', {
  key: { type: DataTypes.STRING(80), primaryKey: true },
  value: { type: DataTypes.TEXT, allowNull: true },
  description: { type: DataTypes.STRING(200), allowNull: true },
}, {
  tableName: 'site_settings',
  timestamps: true,
});

// Canonical setting keys + their default values. Seed populates these.
export const DEFAULT_SETTINGS = Object.freeze({
  siteName:         { value: 'Volley Live',                       description: 'Сайтын нэр' },
  tagline:          { value: 'Волейболын тэмцээн live статистик', description: 'Sub-tagline (footer-д харагдана)' },
  contactEmail:     { value: '',                                  description: 'Холбоо барих и-мэйл' },
  contactPhone:     { value: '',                                  description: 'Холбоо барих утас' },
  socialFacebook:   { value: '',                                  description: 'Facebook page URL' },
  socialInstagram:  { value: '',                                  description: 'Instagram URL' },
  socialYoutube:    { value: '',                                  description: 'YouTube channel URL' },
  socialTwitter:    { value: '',                                  description: 'Twitter / X URL' },
  footerCopyright:  { value: '© Volley Live · Бакалаврын ажил',   description: 'Footer copyright текст' },
  homeHeroTitle:    { value: 'ЭНЭ БОЛ ВОЛЕЙБОЛ',                   description: 'Hero дотор гол гарчиг' },
  homeHeroAccent:   { value: 'ВОЛЕЙБОЛ',                          description: 'Flame gradient-тэй сүүлчийн үг' },
  homeHeroLede:     { value: 'Тэмцээний бодит цагийн оноо, тоглолтын статистик, баг тоглогчийн мэдээлэл — нэг дор.', description: 'Hero дотор богино тайлбар' },
  loginImageUrl:     { value: '',                                  description: 'Нэвтрэх хуудасны зүүн тал — дэвсгэр зураг URL' },
  loginImagePublicId:{ value: '',                                  description: 'Нэвтрэх хуудасны Cloudinary publicId (систем удирдана)' },
  loginTitle:        { value: 'Volley Live',                       description: 'Нэвтрэх хуудасны зураг дээрх том гарчиг' },
  loginSubtitle:     { value: 'Волейболын тэмцээний live статистик', description: 'Нэвтрэх хуудасны зураг дээрх sub-тайлбар' },
  siteLogoUrl:       { value: '',                                  description: 'Сайтын лого — header brand-mark болон favicon-д ашиглагдана' },
  siteLogoPublicId:  { value: '',                                  description: 'Сайтын логоны Cloudinary publicId (систем удирдана)' },
});
