import { Router } from 'express';
import Joi from 'joi';
import bcrypt from 'bcrypt';
import { validate } from '../middlewares/validate';
import { requireAdmin } from '../middlewares/auth';
import { createUser, publicUser, setRole } from '../services/auth';
import { User, ROLES, PROVIDERS } from '../models/User';
import { httpError } from '../core/errors';

const router = Router();

router.use(requireAdmin);

const createSchema = Joi.object({
  name: Joi.string().min(2).max(120).required(),
  email: Joi.string().email({ tlds: { allow: false } }).required(),
  password: Joi.string().min(6).max(72).required(),
  role: Joi.string().valid(...Object.values(ROLES)).default(ROLES.UNASSIGNED),
});

router.post('/users', validate(createSchema), async (req, res, next) => {
  try {
    const user = await createUser(req.body);
    res.status(201).json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

router.get('/users', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.role && Object.values(ROLES).includes(req.query.role)) {
      where.role = req.query.role;
    }
    const users = await User.findAll({ where, order: [['createdAt', 'DESC']] });
    res.json({ users: users.map(publicUser) });
  } catch (e) { next(e); }
});

const roleSchema = Joi.object({
  role: Joi.string().valid(...Object.values(ROLES)).required(),
});

router.patch('/users/:id/role', validate(roleSchema), async (req, res, next) => {
  try {
    const user = await setRole(parseInt(req.params.id, 10), req.body.role);
    res.json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

router.patch('/users/:id/active', validate(Joi.object({ isActive: Joi.boolean().required() })), async (req, res, next) => {
  try {
    const user = await User.findByPk(parseInt(req.params.id, 10));
    if (!user) throw httpError(404, 'User not found');
    user.isActive = req.body.isActive;
    await user.save();
    res.json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

const updateSchema = Joi.object({
  name: Joi.string().min(2).max(120),
  email: Joi.string().email({ tlds: { allow: false } }),
  role: Joi.string().valid(...Object.values(ROLES)),
  isActive: Joi.boolean(),
});

router.put('/users/:id', validate(updateSchema), async (req, res, next) => {
  try {
    const user = await User.findByPk(parseInt(req.params.id, 10));
    if (!user) throw httpError(404, 'User not found');
    if (req.body.email && req.body.email !== user.email) {
      const dup = await User.findOne({ where: { email: req.body.email } });
      if (dup && dup.id !== user.id) throw httpError(409, 'Email already used');
    }
    Object.assign(user, req.body);
    await user.save();
    res.json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

// Admin-driven password reset (separate from self-service /auth/me/password).
// Generates a new bcrypt hash and saves it. Existing Google account stays linked
// — provider only flips to local if it had no password before.
router.patch('/users/:id/password', validate(Joi.object({
  password: Joi.string().min(8).max(72).required(),
})), async (req, res, next) => {
  try {
    const user = await User.findByPk(parseInt(req.params.id, 10));
    if (!user) throw httpError(404, 'User not found');
    user.passwordHash = await bcrypt.hash(req.body.password, 10);
    if (user.provider === PROVIDERS.GOOGLE && !user.passwordHash) {
      user.provider = PROVIDERS.LOCAL;
    }
    await user.save();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/users/:id', async (req, res, next) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (userId === req.session.userId) throw httpError(400, 'Өөрийгөө устгаж болохгүй');
    const user = await User.findByPk(userId);
    if (!user) throw httpError(404, 'User not found');
    await user.destroy();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

export default router;
