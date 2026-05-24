import { Router } from 'express';
import Joi from 'joi';
import { SiteSetting, DEFAULT_SETTINGS } from '../models/SiteSetting';
import { validate } from '../middlewares/validate';
import { requireAdmin } from '../middlewares/auth';
import { singleImage } from '../middlewares/upload';
import { uploadBuffer, destroyByPublicId } from '../services/storage/cloudinary';
import { env } from '../config/env';
import { httpError } from '../core/errors';

const router = Router();

// Keys we don't want to leak to the public endpoint. Currently these are
// Cloudinary `publicId`s (used only by the admin upload flow to overwrite
// the previous asset). Future internal-only settings (webhook secrets,
// API keys) should be added here too.
const INTERNAL_SETTING_KEYS = new Set([
  'loginImagePublicId',
  'siteLogoPublicId',
]);
const isPublicKey = (k) => !INTERNAL_SETTING_KEYS.has(k);

// Public: returns the safe subset of settings as { key: value }. Used by
// the frontend to render header/footer/hero text and social links without
// admin auth. Admin-only fields are filtered out.
router.get('/', async (req, res, next) => {
  try {
    const rows = await SiteSetting.findAll();
    const map = {};
    Object.entries(DEFAULT_SETTINGS).forEach(([k, v]) => {
      if (isPublicKey(k)) map[k] = v.value;
    });
    rows.forEach(r => { if (isPublicKey(r.key)) map[r.key] = r.value; });
    res.json({ settings: map });
  } catch (e) { next(e); }
});

// Admin: text-editable settings (image upload fields are excluded —
// they're managed via the dedicated upload routes).
const HIDE_FROM_EDITOR = new Set([
  'loginImageUrl', 'loginImagePublicId',
  'siteLogoUrl',   'siteLogoPublicId',
]);
router.get('/admin/all', requireAdmin, async (req, res, next) => {
  try {
    const rows = await SiteSetting.findAll();
    const byKey = {};
    rows.forEach(r => { byKey[r.key] = r; });
    const items = Object.entries(DEFAULT_SETTINGS)
      .filter(([key]) => !HIDE_FROM_EDITOR.has(key))
      .map(([key, def]) => ({
        key,
        value: byKey[key]?.value ?? def.value,
        description: def.description,
      }));
    res.json({ settings: items });
  } catch (e) { next(e); }
});

const upsertSchema = Joi.object({
  value: Joi.string().allow('').max(2000).required(),
});

router.put('/:key', requireAdmin, validate(upsertSchema), async (req, res, next) => {
  try {
    if (req.params.key.endsWith('PublicId')) {
      throw httpError(400, 'Manage image fields via the dedicated upload endpoints');
    }
    const def = DEFAULT_SETTINGS[req.params.key];
    const [row] = await SiteSetting.upsert({
      key: req.params.key,
      value: req.body.value,
      description: def?.description,
    });
    res.json({ setting: row });
  } catch (e) { next(e); }
});

// --- Login background image ----------------------------------------------
//
// Stored as two SiteSetting rows: loginImageUrl + loginImagePublicId.
// Upload uses Cloudinary; a single `volleyball/site/login-bg` asset is
// overwritten on each replacement.

async function readSetting(key) {
  const row = await SiteSetting.findByPk(key);
  if (row) return row.value;
  return DEFAULT_SETTINGS[key]?.value ?? '';
}

async function writeSetting(key, value) {
  const def = DEFAULT_SETTINGS[key];
  await SiteSetting.upsert({ key, value, description: def?.description });
}

router.post('/login-image', requireAdmin, singleImage, async (req, res, next) => {
  try {
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/site`,
      publicId: 'login-bg',
    });
    const previousPublicId = await readSetting('loginImagePublicId');
    await writeSetting('loginImageUrl', result.secureUrl);
    await writeSetting('loginImagePublicId', result.publicId);
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({
      loginImageUrl: result.secureUrl,
      loginImagePublicId: result.publicId,
    });
  } catch (e) { next(e); }
});

router.delete('/login-image', requireAdmin, async (req, res, next) => {
  try {
    const previousPublicId = await readSetting('loginImagePublicId');
    if (previousPublicId) await destroyByPublicId(previousPublicId);
    await writeSetting('loginImageUrl', '');
    await writeSetting('loginImagePublicId', '');
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// --- Site logo / favicon -------------------------------------------------

router.post('/site-logo', requireAdmin, singleImage, async (req, res, next) => {
  try {
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/site`,
      publicId: 'site-logo',
    });
    const previousPublicId = await readSetting('siteLogoPublicId');
    await writeSetting('siteLogoUrl', result.secureUrl);
    await writeSetting('siteLogoPublicId', result.publicId);
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({
      siteLogoUrl: result.secureUrl,
      siteLogoPublicId: result.publicId,
    });
  } catch (e) { next(e); }
});

router.delete('/site-logo', requireAdmin, async (req, res, next) => {
  try {
    const previousPublicId = await readSetting('siteLogoPublicId');
    if (previousPublicId) await destroyByPublicId(previousPublicId);
    await writeSetting('siteLogoUrl', '');
    await writeSetting('siteLogoPublicId', '');
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
