export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MiB

export type AvatarImageType =
  | { ext: "jpg"; contentType: "image/jpeg" }
  | { ext: "png"; contentType: "image/png" }
  | { ext: "webp"; contentType: "image/webp" };

const USER_ID_SEGMENT = /^[A-Za-z0-9_-]{1,100}$/;
const FILENAME_SEGMENT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const AVATAR_KEY_PATTERN =
  /^avatars\/([A-Za-z0-9_-]{1,100})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp))$/;

/**
 * Inspects file magic bytes instead of trusting client MIME types or filenames.
 * Accepts JPEG, PNG, and WebP only.
 */
export function detectImageType(bytes: Uint8Array): AvatarImageType | null {
  if (bytes.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", contentType: "image/png" };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }

  return null;
}

/** Unique, unguessable R2 object key so every upload is immutable and safely cacheable. */
export function buildAvatarKey(userId: string, ext: AvatarImageType["ext"]): string {
  if (!USER_ID_SEGMENT.test(userId)) {
    throw new Error("Invalid user ID for avatar storage.");
  }
  return `avatars/${userId}/${crypto.randomUUID()}.${ext}`;
}

/** Validates path segments from /api/media/avatars/:userId/:filename and returns the R2 key. */
export function parseMediaAvatarParams(userId: string, filename: string): string | null {
  if (!USER_ID_SEGMENT.test(userId) || !FILENAME_SEGMENT.test(filename)) {
    return null;
  }
  return `avatars/${userId}/${filename}`;
}

/** Extracts the canonical R2 key from a stored `user.image` value, if it points to our R2 bucket. */
export function extractAvatarKey(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const trimmed = stored.trim();
  if (AVATAR_KEY_PATTERN.test(trimmed)) return trimmed;

  const mediaPrefix = "/api/media/";
  if (trimmed.startsWith(mediaPrefix)) {
    const rest = trimmed.slice(mediaPrefix.length);
    return AVATAR_KEY_PATTERN.test(rest) ? rest : null;
  }

  try {
    const parsed = new URL(trimmed);
    const stripped = parsed.pathname.replace(/^\/+/, "").replace(/^api\/media\//, "");
    return AVATAR_KEY_PATTERN.test(stripped) ? stripped : null;
  } catch {
    return null;
  }
}

/**
 * Turns a stored `user.image` value into a URL clients can load.
 * Uses `R2_PUBLIC_URL` when configured in production, otherwise serves through `/api/media/...`.
 */
export function resolveAvatarUrl(
  env: CloudflareBindings,
  stored: string | null | undefined,
): string | null {
  if (!stored) return null;
  const key = extractAvatarKey(stored);
  if (!key) {
    return /^https?:\/\//i.test(stored) ? stored : null;
  }

  const publicBase = (env as unknown as { R2_PUBLIC_URL?: string }).R2_PUBLIC_URL?.trim();
  if (publicBase) {
    return `${publicBase.replace(/\/+$/, "")}/${key}`;
  }
  return `/api/media/${key}`;
}
