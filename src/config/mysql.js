import { Sequelize } from 'sequelize';
import { env } from './env';

export const sequelize = new Sequelize(
  env.mysql.database,
  env.mysql.user,
  env.mysql.password,
  {
    host: env.mysql.host,
    port: env.mysql.port,
    dialect: 'mysql',
    logging: false,
    define: { underscored: true, timestamps: true },
    pool: { max: 10, min: 0, idle: 10000 },
  }
);

export async function ensureDatabase() {
  const mysql = await import('mysql2/promise');
  const conn = await mysql.createConnection({
    host: env.mysql.host,
    port: env.mysql.port,
    user: env.mysql.user,
    password: env.mysql.password,
  });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${env.mysql.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.end();
}
