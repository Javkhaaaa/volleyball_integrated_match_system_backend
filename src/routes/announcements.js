import { Router } from 'express';
import Joi from 'joi';
import { Op } from 'sequelize';
import { Announcement, ANNOUNCEMENT_KIND } from '../models/Announcement';
import { validate } from '../middlewares/validate';
import { requireAdmin } from '../middlewares/auth';
import { singleImage } from '../middlewares/upload';
import { uploadBuffer, destroyByPublicId } from '../services/storage/cloudinary';
import { env } from '../config/env';
import { httpError } from '../core/errors';

const router = Router();

// --- Public --------------------------------------------------------------

router.get('/', async (req, res, next) => {
  try {
    const where = { isActive: true };
    if (req.query.kind && Object.values(ANNOUNCEMENT_KIND).includes(req.query.kind)) {
      where.kind = req.query.kind;
    }
    const items = await Announcement.findAll({
      where,
      order: [['kind', 'ASC'], ['displayOrder', 'ASC'], ['publishedAt', 'DESC']],
      limit: parseInt(req.query.limit, 10) || 50,
    });
    res.json({ announcements: items });
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const a = await Announcement.findByPk(req.params.id);
    if (!a || !a.isActive) throw httpError(404, 'Announcement not found');
    res.json({ announcement: a });
  } catch (e) { next(e); }
});

// --- Admin ---------------------------------------------------------------

const baseSchema = Joi.object({
  kind: Joi.string().valid(...Object.values(ANNOUNCEMENT_KIND)).default('NEWS'),
  title: Joi.string().min(2).max(200).required(),
  subtitle: Joi.string().max(300).allow('', null),
  body: Joi.string().allow('', null),
  link: Joi.string().uri().allow('', null),
  publishedAt: Joi.date().iso(),
  startsAt: Joi.date().iso().allow(null),
  endsAt: Joi.date().iso().allow(null),
  ctaText: Joi.string().max(80).allow('', null),
  imageOnly: Joi.boolean().default(false),
  displayOrder: Joi.number().integer().min(0).default(0),
  isActive: Joi.boolean().default(true),
});

router.get('/admin/all', requireAdmin, async (req, res, next) => {
  try {
    const items = await Announcement.findAll({
      order: [['kind', 'ASC'], ['displayOrder', 'ASC'], ['publishedAt', 'DESC']],
    });
    res.json({ announcements: items });
  } catch (e) { next(e); }
});

router.post('/', requireAdmin, validate(baseSchema), async (req, res, next) => {
  try {
    const a = await Announcement.create(req.body);
    res.status(201).json({ announcement: a });
  } catch (e) { next(e); }
});

router.put('/:id', requireAdmin, validate(baseSchema), async (req, res, next) => {
  try {
    const a = await Announcement.findByPk(req.params.id);
    if (!a) throw httpError(404, 'Announcement not found');
    await a.update(req.body);
    res.json({ announcement: a });
  } catch (e) { next(e); }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const a = await Announcement.findByPk(req.params.id);
    if (!a) throw httpError(404, 'Announcement not found');
    if (a.imagePublicId) destroyByPublicId(a.imagePublicId);
    await a.destroy();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/:id/image', requireAdmin, singleImage, async (req, res, next) => {
  try {
    const a = await Announcement.findByPk(req.params.id);
    if (!a) throw httpError(404, 'Announcement not found');
    const result = await uploadBuffer(req.file.buffer, {
      folder: `${env.cloudinary.folder}/announcements`,
      publicId: `announcement-${a.id}`,
    });
    const previousPublicId = a.imagePublicId;
    a.imageUrl = result.secureUrl;
    a.imagePublicId = result.publicId;
    await a.save();
    if (previousPublicId && previousPublicId !== result.publicId) {
      destroyByPublicId(previousPublicId);
    }
    res.json({ announcement: a });
  } catch (e) { next(e); }
});

router.delete('/:id/image', requireAdmin, async (req, res, next) => {
  try {
    const a = await Announcement.findByPk(req.params.id);
    if (!a) throw httpError(404, 'Announcement not found');
    if (a.imagePublicId) await destroyByPublicId(a.imagePublicId);
    a.imageUrl = null;
    a.imagePublicId = null;
    await a.save();
    res.json({ announcement: a });
  } catch (e) { next(e); }
});

export default router;
