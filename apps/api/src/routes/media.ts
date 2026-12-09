import { Hono } from "hono";

import { parseMediaAvatarParams } from "../lib/avatars";

const routes = new Hono<{ Bindings: CloudflareBindings }>();

/**
 * Serves farmer profile photos directly from R2 when no separate R2 public domain
 * is configured. Keys contain a random UUIDv4 and never overwrite in place, so
 * responses are safe to cache immutably.
 */
routes.get("/api/media/avatars/:userId/:filename", async (c) => {
  const key = parseMediaAvatarParams(c.req.param("userId"), c.req.param("filename"));
  if (!key) {
    return c.json({ error: "Photo not found." }, 404);
  }

  const object = await c.env.AVATARS.get(key, {
    onlyIf: c.req.raw.headers,
  });

  if (!object) {
    return c.json({ error: "Photo not found." }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "image/jpeg");
  }
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  // Override secureHeaders()'s same-origin CORP so the admin web app can render <img> cross-origin.
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");

  if (!("body" in object)) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(object.body, { status: 200, headers });
});

export default routes;
