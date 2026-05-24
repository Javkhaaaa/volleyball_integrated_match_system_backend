import { env } from '../config/env';
import { ensureDatabase, sequelize } from '../config/mysql';
import { syncAll, User, SiteSetting } from '../models';
import { DEFAULT_SETTINGS } from '../models/SiteSetting';
import { ROLES } from '../models/User';
import { hashPassword } from '../services/auth';

async function main() {
  await ensureDatabase();
  await sequelize.authenticate();
  await syncAll({ alter: true });

  const existing = await User.findOne({ where: { email: env.admin.email } });
  if (existing) {
    if (existing.role !== ROLES.ADMIN || !existing.isActive) {
      existing.role = ROLES.ADMIN;
      existing.isActive = true;
      await existing.save();
      console.log('[seed] existing admin re-promoted/activated:', env.admin.email);
    } else {
      console.log('[seed] admin already exists:', env.admin.email);
    }
  } else {
    const passwordHash = await hashPassword(env.admin.password);
    await User.create({
      name: 'Administrator',
      email: env.admin.email,
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
    console.log('[seed] admin created:', env.admin.email, '/', env.admin.password);
  }

  // Seed site settings (idempotent — only inserts missing rows).
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await SiteSetting.findByPk(key);
    if (!existing) {
      await SiteSetting.create({ key, value: def.value, description: def.description });
    }
  }
  console.log('[seed] site_settings seeded');

  await sequelize.close();
}

main().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
