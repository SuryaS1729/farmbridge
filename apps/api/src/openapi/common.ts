import { z } from "@hono/zod-openapi";

import type { ApiContext } from "../lib/with-verified-actor";

/** The error body every route sends: a message, plus per-field messages when a body fails validation. */
export const errorSchema = z
  .object({
    error: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
  })
  .openapi("Error");

/** Money and quantities travel as decimal strings so no client rounds them through a float. */
export const decimalString = z
  .string()
  .regex(/^\d+(?:\.\d+)?$/)
  .openapi({ example: "245.5000" });

/** A calendar date, YYYY-MM-DD, in India time. */
export const isoDate = z.iso.date().openapi({ example: "2026-12-06" });

const errorContent = { "application/json": { schema: errorSchema } };

/**
 * The replies withVerifiedActor can send before a handler runs.
 * No `as const`: it makes these keys strings ("401"), which the library ignores as status codes.
 */
export const verifiedActorErrors = {
  401: { description: "Not signed in.", content: errorContent },
  403: { description: "Phone number not verified, or role not allowed.", content: errorContent },
  500: { description: "The request could not be completed.", content: errorContent },
};

/** A timestamp as JSON sends it, ISO 8601 in UTC. */
export const timestamp = z.iso.datetime().openapi({ example: "2026-12-06T04:30:00.000Z" });

/** Any other documented error reply. */
export function errorResponse(description: string) {
  return { description, content: errorContent };
}

/** A required JSON request body. Required, so a request with no Content-Type is still validated. */
export function jsonBody<T extends z.ZodType>(schema: T) {
  return { required: true, content: { "application/json": { schema } } };
}

/** A JSON reply. */
export function jsonResponse<T extends z.ZodType>(description: string, schema: T) {
  return { description, content: { "application/json": { schema } } };
}

type ValidationResult =
  | { target: string; success: true }
  | { target: string; success: false; error: z.ZodError };

/**
 * Turns a failed request check into this API's 400 reply, so moving a route onto
 * OpenAPI doesn't change what clients see.
 *
 * - Bodies send the first problem as `error` and every problem under `fields`.
 * - `message` replaces `error` for a body, for routes that always used one sentence.
 * - `fields: false` leaves `fields` out, for routes that never sent it.
 * - Path and query problems send only `error`, from the schema's own message.
 */
export function validationHook(options: { message?: string; fields?: false } = {}) {
  return (result: ValidationResult, c: ApiContext) => {
    if (result.success) return;

    const isBody = result.target === "json";
    const error =
      (isBody ? options.message : undefined) ??
      result.error.issues[0]?.message ??
      "Check the request.";

    if (isBody && options.fields !== false) {
      return c.json({ error, fields: fieldErrors(result.error) }, 400);
    }
    return c.json({ error }, 400);
  };
}

function fieldErrors(error: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(z.flattenError(error).fieldErrors)) {
    if (Array.isArray(messages)) fields[key] = messages;
  }
  return fields;
}

/**
 * A named schema or null. Use this, not `.nullable()`, on a schema that has an
 * `.openapi("Name")`: `.nullable()` makes the shared component itself nullable,
 * so every other use of it turns nullable in generated clients too.
 */
export function orNull<T extends z.ZodType>(schema: T) {
  return z.union([schema, z.null()]);
}
