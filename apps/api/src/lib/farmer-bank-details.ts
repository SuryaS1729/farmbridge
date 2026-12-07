import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";

import type { createDb } from "../db/client";
import { deals, farmerBankDetailEvents, farmerBankDetails, farmerProfile, offers } from "../db/schema";
import type { ApiContext } from "./with-verified-actor";
import { BankDetailsKeyError, encryptAccountNumber, importBankDetailsKey } from "./bank-details-crypto";
import { MAX_BANK_ACCOUNTS_PER_FARMER, type SaveBankDetailsInput } from "../validation/bank-details";

type Database = ReturnType<typeof createDb>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type BankDetailsKey = CryptoKey;

/** Everything about a saved account except the full number. */
export const maskedBankColumns = {
  id: farmerBankDetails.id,
  label: farmerBankDetails.label,
  isDefault: farmerBankDetails.isDefault,
  accountHolderName: farmerBankDetails.accountHolderName,
  accountNumberLast4: farmerBankDetails.accountNumberLast4,
  ifsc: farmerBankDetails.ifsc,
  bankName: farmerBankDetails.bankName,
  branchName: farmerBankDetails.branchName,
  upiId: farmerBankDetails.upiId,
  updatedAt: farmerBankDetails.updatedAt,
};

/** Accounts the farmer hasn't removed. Removed ones stay only for deals that point at them. */
export const activeBankAccount = isNull(farmerBankDetails.removedAt);

/** The encryption key, or null (logged) when it is missing or malformed. */
export async function loadBankDetailsKey(c: ApiContext): Promise<BankDetailsKey | null> {
  try {
    return await importBankDetailsKey(c.env.BANK_DETAILS_ENCRYPTION_KEY);
  } catch (error) {
    if (error instanceof BankDetailsKeyError) {
      console.error("Bank details are unavailable:", error.message);
      return null;
    }
    throw error;
  }
}

/**
 * Saves a new bank account for the farmer and records it. The first account always
 * becomes the default. Returns null when the farmer already has the most allowed.
 */
export async function createFarmerBankAccount(
  tx: Transaction,
  key: BankDetailsKey,
  farmerId: string,
  actorId: string,
  input: SaveBankDetailsInput & { isDefault?: boolean },
) {
  // Serialize bank-account creation per farmer to prevent max-limit bypass and default-flag races.
  await tx
    .select({ id: farmerProfile.id })
    .from(farmerProfile)
    .where(eq(farmerProfile.id, farmerId))
    .for("update");

  const [{ total }] = await tx
    .select({ total: count() })
    .from(farmerBankDetails)
    .where(and(eq(farmerBankDetails.farmerId, farmerId), activeBankAccount));
  if (total >= MAX_BANK_ACCOUNTS_PER_FARMER) return null;

  const makeDefault = total === 0 || input.isDefault === true;
  if (makeDefault) {
    await tx
      .update(farmerBankDetails)
      .set({ isDefault: false })
      .where(and(eq(farmerBankDetails.farmerId, farmerId), eq(farmerBankDetails.isDefault, true)));
  }

  const { accountNumber, isDefault: _isDefault, ...rest } = input;
  const [created] = await tx
    .insert(farmerBankDetails)
    .values({
      ...rest,
      farmerId,
      isDefault: makeDefault,
      accountNumberEncrypted: await encryptAccountNumber(key, farmerId, accountNumber),
      accountNumberLast4: accountNumber.slice(-4),
    })
    .returning(maskedBankColumns);

  await tx.insert(farmerBankDetailEvents).values({
    farmerId,
    bankDetailId: created.id,
    eventType: "created",
    actorType: "farmer",
    actorId,
  });
  return created;
}

/** After the default account is removed, make the newest remaining one the default. */
export async function promoteNewestBankAccount(tx: Transaction, farmerId: string) {
  const [newest] = await tx
    .select({ id: farmerBankDetails.id })
    .from(farmerBankDetails)
    .where(and(eq(farmerBankDetails.farmerId, farmerId), activeBankAccount))
    .orderBy(desc(farmerBankDetails.createdAt))
    .limit(1);
  if (newest) {
    await tx.update(farmerBankDetails).set({ isDefault: true }).where(eq(farmerBankDetails.id, newest.id));
  }
}

/** True while an open quote or an open deal is set to be paid into this account. */
export async function bankAccountInUse(tx: Transaction, bankDetailId: string) {
  const [quote] = await tx
    .select({ id: offers.id })
    .from(offers)
    .where(
      and(
        eq(offers.bankDetailId, bankDetailId),
        inArray(offers.status, ["pending", "invalid_needs_revision"]),
      ),
    )
    .limit(1);
  if (quote) return true;
  const [deal] = await tx
    .select({ id: deals.id })
    .from(deals)
    .where(and(eq(deals.bankDetailId, bankDetailId), eq(deals.status, "open")))
    .limit(1);
  return Boolean(deal);
}

/** A saved account of this farmer that hasn't been removed, or undefined. */
export async function findActiveBankAccount(tx: Transaction, farmerId: string, bankDetailId: string) {
  const [account] = await tx
    .select({ id: farmerBankDetails.id, accountNumberLast4: farmerBankDetails.accountNumberLast4 })
    .from(farmerBankDetails)
    .where(
      and(
        eq(farmerBankDetails.id, bankDetailId),
        eq(farmerBankDetails.farmerId, farmerId),
        activeBankAccount,
      ),
    )
    .for("key share")
    .limit(1);
  return account;
}


// ---------- Bank and branch names from the IFSC ----------

type BranchNames = { bankName: string | null; branchName: string | null };

/**
 * The bank and branch for an IFSC, from Razorpay's free public directory. Only the IFSC
 * (a public branch code) is sent. Null when the code is unknown or the directory is slow
 * or down: a missing name never blocks saving an account.
 */
export async function lookupIfscBranch(ifsc: string): Promise<BranchNames | null> {
  try {
    const response = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { BANK?: unknown; BRANCH?: unknown };
    if (typeof data.BANK !== "string" || !data.BANK) return null;
    return {
      bankName: data.BANK.slice(0, 100),
      branchName: typeof data.BRANCH === "string" && data.BRANCH ? data.BRANCH.slice(0, 100) : null,
    };
  } catch {
    return null;
  }
}

/**
 * Account details about to be saved, with the bank and branch filled in from the IFSC
 * when the phone didn't send them (its own lookup hadn't finished or failed). Call it
 * before opening a transaction, so no lock is held during the lookup.
 */
export async function withBranchNames<T extends { ifsc: string } & Partial<BranchNames>>(input: T): Promise<T> {
  if (input.bankName && input.branchName) return input;
  const found = await lookupIfscBranch(input.ifsc);
  if (!found) return input;
  return {
    ...input,
    bankName: input.bankName ?? found.bankName,
    branchName: input.branchName ?? found.branchName,
  };
}

/**
 * For the admin: fills in the bank and branch of accounts saved without them, and stores
 * what was found so each IFSC is looked up once. updatedAt is left alone: the names come
 * from the IFSC already saved, not from a change by the farmer.
 */
export async function fillMissingBranchNames<T extends { id: string; ifsc: string } & BranchNames>(
  db: Database,
  accounts: T[],
): Promise<T[]> {
  return Promise.all(
    accounts.map(async (account) => {
      if (account.bankName && account.branchName) return account;
      const found = await lookupIfscBranch(account.ifsc);
      if (!found) return account;
      const names = {
        bankName: account.bankName ?? found.bankName,
        branchName: account.branchName ?? found.branchName,
      };
      await db.update(farmerBankDetails).set(names).where(eq(farmerBankDetails.id, account.id));
      return { ...account, ...names };
    }),
  );
}
