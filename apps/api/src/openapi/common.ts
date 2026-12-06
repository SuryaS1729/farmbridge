import { z } from "@hono/zod-openapi";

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
