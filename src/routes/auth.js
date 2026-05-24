import { Router } from 'express';
import Joi from 'joi';
import { validate } from '../middlewares/validate';
import {
  authenticate, publicUser, verifyGoogleIdToken, findOrCreateGoogleUser, setMyPassword,
} from '../services/auth';
import { User } from '../models/User';
import { requireAuth } from '../middlewares/auth';
import { env } from '../config/env';

const router = Router();

// Public auth config — frontend uses this to know whether the Google
// sign-in button should be rendered (and which client ID to use). Without
// this, the frontend would need its own .env, which complicates deployment.
router.get('/config', (req, res) => {
  res.json({
    googleClientId: env.google.clientId || null,
  });
});

const loginSchema = Joi.object({
  email: Joi.string().email({ tlds: { allow: false } }).required(),
  password: Joi.string().min(6).required(),
});

router.post('/login', validate(loginSchema), async (req, res, next) => {
  try {
    const user = await authenticate(req.body.email, req.body.password);
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.email = user.email;
    res.json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

const googleSchema = Joi.object({
  credential: Joi.string().required(),
});

router.post('/google', validate(googleSchema), async (req, res, next) => {
  try {
    const profile = await verifyGoogleIdToken(req.body.credential);
    const user = await findOrCreateGoogleUser(profile);
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.email = user.email;
    res.json({ user: publicUser(user) });
  } catch (e) { next(e); }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('volley.sid');
    res.json({ ok: true });
  });
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findByPk(req.session.userId);
    res.json({ user: publicUser(user), hasPassword: !!user?.passwordHash });
  } catch (e) { next(e); }
});

const passwordSchema = Joi.object({
  currentPassword: Joi.string().min(6).allow('', null),
  newPassword: Joi.string().min(8).max(72).required(),
});

router.post('/me/password', requireAuth, validate(passwordSchema), async (req, res, next) => {
  try {
    const user = await setMyPassword(req.session.userId, req.body);
    res.json({ user: publicUser(user), hasPassword: true });
  } catch (e) { next(e); }
});

export default router;
