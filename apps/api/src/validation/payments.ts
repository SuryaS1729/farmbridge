import { z } from "zod";

const quintalsPattern = /^\d{1,7}(?:\.\d{1,2})?$/;
const kilogramsPattern = /^\d{1,9}(?:\.\d{1,3})?$/;
const moneyPattern = /^\d{1,10}(?:\.\d{1,2})?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function isCalendarDate(value: string) {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/** Blank text counts as left out. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => (value ? value : undefined));

const inspectionNotes = optionalText(1000, "Keep the inspection notes under 1,000 characters.");

/** How much of the collected cocoa was accepted at inspection, in kg or quintals, plus notes. */
export const recordInspectionSchema = z.discriminatedUnion("quantityUnit", [
  z
    .object({
      quantityUnit: z.literal("kg"),
      quantity: z
        .string()
        .regex(kilogramsPattern, "Enter a kg weight with up to three decimal places.")
        .refine((value) => Number(value) > 0, "The accepted weight must be greater than zero."),
      notes: inspectionNotes,
    })
    .strict(),
  z
    .object({
      quantityUnit: z.literal("quintal"),
      quantity: z
        .string()
        .regex(quintalsPattern, "Enter a quintal weight with up to two decimal places.")
        .refine((value) => Number(value) > 0, "The accepted weight must be greater than zero."),
      notes: inspectionNotes,
    })
    .strict(),
]);

/** A payment the admin made outside the app, by UPI or bank transfer. */
export const recordPaymentSchema = z
  .object({
    amount: z
      .string()
      .regex(moneyPattern, "Enter an amount in rupees with up to two decimal places.")
      .refine((value) => Number(value) > 0, "The amount must be greater than zero."),
    paidOn: z
      .string()
      .regex(datePattern, "Enter a valid payment date.")
      .refine(isCalendarDate, "Enter a valid payment date."),
    method: z.enum(["upi", "bank_transfer"], { error: "Choose UPI or bank transfer." }),
    reference: optionalText(100, "Keep the reference under 100 characters."),
    note: optionalText(500, "Keep the note under 500 characters."),
  })
  .strict();

export const voidPaymentSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, "Say why this payment is being voided.")
      .max(500, "Keep the reason under 500 characters."),
  })
  .strict();
