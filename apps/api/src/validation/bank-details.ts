import { z } from "zod";

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

export const saveBankDetailsSchema = z
  .object({
    accountHolderName: z
      .string()
      .trim()
      .min(2, "Enter the name exactly as it appears on the bank account.")
      .max(100, "Keep the account holder name to 100 characters or fewer."),
    // Spaces and dashes are allowed while typing and removed before saving.
    accountNumber: z
      .string()
      .transform((value) => value.replace(/[\s-]/g, ""))
      .pipe(
        z
          .string()
          .regex(/^\d{9,18}$/, "Account numbers are 9 to 18 digits."),
      ),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z]{4}0[A-Z0-9]{6}$/,
        "IFSC is 11 characters, like SBIN0001234. It is printed on your passbook or cheque.",
      ),
    bankName: optionalText(100, "Keep the bank name to 100 characters or fewer."),
    branchName: optionalText(100, "Keep the branch name to 100 characters or fewer."),
    upiId: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((value) => (value ? value : null))
      .pipe(
        z
          .string()
          .regex(/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.]{1,63}$/, "Enter a UPI ID like name@okaxis.")
          .nullable(),
      ),
  })
  .strict();

export type SaveBankDetailsInput = z.infer<typeof saveBankDetailsSchema>;
