import { sql } from "drizzle-orm";
import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { createDb } from "./db/client";
import { createAuth } from "./auth";
import { registerAuthDocs, sessionSecurity } from "./openapi/auth-docs";
import adminRoutes from "./routes/admin";
import bankDetailRoutes from "./routes/bank-details";
import farmerRoutes from "./routes/farmer";
import offerRoutes from "./routes/offers";
import priceRoutes from "./routes/prices";

const app = new OpenAPIHono<{ Bindings: CloudflareBindings }>();

app.use(
  "/api/*",
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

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
  return c.text("Internal Server Error", 500);
});

app.route("/", priceRoutes);
app.route("/", offerRoutes);
app.route("/", adminRoutes);
app.route("/", farmerRoutes);
app.route("/", bankDetailRoutes);

app.get("/", (c) => c.text("Hello Sahithi!"));

registerAuthDocs(app);

// The API contract, for generating clients. Local only, so production doesn't list its routes.
app.get("/doc", (c) => {
  const { hostname } = new URL(c.req.url);
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    return c.notFound();
  }

  return c.json(
    app.getOpenAPI31Document({
      openapi: "3.1.0",
      info: { title: "FarmBridge API", version: "0.1.0" },
      // Every route needs a signed-in session unless it says otherwise.
      security: sessionSecurity,
    }),
  );
});

app.all("/api/auth/*", async (c) => {
  const { client, db } = createDb(c.env.HYPERDRIVE.connectionString);

  try {
    await client.connect();

    const auth = createAuth(db, {
      secret: c.env.BETTER_AUTH_SECRET,
      baseURL: c.env.BETTER_AUTH_URL,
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
