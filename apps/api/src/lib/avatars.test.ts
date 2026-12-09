import { describe, expect, it } from "vitest";

import {
  buildAvatarKey,
  detectImageType,
  extractAvatarKey,
  parseMediaAvatarParams,
  resolveAvatarUrl,
} from "./avatars";
import app from "../index";
import mediaRoutes from "../routes/media";

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const WEBP_HEADER = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

describe("detectImageType", () => {
  it("recognizes JPEG, PNG, and WebP magic bytes", () => {
    expect(detectImageType(JPEG_HEADER)).toEqual({ ext: "jpg", contentType: "image/jpeg" });
    expect(detectImageType(PNG_HEADER)).toEqual({ ext: "png", contentType: "image/png" });
    expect(detectImageType(WEBP_HEADER)).toEqual({ ext: "webp", contentType: "image/webp" });
  });

  it("rejects SVG, HTML, and truncated payloads", () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(detectImageType(svg)).toBeNull();
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });
});

describe("avatar keys and URLs", () => {
  const sampleUuid = "123e4567-e89b-12d3-a456-426614174000";

  it("builds unique R2 keys per user", () => {
    const a = buildAvatarKey("user_123", "jpg");
    const b = buildAvatarKey("user_123", "jpg");
    expect(a).toMatch(/^avatars\/user_123\/[0-9a-f-]{36}\.jpg$/);
    expect(a).not.toBe(b);
  });

  it("rejects path traversal in user IDs or filenames", () => {
    expect(() => buildAvatarKey("../admin", "jpg")).toThrow();
    expect(parseMediaAvatarParams("../admin", `${sampleUuid}.jpg`)).toBeNull();
    expect(parseMediaAvatarParams("user_1", "not-a-uuid.jpg")).toBeNull();
    expect(parseMediaAvatarParams("user_1", `${sampleUuid}.svg`)).toBeNull();
    expect(parseMediaAvatarParams("user_1", `${sampleUuid}.jpg`)).toBe(
      `avatars/user_1/${sampleUuid}.jpg`,
    );
  });

  it("extracts keys from raw keys, relative media paths, and public URLs", () => {
    const key = `avatars/user_1/${sampleUuid}.webp`;
    expect(extractAvatarKey(key)).toBe(key);
    expect(extractAvatarKey(`/api/media/${key}`)).toBe(key);
    expect(extractAvatarKey(`https://media.farmbridge.in/${key}`)).toBe(key);
    expect(extractAvatarKey("https://example.com/random.png")).toBeNull();
  });

  it("resolves to /api/media by default and R2_PUBLIC_URL when configured", () => {
    const key = `avatars/user_1/${sampleUuid}.jpg`;
    expect(resolveAvatarUrl({} as CloudflareBindings, key)).toBe(`/api/media/${key}`);
    expect(
      resolveAvatarUrl(
        { R2_PUBLIC_URL: "https://media.farmbridge.in/" } as unknown as CloudflareBindings,
        key,
      ),
    ).toBe(`https://media.farmbridge.in/${key}`);
    expect(resolveAvatarUrl({} as CloudflareBindings, null)).toBeNull();
  });
});

describe("GET /api/media/avatars/:userId/:filename", () => {
  const sampleUuid = "123e4567-e89b-12d3-a456-426614174000";

  it("streams R2 objects with immutable cache and cross-origin headers", async () => {
    const fakeBucket = {
      get: async (key: string) => {
        if (key !== `avatars/user_1/${sampleUuid}.jpg`) return null;
        return {
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(JPEG_HEADER);
              controller.close();
            },
          }),
          httpEtag: '"etag-1"',
          writeHttpMetadata(headers: Headers) {
            headers.set("Content-Type", "image/jpeg");
          },
        };
      },
    } as unknown as R2Bucket;

    const response = await app.request(
      `/api/media/avatars/user_1/${sampleUuid}.jpg`,
      {},
      { AVATARS: fakeBucket } as CloudflareBindings,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG_HEADER);
  });

  it("returns 404 for invalid filenames without hitting R2", async () => {
    let called = false;
    const fakeBucket = {
      get: async () => {
        called = true;
        return null;
      },
    } as unknown as R2Bucket;

    const response = await mediaRoutes.request(
      "/api/media/avatars/user_1/../../secret.txt",
      {},
      { AVATARS: fakeBucket } as CloudflareBindings,
    );

    expect(response.status).toBe(404);
    expect(called).toBe(false);
  });
});
