import type { OpenAPIHono } from "@hono/zod-openapi";

import { sessionSecurity } from "./auth-docs";

/**
 * The API's OpenAPI 3.1 document. Served at /doc locally and written to
 * openapi.json by `pnpm --filter api openapi`, so both always match.
 */
export function buildOpenApiDocument(app: OpenAPIHono<{ Bindings: CloudflareBindings }>) {
  return app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: { title: "FarmBridge API", version: "0.1.0" },
    // Every route needs a signed-in session unless it says otherwise.
    security: sessionSecurity,
  });
}
