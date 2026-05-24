import { Router } from 'express';
import Joi from 'joi';
import { Sponsor } from '../models/Sponsor';
import { validate } from '../middlewares/validate';
import { requireAdmin } from '../middlewares/auth';
import { singleImage } from '../middlewares/upload';
import { uploadBuffer, destroyByPublicId } from '../services/storage/cloudinary';
import { env } from '../config/env';
import { httpError } from '../core/errors';

const router = Router();

// Public list (active only).
router.get('/', async (req, res, next) => {
  try {
    const items = await Sponsor.findAll({
      where: { isActive: true },
      order: [['displayOrder', 'ASC'], ['name', 'ASC']],
    });
    res.json({ sponsors: items });
  } catch (e) { next(e); }
});

// Admin list (all).
router.get('/admin/all', requireAdmin, async (req, res, next) => {
  try {
    const items = await Sponsor.findAll({
      order: [['displayOrder', 'ASC'], ['name', 'ASC']],
    });
    res.json({ sponsors: items });
  } catch (e) { next(e); }
});

const schema = Joi.object({
  name: Joi.string().min(1).max(160).required(),
  websiteUrl: Joi.string().uri().allow('', null),
  displayOrder: Joi.number().integer().min(0).default(0),
  isActive: Joi.boolean().default(true),
});

router.post('/', requireAdmin, validate(schema), async (req, res, next) => {
  try {
    const s = await Sponsor.create(req.body);
    res.status(201).json({ sponsor: s });
  } catch (e) { next(e); }
});

router.put('/:id', requireAdmin, validate(schema), async (req, res, next) => {
  try {
    const s = await Sponsor.findByPk(req.params.id);
    if (!s) throw httpError(404, 'Sponsor not found');
    await s.update(req.body);
    res.json({ sponsor: s });
  } catch (e) { next(e); }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const s = await Sponsor.findByPk(req.params.id);
    if (!s) throw httpError(404, 'Sponsor not found');
    if (s.logoPublicId) destroyByPublicId(s.logoPublicId);
    await s.destroy();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/:id/logo', requireAdmin, singleImage, async (req, res, next) => {
  try {
    const s = await Sponsor.findByPk(req.params.id);
    if (!s) throw httpError(404, 'Sponsor not found');
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/sponsors`,
      publicId: `sponsor-${s.id}`,
    });
    const previousPublicId = s.logoPublicId;
    s.logoUrl = result.secureUrl;
    s.logoPublicId = result.publicId;
    await s.save();
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({ sponsor: s });
  } catch (e) { next(e); }
});

router.delete('/:id/logo', requireAdmin, async (req, res, next) => {
  try {
    const s = await Sponsor.findByPk(req.params.id);
    if (!s) throw httpError(404, 'Sponsor not found');
    if (s.logoPublicId) await destroyByPublicId(s.logoPublicId);
    s.logoUrl = null;
    s.logoPublicId = null;
    await s.save();
    res.json({ sponsor: s });
  } catch (e) { next(e); }
});

export default router;
