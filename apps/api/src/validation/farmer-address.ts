import { z } from "zod";

export const MAX_ADDRESSES_PER_FARMER = 10;

const ALLOWED_MAPS_HOSTS = new Set([
  "maps.google.com",
  "www.google.com",
  "google.com",
  "maps.app.goo.gl",
  "goo.gl",
]);

/** Validates an optional Google Maps link (exact pin or shared link). */
export function isValidGoogleMapsUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MAPS_HOSTS.has(host)) return false;
  if (host === "www.google.com" || host === "google.com") {
    return parsed.pathname.startsWith("/maps");
  }
  if (host === "goo.gl") {
    return parsed.pathname.startsWith("/maps");
  }
  return true;
}

const coordinateString = (min: number, max: number, label: string) =>
  z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((value) => {
      if (value === undefined || value === null) return null;
      const trimmed = typeof value === "number" ? value.toFixed(6) : value.trim();
      return trimmed ? trimmed : null;
    })
    .refine(
      (value) => {
        if (value === null) return true;
        if (!/^-?\d{1,3}(?:\.\d{1,6})?$/.test(value)) return false;
        const num = Number(value);
        return Number.isFinite(num) && num >= min && num <= max;
      },
      `Enter a valid ${label} between ${min} and ${max}.`,
    );

export const optionalMapsUrlSchema = z
  .string()
  .trim()
  .max(500, "Keep the Google Maps link to 500 characters or fewer.")
  .optional()
  .nullable()
  .transform((value) => (value ? value : null))
  .refine(
    (value) => value === null || (value.length >= 10 && isValidGoogleMapsUrl(value)),
    "Enter a valid Google Maps link (e.g. https://maps.app.goo.gl/... or https://www.google.com/maps/...).",
  );

export const optionalLatitudeSchema = coordinateString(-90, 90, "latitude");
export const optionalLongitudeSchema = coordinateString(-180, 180, "longitude");

function hasCoordsTogether(data: { latitude?: string | null; longitude?: string | null }) {
  return (data.latitude == null) === (data.longitude == null);
}

export const addressFields = {
  label: z
    .string()
    .trim()
    .min(1, "Give this address a short name, like Home.")
    .max(40, "Keep the address name to 40 characters or fewer."),
  address: z
    .string()
    .trim()
    .min(5, "Enter the address with a landmark, at least 5 characters.")
    .max(500, "Keep the address to 500 characters or fewer."),
  latitude: optionalLatitudeSchema,
  longitude: optionalLongitudeSchema,
  mapsUrl: optionalMapsUrlSchema,
};

export const saveAddressSchema = z
  .object(addressFields)
  .strict()
  .refine(hasCoordsTogether, {
    message: "Provide both latitude and longitude together.",
    path: ["latitude"],
  });

export const createAddressSchema = z
  .object({ ...addressFields, isDefault: z.boolean().optional() })
  .strict()
  .refine(hasCoordsTogether, {
    message: "Provide both latitude and longitude together.",
    path: ["latitude"],
  });

export type SaveAddressInput = z.infer<typeof saveAddressSchema>;
