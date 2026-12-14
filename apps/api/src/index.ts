import { sql } from "drizzle-orm";
import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { createDb } from "./db/client";
import { createAuth } from "./auth";
import { registerAuthDocs } from "./openapi/auth-docs";
import { buildOpenApiDocument } from "./openapi/document";
import adminRoutes from "./routes/admin";
import bankDetailRoutes from "./routes/bank-details";
import driverRoutes from "./routes/drivers";
import farmerRoutes from "./routes/farmer";
import mediaRoutes from "./routes/media";
import offerRoutes from "./routes/offers";
import priceRoutes from "./routes/prices";

const DEFAULT_ALLOWED_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

function getAllowedOrigins(env: CloudflareBindings): string[] {
  const configured = (env as unknown as { ALLOWED_ORIGINS?: string }).ALLOWED_ORIGINS;
  if (!configured) return DEFAULT_ALLOWED_ORIGINS;
  const parsed = configured
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_ALLOWED_ORIGINS;
}

const app = new OpenAPIHono<{ Bindings: CloudflareBindings }>();

const defaultSecureHeaders = secureHeaders();
const mediaSecureHeaders = secureHeaders({ crossOriginResourcePolicy: "cross-origin" });

app.use("*", (c, next) =>
  c.req.path.startsWith("/api/media/")
    ? mediaSecureHeaders(c, next)
    : defaultSecureHeaders(c, next),
);

app.use(
  "/api/*",
  cors({
    origin: (origin, c) => {
      const allowed = getAllowedOrigins(c.env);
      return allowed.includes(origin) ? origin : "";
    },
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

// Reject cross-origin browser mutations on cookie-authenticated routes.
// Non-browser clients (e.g., Expo mobile) omit the Origin header and pass through.
app.use("/api/*", async (c, next) => {
  const method = c.req.method;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !c.req.path.startsWith("/api/auth/")) {
    const origin = c.req.header("origin");
    if (origin) {
      const allowed = getAllowedOrigins(c.env);
      if (!allowed.includes(origin)) {
        return c.json({ error: "Cross-origin request blocked." }, 403);
      }
    }
  }
  await next();
});

// OpenAPI routes parse JSON bodies before the handler runs. Send a body that
// isn't JSON back in the same { error } shape as every other API error.
app.onError((error, c) => {
  if (error instanceof HTTPException) {
    if (error.status === 400 && error.message.startsWith("Malformed JSON")) {
      return c.json({ error: "Request body must be valid JSON." }, 400);
    }
    return error.getResponse();
  }

  console.error(error);
  return c.json({ error: "Internal Server Error" }, 500);
});

app.route("/", priceRoutes);
app.route("/", offerRoutes);
app.route("/", adminRoutes);
app.route("/", driverRoutes);
app.route("/", farmerRoutes);
app.route("/", mediaRoutes);
app.route("/", bankDetailRoutes);

app.get("/", (c) => c.json({ service: "farmbridge-api", ok: true }));
app.get("/health", (c) => c.json({ ok: true }));

registerAuthDocs(app);

// The API contract, for generating clients. Local only, so production doesn't list its routes.
app.get("/doc", (c) => {
  const { hostname } = new URL(c.req.url);
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    return c.notFound();
  }

  return c.json(buildOpenApiDocument(app));
});

app.all("/api/auth/*", async (c) => {
  const { client, db } = createDb(c.env.HYPERDRIVE.connectionString);

  try {
    await client.connect();

    const auth = createAuth(db, {
      secret: c.env.BETTER_AUTH_SECRET,
      baseURL: c.env.BETTER_AUTH_URL,
      trustedOrigins: getAllowedOrigins(c.env),
    });

    return await auth.handler(c.req.raw);
  } catch (error) {
    console.error("Better Auth request failed", error);
    return c.json({ error: "Authentication request failed" }, 500);
  } finally {
    await client.end();
  }
});

app.get("/health/db", async (c) => {
  const { client, db } = createDb(c.env.HYPERDRIVE.connectionString);

  try {
    await client.connect();
    await db.execute(sql`select 1`);

    return c.json({ ok: true, database: "connected" });
  } catch (error) {
    console.error("Database connection failed", error);
    return c.json({ ok: false, database: "disconnected" }, 500);
  } finally {
    await client.end();
  }
});

export default app;
