/**
 * Field-level encryption for bank account numbers (AES-256-GCM, Web Crypto).
 *
 * Stored format: "v1:<iv base64>:<ciphertext base64>". The farmer's profile id
 * is bound in as additional data, so a ciphertext copied onto another farmer's
 * row will not decrypt. The "v1" prefix leaves room to rotate keys later.
 *
 * The key is the BANK_DETAILS_ENCRYPTION_KEY Worker secret: 32 random bytes,
 * base64-encoded (`openssl rand -base64 32`).
 */

const VERSION = "v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function importBankDetailsKey(secret: string | undefined) {
  if (!secret) {
    throw new BankDetailsKeyError("BANK_DETAILS_ENCRYPTION_KEY is not set.");
  }
  let raw: Uint8Array;
  try {
    raw = fromBase64(secret.trim());
  } catch {
    throw new BankDetailsKeyError("BANK_DETAILS_ENCRYPTION_KEY is not valid base64.");
  }
  if (raw.length !== 32) {
    throw new BankDetailsKeyError("BANK_DETAILS_ENCRYPTION_KEY must be 32 bytes.");
  }
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptAccountNumber(
  key: CryptoKey,
  farmerId: string,
  accountNumber: string,
) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(farmerId) },
    key,
    encoder.encode(accountNumber),
  );
  return `${VERSION}:${toBase64(iv)}:${toBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptAccountNumber(
  keyOrKeys: CryptoKey | CryptoKey[],
  farmerId: string,
  stored: string,
) {
  const [version, iv, ciphertext] = stored.split(":");
  if (version !== VERSION || !iv || !ciphertext) {
    throw new Error("Unrecognised encrypted account number format.");
  }
  const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
  if (keys.length === 0) {
    throw new BankDetailsKeyError("No decryption keys provided.");
  }
  const ivBytes = fromBase64(iv);
  const cipherBytes = fromBase64(ciphertext);
  const aad = encoder.encode(farmerId);

  let lastError: unknown;
  for (const key of keys) {
    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: ivBytes, additionalData: aad },
        key,
        cipherBytes,
      );
      return decoder.decode(plaintext);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export class BankDetailsKeyError extends Error {}
