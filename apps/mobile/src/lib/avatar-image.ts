import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

const AVATAR_SIZE = 720;
const DECODE_MAX_DIMENSION = 1440;
const JPEG_QUALITY = 0.85;

/**
 * Center-crops and scales any camera or gallery image to a 720×720 JPEG.
 * Decoding with maxWidth/maxHeight prevents memory spikes on high-megapixel cameras,
 * and a small square JPEG uploads fast even on slow rural mobile networks.
 */
export async function prepareAvatarImage(sourceUri: string): Promise<string> {
  const initialContext = ImageManipulator.manipulate(sourceUri, {
    maxWidth: DECODE_MAX_DIMENSION,
    maxHeight: DECODE_MAX_DIMENSION,
  });

  const decoded = await initialContext.renderAsync();
  try {
    const { width, height } = decoded;
    const side = Math.min(width, height);
    const originX = Math.max(0, Math.floor((width - side) / 2));
    const originY = Math.max(0, Math.floor((height - side) / 2));

    const cropContext = ImageManipulator.manipulate(decoded);
    if (width !== height) {
      cropContext.crop({ originX, originY, width: side, height: side });
    }
    if (side > AVATAR_SIZE) {
      cropContext.resize({ width: AVATAR_SIZE, height: AVATAR_SIZE });
    }

    const processed = await cropContext.renderAsync();
    try {
      const saved = await processed.saveAsync({
        format: SaveFormat.JPEG,
        compress: JPEG_QUALITY,
      });
      return saved.uri;
    } finally {
      processed.release?.();
    }
  } finally {
    decoded.release?.();
  }
}
