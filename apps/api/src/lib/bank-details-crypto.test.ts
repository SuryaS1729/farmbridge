import { describe, expect, it } from "vitest";
import {
  BankDetailsKeyError,
  decryptAccountNumber,
  encryptAccountNumber,
  importBankDetailsKey,
} from "./bank-details-crypto";

function randomBase64Key() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe("bank-details-crypto", () => {
  it("rejects missing, invalid base64, or wrong-length keys", async () => {
    await expect(importBankDetailsKey(undefined)).rejects.toBeInstanceOf(BankDetailsKeyError);
    await expect(importBankDetailsKey("not-valid-base64!!!")).rejects.toBeInstanceOf(BankDetailsKeyError);
    await expect(importBankDetailsKey(btoa("short"))).rejects.toBeInstanceOf(BankDetailsKeyError);
  });

  it("encrypts and decrypts an account number bound to farmerId", async () => {
    const key = await importBankDetailsKey(randomBase64Key());
    const stored = await encryptAccountNumber(key, "farmer-1", "123456789012");

    expect(stored.startsWith("v1:")).toBe(true);
    expect(stored).not.toContain("123456789012");

    const decrypted = await decryptAccountNumber(key, "farmer-1", stored);
    expect(decrypted).toBe("123456789012");

    // Swapping ciphertext to another farmer row must fail AAD verification
    await expect(decryptAccountNumber(key, "farmer-2", stored)).rejects.toThrow();
  });

  it("supports fallback key rotation during decryption", async () => {
    const oldKey = await importBankDetailsKey(randomBase64Key());
    const newKey = await importBankDetailsKey(randomBase64Key());

    const oldCipher = await encryptAccountNumber(oldKey, "farmer-1", "9876543210");

    // Fails with new key alone
    await expect(decryptAccountNumber(newKey, "farmer-1", oldCipher)).rejects.toThrow();

    // Succeeds with [newKey, oldKey] fallback chain
    await expect(decryptAccountNumber([newKey, oldKey], "farmer-1", oldCipher)).resolves.toBe(
      "9876543210",
    );
  });
});
