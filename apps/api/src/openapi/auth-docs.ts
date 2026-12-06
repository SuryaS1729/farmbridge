import { z, type OpenAPIHono } from "@hono/zod-openapi";

import { timestamp } from "./common";

// Better Auth serves /api/auth/* itself (see index.ts). These entries only
// document the four endpoints the farmer app uses, so a client without a
// Better Auth SDK (such as a native Android app) knows how to sign in.
// They describe better-auth 1.7.12; check them when upgrading it.

/** The cookie name over plain HTTP. Better Auth adds `__Secure-` in front over HTTPS. */
export const SESSION_COOKIE = "better-auth.session_token";

/** The security scheme every /api route except sign-in requires. */
export const sessionSecurity = [{ session: [] }];

/** Better Auth's own error body, which differs from this API's `{ error }`. */
const authErrorSchema = z
  .object({
    message: z.string(),
    code: z.string().optional().openapi({ example: "INVALID_OTP" }),
  })
  .openapi("AuthError");

const authErrorContent = { "application/json": { schema: authErrorSchema } };

const phoneNumber = z
  .string()
  .openapi({ description: "E.164, with the +91 country code.", example: "+919876543210" });

const authUserSchema = z
  .object({
    id: z.string(),
    name: z.string().openapi({ description: "The phone number until onboarding saves the name as on Aadhaar." }),
    email: z.string().openapi({ description: "A placeholder address; farmers have no email." }),
    emailVerified: z.boolean(),
    image: z.string().nullable().optional(),
    phoneNumber: z.string(),
    phoneNumberVerified: z.boolean(),
    role: z.enum(["farmer", "admin"]),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .openapi("AuthUser");

const authSessionSchema = z
  .object({
    id: z.string(),
    userId: z.string(),
    expiresAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .openapi("AuthSession");

const tooManyRequests = {
  description: "More than 10 phone-number requests in a minute.",
  content: authErrorContent,
};

export function registerAuthDocs(app: OpenAPIHono<{ Bindings: CloudflareBindings }>) {
  const registry = app.openAPIRegistry;

  registry.registerComponent("securitySchemes", "session", {
    type: "apiKey",
    in: "cookie",
    name: SESSION_COOKIE,
    description: [
      "The session cookie set by POST /api/auth/phone-number/verify.",
      "Send back the Set-Cookie value as it is: it is signed, so the `token` in the verify reply does not work on its own.",
      `Over HTTPS the cookie is named __Secure-${SESSION_COOKIE}.`,
      "A POST to /api/auth/* that sends this cookie must also send a trusted Origin header, `farmer://` for the farmer app.",
    ].join(" "),
  });

  registry.registerPath({
    method: "post",
    path: "/api/auth/phone-number/send-otp",
    tags: ["Auth"],
    summary: "Text a 6-digit sign-in code to a phone number",
    security: [],
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: z.object({ phoneNumber }) } },
      },
    },
    responses: {
      200: {
        description: "The code was sent.",
        content: { "application/json": { schema: z.object({ message: z.string() }) } },
      },
      429: tooManyRequests,
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/auth/phone-number/verify",
    tags: ["Auth"],
    summary: "Check the code and sign in, creating the account on first sign-in",
    description:
      "Sets the session cookie. A wrong code can be retried until 3 attempts are used, then a new code is needed.",
    security: [],
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ phoneNumber, code: z.string().openapi({ example: "123456" }) }),
          },
        },
      },
    },
    responses: {
      200: {
        description: "Signed in. The session is in the Set-Cookie header.",
        headers: z.object({
          "set-cookie": z.string().openapi({ description: `${SESSION_COOKIE}=<signed token>; ...` }),
        }),
        content: {
          "application/json": {
            schema: z.object({
              status: z.boolean(),
              token: z.string().nullable().openapi({ description: "Unsigned; use the cookie instead." }),
              user: authUserSchema,
            }),
          },
        },
      },
      400: { description: "Wrong, expired or unknown code.", content: authErrorContent },
      403: { description: "Too many wrong attempts for this code.", content: authErrorContent },
      429: tooManyRequests,
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/auth/get-session",
    tags: ["Auth"],
    summary: "The signed-in user and session",
    security: sessionSecurity,
    responses: {
      200: {
        description: "The session, or null when not signed in.",
        content: {
          "application/json": {
            schema: z.object({ session: authSessionSchema, user: authUserSchema }).nullable(),
          },
        },
      },
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/auth/sign-out",
    tags: ["Auth"],
    summary: "End the session",
    description: "Needs the trusted Origin header, because it sends the session cookie.",
    security: sessionSecurity,
    responses: {
      200: {
        description: "Signed out; the cookie is cleared.",
        content: { "application/json": { schema: z.object({ success: z.boolean() }) } },
      },
      403: { description: "Missing or untrusted Origin header.", content: authErrorContent },
    },
  });
}
