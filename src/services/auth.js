import bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';
import { User, ROLES, PROVIDERS } from '../models/User';
import { httpError } from '../core/errors';
import { env } from '../config/env';

const ROUNDS = 10;

export async function hashPassword(plain) {
  return bcrypt.hash(plain, ROUNDS);
}

export async function verifyPassword(plain, hash) {
  if (!hash) return false;
  return bcrypt.compare(plain, hash);
}

// Email + password authentication.
//
// Rule: works for any user that has set a password. Google-only users
// (passwordHash = NULL) get a clear hint to use Google. Once they set a
// password via /api/auth/me/password, they can use either method.
export async function authenticate(email, password) {
  const user = await User.findOne({ where: { email } });
  if (!user || !user.isActive) throw httpError(401, 'Invalid credentials');
  if (!user.passwordHash) {
    throw httpError(403, 'Энэ хаяг нууц үг тохируулаагүй. Google-ээр нэвтэрнэ үү.');
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw httpError(401, 'Invalid credentials');
  return user;
}

// User sets/changes their own password. If they currently have one, they
// must provide it as `currentPassword`. Google-only users go straight to
// "set" mode (no current password yet).
export async function setMyPassword(userId, { currentPassword, newPassword }) {
  if (!newPassword || newPassword.length < 8) {
    throw httpError(400, 'Нууц үг 8 тэмдэгтээс дээш байх ёстой');
  }
  const user = await User.findByPk(userId);
  if (!user || !user.isActive) throw httpError(404, 'User not found');
  if (user.passwordHash) {
    if (!currentPassword) throw httpError(400, 'Одоогийн нууц үгээ оруулна уу');
    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) throw httpError(401, 'Одоогийн нууц үг буруу');
  }
  user.passwordHash = await hashPassword(newPassword);
  await user.save();
  return user;
}

export async function createUser({ name, email, password, role = ROLES.UNASSIGNED }) {
  const existing = await User.findOne({ where: { email } });
  if (existing) throw httpError(409, 'Email already used');
  if (!Object.values(ROLES).includes(role)) throw httpError(400, 'Invalid role');
  const passwordHash = await hashPassword(password);
  return User.create({
    name, email, passwordHash, role,
    provider: PROVIDERS.LOCAL,
  });
}

export async function setRole(userId, role) {
  if (!Object.values(ROLES).includes(role)) throw httpError(400, 'Invalid role');
  const user = await User.findByPk(userId);
  if (!user) throw httpError(404, 'User not found');
  user.role = role;
  await user.save();
  return user;
}

// ---------------------- Google OAuth ----------------------------------

let oauthClient = null;
function getClient() {
  if (!env.google.clientId) {
    throw httpError(503, 'Google sign-in is not configured');
  }
  if (!oauthClient) oauthClient = new OAuth2Client(env.google.clientId);
  return oauthClient;
}

// Verifies a Google ID token (the `credential` returned by GSI button) and
// returns the verified payload. Throws on any tampering, expired token,
// audience mismatch, or unverified email.
export async function verifyGoogleIdToken(idToken) {
  const client = getClient();
  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken,
      audience: env.google.clientId,
    });
  } catch (e) {
    throw httpError(401, 'Invalid Google token');
  }
  const payload = ticket.getPayload();
  if (!payload) throw httpError(401, 'Empty Google token payload');
  if (!payload.email) throw httpError(401, 'Google account has no email');
  if (payload.email_verified !== true) {
    throw httpError(401, 'Google email is not verified');
  }
  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name || payload.email,
    picture: payload.picture || null,
  };
}

// Find or create a user from a verified Google profile.
// Linking strategy:
//   1. If a user with the same googleId exists, return it.
//   2. Else if a user with the same email exists, link Google to that user
//      (so an existing admin can also sign in via Google).
//   3. Else create a new user with role=UNASSIGNED. Admin must promote them.
export async function findOrCreateGoogleUser(profile) {
  let user = await User.findOne({ where: { googleId: profile.googleId } });
  if (user) {
    if (!user.isActive) throw httpError(403, 'Account is disabled');
    if (profile.picture && user.picture !== profile.picture) {
      user.picture = profile.picture;
      await user.save();
    }
    return user;
  }
  user = await User.findOne({ where: { email: profile.email } });
  if (user) {
    if (!user.isActive) throw httpError(403, 'Account is disabled');
    user.googleId = profile.googleId;
    user.picture = profile.picture || user.picture;
    if (!user.provider) user.provider = PROVIDERS.GOOGLE;
    await user.save();
    return user;
  }
  return User.create({
    name: profile.name,
    email: profile.email,
    googleId: profile.googleId,
    picture: profile.picture,
    role: ROLES.UNASSIGNED,
    provider: PROVIDERS.GOOGLE,
    passwordHash: null,
    isActive: true,
  });
}

export function publicUser(u) {
  if (!u) return null;
  const { id, name, email, role, isActive, provider, picture, createdAt, updatedAt } = u;
  return { id, name, email, role, isActive, provider, picture, createdAt, updatedAt };
}
