import { z } from "zod";
import { optionalMapsUrlSchema } from "./farmer-address";

const capacityPattern = /^\d{1,6}(?:\.\d{1,2})?$/;

/**
 * Normalizes an Indian mobile number (10 digits, 0-prefixed, 91-prefixed, or +91-prefixed)
 * into E.164 `+91XXXXXXXXXX`. Returns null if it doesn't look like a valid phone number.
 */
export function normalizeIndianPhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0") && /^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  // Allow other valid E.164 numbers if explicitly prefixed with '+'.
  if (trimmed.startsWith("+") && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

const phoneNumberSchema = z
  .string()
  .trim()
  .transform((value) => normalizeIndianPhone(value) ?? "")
  .refine((value) => value.length >= 10, "Enter a valid 10-digit Indian mobile number.");

const optionalText = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null))
    .refine((value) => value === null || value.length >= min, message);

const optionalCapacitySchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value ? value : null))
  .refine(
    (value) => value === null || (capacityPattern.test(value) && Number(value) > 0),
    "Enter vehicle capacity in quintals (up to two decimals), greater than zero.",
  );

export const saveDriverSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter the driver's name (at least 2 characters).")
      .max(80, "Keep the driver's name to 80 characters or fewer."),
    phoneNumber: phoneNumberSchema,
    vehicleNumber: optionalText(2, 30, "Vehicle number must be between 2 and 30 characters.").transform(
      (value) => (value ? value.toUpperCase() : null),
    ),
    vehicleCapacityQuintals: optionalCapacitySchema,
    notes: optionalText(1, 500, "Keep driver notes under 500 characters."),
  })
  .strict();

export const updateDriverSchema = saveDriverSchema
  .extend({
    isActive: z.boolean().optional(),
  })
  .strict();

export const dispatchChannelSchema = z
  .enum(["whatsapp_link", "manual_copy", "whatsapp_api", "arattai_api"])
  .default("whatsapp_link");

const driverTargetFields = {
  driverId: z.string().uuid("Select a valid driver.").optional().nullable(),
  driverName: optionalText(2, 80, "Enter the driver's name (2–80 characters)."),
  driverPhoneNumber: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value ? value : null))
    .refine(
      (value) => value === null || normalizeIndianPhone(value) !== null,
      "Enter a valid 10-digit Indian mobile number for the driver.",
    )
    .transform((value) => (value ? normalizeIndianPhone(value) : null)),
  vehicleNumber: optionalText(2, 30, "Vehicle number must be between 2 and 30 characters.").transform(
    (value) => (value ? value.toUpperCase() : null),
  ),
  channel: dispatchChannelSchema,
  instructions: optionalText(1, 500, "Keep pickup instructions under 500 characters."),
};

function hasValidDriverTarget(data: {
  driverId?: string | null;
  driverName?: string | null;
  driverPhoneNumber?: string | null;
}) {
  if (data.driverId) return true;
  return Boolean(data.driverName && data.driverPhoneNumber);
}

const driverTargetMessage = {
  message: "Choose a saved driver or enter the driver's name and phone number.",
  path: ["driverId"],
};

export const dispatchDealSchema = z
  .object({
    ...driverTargetFields,
    /** Optional override/addition of a Google Maps link saved onto the deal when dispatching. */
    pickupMapsUrl: optionalMapsUrlSchema,
    /** Optional reason when reassigning an already-dispatched deal to a different driver. */
    reassignReason: optionalText(1, 500, "Keep the reassignment reason under 500 characters."),
  })
  .strict()
  .refine(hasValidDriverTarget, driverTargetMessage);

export const resendDispatchSchema = z
  .object({
    channel: dispatchChannelSchema,
    instructions: optionalText(1, 500, "Keep pickup instructions under 500 characters."),
    pickupMapsUrl: optionalMapsUrlSchema,
  })
  .strict();

export const cancelDispatchSchema = z
  .object({
    reason: optionalText(1, 500, "Keep the reason under 500 characters."),
  })
  .strict();

export const batchDispatchSchema = z
  .object({
    dealIds: z
      .array(z.string().uuid("Invalid deal ID."))
      .min(1, "Select at least one pickup stop.")
      .max(25, "Dispatch up to 25 stops in a single route.")
      .refine((ids) => new Set(ids).size === ids.length, "Duplicate deals selected."),
    ...driverTargetFields,
    reassignReason: optionalText(1, 500, "Keep the reassignment reason under 500 characters."),
  })
  .strict()
  .refine(hasValidDriverTarget, driverTargetMessage);

export type SaveDriverInput = z.infer<typeof saveDriverSchema>;
export type UpdateDriverInput = z.infer<typeof updateDriverSchema>;
export type DispatchDealInput = z.infer<typeof dispatchDealSchema>;
export type BatchDispatchInput = z.infer<typeof batchDispatchSchema>;
