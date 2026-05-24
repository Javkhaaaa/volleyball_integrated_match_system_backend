import multer from 'multer';
import { ALLOWED_MIME, MAX_BYTES } from '../services/storage/cloudinary';
import { httpError } from '../core/errors';

// Memory storage — we stream the buffer straight to Cloudinary, never
// touching the local filesystem. Limits are enforced here as the first
// line of defense (multer aborts the request before reading > MAX_BYTES).
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      return cb(httpError(400, `Unsupported image type: ${file.mimetype}`));
    }
    cb(null, true);
  },
}).single('file');

// Wrap multer's callback-style middleware so multer errors flow into our
// HttpError pipeline cleanly (otherwise they bypass error-handler.js).
export function singleImage(req, res, next) {
  imageUpload(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(httpError(413, `File too large (max ${MAX_BYTES / 1024 / 1024} MB)`));
      }
      return next(err.status ? err : httpError(400, err.message || 'Upload error'));
    }
    if (!req.file) return next(httpError(400, 'No file uploaded (field name: "file")'));
    next();
  });
}
