import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env';
import { httpError } from '../../core/errors';

let configured = false;

function ensureConfigured() {
  if (configured) return;
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    throw httpError(503, 'Image storage is not configured');
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  configured = true;
}

export const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp'];
export const ALLOWED_FORMATS = ['png', 'jpg', 'jpeg', 'webp'];
export const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

// Per-kind upload transformations. Cloudinary applies these at upload
// time so the asset stored on their CDN is already the optimised
// version — the original 4K phone photo never sits in our account.
//
// Strategy:
//   - c_limit: downscale only (never upscale a small image).
//   - q_auto:good: Cloudinary's smart quality picker, ~10–25 % file
//     size reduction with no perceptible quality loss for photos.
//   - f_auto: serve WebP/AVIF to browsers that support it, keeping
//     the stored copy compatible.
//   - Dimensions are picked per kind so phones uploading 12 MP photos
//     don't waste storage.
const UPLOAD_PRESETS = {
  // Square logos (team, sponsor) — small, displayed at ~120 px.
  logo: { width: 512, height: 512, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' },
  // Player portrait — used at ~400 px on the profile page hero.
  photo: { width: 800, height: 1000, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' },
  // Tournament banner (wide).
  banner: { width: 1600, height: 900, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' },
  // Homepage hero / news banner — biggest asset we accept.
  hero: { width: 1920, height: 1080, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' },
  // Site decoration (e.g. login background) — equivalent to hero.
  site: { width: 1920, height: 1080, crop: 'limit', quality: 'auto:good', fetch_format: 'auto' },
};

// Map folder path to a preset so callers don't have to specify `kind`
// when the folder already implies the intent.
function presetForFolder(folder) {
  if (!folder) return UPLOAD_PRESETS.logo;
  if (folder.includes('/teams') || folder.includes('/sponsors')) return UPLOAD_PRESETS.logo;
  if (folder.includes('/players')) return UPLOAD_PRESETS.photo;
  if (folder.includes('/tournaments')) return UPLOAD_PRESETS.banner;
  if (folder.includes('/announcements')) return UPLOAD_PRESETS.hero;
  if (folder.includes('/site')) return UPLOAD_PRESETS.site;
  return UPLOAD_PRESETS.logo;
}

// Upload a buffer (typically from multer.memoryStorage) to Cloudinary using a
// signed server-side request (so the API secret never reaches the browser).
//
//   folder:   'volleyball/teams' | 'volleyball/players' | etc
//   publicId: deterministic id like `team-${id}` so re-uploads overwrite cleanly
//   kind:     optional override — one of 'logo' | 'photo' | 'banner' | 'hero' | 'site'
//
// Returns: { secureUrl, publicId, width, height, bytes, format }
export async function uploadBuffer(buffer, { folder, publicId, kind } = {}) {
  ensureConfigured();
  const preset = kind && UPLOAD_PRESETS[kind] ? UPLOAD_PRESETS[kind] : presetForFolder(folder);
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        overwrite: true,
        resource_type: 'image',
        unique_filename: false,
        invalidate: true,
        allowed_formats: ALLOWED_FORMATS,
        // Apply the resize + quality transformation at upload so the
        // stored asset itself is optimised, not just deliveries.
        transformation: [preset],
      },
      (err, result) => {
        if (err) return reject(httpError(502, `Cloudinary upload failed: ${err.message}`));
        if (!result) return reject(httpError(502, 'Cloudinary returned no result'));
        if (!ALLOWED_FORMATS.includes(result.format)) {
          // double-defense: cloudinary is told allowed_formats; this catches
          // malicious extensions that slipped through the multer mime check.
          cloudinary.uploader.destroy(result.public_id, { invalidate: true }).catch(() => {});
          return reject(httpError(400, 'Unsupported image format'));
        }
        resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
          format: result.format,
        });
      }
    );
    stream.end(buffer);
  });
}

// Best-effort delete. Never throws — orphaned cloudinary assets cost a few
// kilobytes; failing the user's request because cleanup failed is wrong.
export async function destroyByPublicId(publicId) {
  if (!publicId) return;
  try {
    ensureConfigured();
    await cloudinary.uploader.destroy(publicId, { invalidate: true });
  } catch (err) {
    console.warn('[cloudinary] destroy failed for', publicId, err.message);
  }
}

// Build a thumbnail URL (used by the frontend to render small avatars
// without forcing the browser to download full-size images).
export function thumbnailUrl(secureUrl, { width = 200, height = 200 } = {}) {
  if (!secureUrl) return null;
  // Cloudinary URL: https://res.cloudinary.com/<cloud>/image/upload/v123/<path>
  // Insert transformation segment after `/upload/`.
  return secureUrl.replace(
    '/image/upload/',
    `/image/upload/c_fill,g_auto,w_${width},h_${height},q_auto,f_auto/`,
  );
}

export function isConfigured() {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  return Boolean(cloudName && apiKey && apiSecret);
}
