import dotenv from 'dotenv';
dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
  sessionSecret: process.env.SESSION_SECRET || 'dev-secret-not-for-prod',
  mysql: {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: parseInt(process.env.MYSQL_PORT || '3306', 10),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'volleyball_stats',
  },
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/volleyball_stats',
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@volleyball.local',
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'volleyball',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
  },
};

export const isProd = env.nodeEnv === 'production';
