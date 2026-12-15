import { describe, expect, it } from "vitest";

import {
  buildMultiStopMessage,
  buildPickupPhotoKey,
  buildPickupSlipUrl,
  buildSingleStopMessage,
  buildWhatsAppUrl,
  computeDispatchStaleness,
  computeSlipExpiry,
  constantTimeEqual,
  generateHandoffOtp,
  generateSlipToken,
  hashSlipToken,
  isValidHandoffOtp,
  isValidSlipTokenFormat,
  parseMediaPickupPhotoParams,
  resolveMapsLink,
  type DriverStopInfo,
} from "./driver-dispatch";
import { isValidGoogleMapsUrl } from "../validation/farmer-address";
import { normalizeIndianPhone } from "../validation/drivers";

const sampleStop: DriverStopInfo = {
  dealId: "12345678-aaaa-bbbb-cccc-1234567890ab",
  farmerName: "Venkata Rao",
  farmerPhoneNumber: "+919876543210",
  farmerVillage: "Rampachodavaram",
  farmerMandal: "East Godavari",
  pickupScheduledOn: "2026-12-12",
  pickupLocation: "Near Panchayat Office, red gate",
  pickupLatitude: "17.452100",
  pickupLongitude: "81.789200",
  pickupMapsUrl: null,
  quantityKg: "450.000",
  quantityQuintals: "4.5",
};

describe("phone normalization", () => {
  it("normalizes 10-digit, 0-prefixed, 91-prefixed, and spaced Indian mobile numbers", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("09876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("91 98765 43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("+91-98765-43210")).toBe("+919876543210");
  });

  it("rejects invalid numbers", () => {
    expect(normalizeIndianPhone("12345")).toBeNull();
    expect(normalizeIndianPhone("5551234567")).toBeNull();
    expect(normalizeIndianPhone("not a phone")).toBeNull();
  });
});

describe("Google Maps URL validation & resolution", () => {
  it("accepts Google Maps domains and rejects unrelated URLs", () => {
    expect(isValidGoogleMapsUrl("https://maps.app.goo.gl/abc123XYZ")).toBe(true);
    expect(isValidGoogleMapsUrl("https://www.google.com/maps/place/Eluru")).toBe(true);
    expect(isValidGoogleMapsUrl("https://maps.google.com/?q=17.45,81.78")).toBe(true);
    expect(isValidGoogleMapsUrl("https://goo.gl/maps/abcdef")).toBe(true);
    expect(isValidGoogleMapsUrl("https://evil.example.com/maps")).toBe(false);
    expect(isValidGoogleMapsUrl("javascript:alert(1)")).toBe(false);
  });

  it("prefers exact lat/lng over mapsUrl and text fallback", () => {
    const exact = resolveMapsLink(sampleStop);
    expect(exact).toEqual({
      url: "https://www.google.com/maps/search/?api=1&query=17.452100%2C81.789200",
      exact: true,
    });

    const pasted = resolveMapsLink({
      ...sampleStop,
      pickupLatitude: null,
      pickupLongitude: null,
      pickupMapsUrl: "https://maps.app.goo.gl/farm123",
    });
    expect(pasted).toEqual({ url: "https://maps.app.goo.gl/farm123", exact: true });

    const approx = resolveMapsLink({
      ...sampleStop,
      pickupLatitude: null,
      pickupLongitude: null,
      pickupMapsUrl: null,
    });
    expect(approx?.exact).toBe(false);
    expect(approx?.url).toContain("Rampachodavaram");
  });
});

describe("driver WhatsApp message formatting", () => {
  it("formats a single-stop pickup without exposing commercial pricing", () => {
    const text = buildSingleStopMessage(sampleStop, {
      businessDate: "2026-12-12",
      instructions: "Call 30 mins before reaching",
      adminPhoneNumber: "+919000011111",
    });

    expect(text).toContain("FARMBRIDGE PICKUP (FB-123456)");
    expect(text).toContain("Date: Today (12 Dec)");
    expect(text).toContain("Farmer: Venkata Rao");
    expect(text).toContain("Phone: +91 98765 43210");
    expect(text).toContain("Qty to pick up: 4.5 qtl (450 kg)");
    expect(text).toContain("Maps: https://www.google.com/maps/search/?api=1&query=17.452100%2C81.789200");
    expect(text).toContain("Note: Call 30 mins before reaching");
    expect(text).toContain("Admin contact: +91 90000 11111");
    expect(text).not.toContain("₹");

    const waUrl = buildWhatsAppUrl("+919111122222", text);
    expect(waUrl.startsWith("https://wa.me/919111122222?text=")).toBe(true);
  });

  it("formats a multi-stop route with combined weight and numbered stops", () => {
    const secondStop: DriverStopInfo = {
      ...sampleStop,
      dealId: "abcdef00-1111-2222-3333-444444444444",
      farmerName: "Lakshmi Devi",
      farmerPhoneNumber: "+919876500000",
      pickupLatitude: null,
      pickupLongitude: null,
      pickupMapsUrl: null,
      quantityKg: "300.000",
      quantityQuintals: "3",
    };

    const text = buildMultiStopMessage([sampleStop, secondStop], {
      businessDate: "2026-12-12",
      adminPhoneNumber: "+919000011111",
    });

    expect(text).toContain("FARMBRIDGE PICKUP ROUTE — Today (12 Dec)");
    expect(text).toContain("2 stops · Total: 7.5 qtl (750 kg)");
    expect(text).toContain("1. Venkata Rao (FB-123456) · 4.5 qtl (450 kg)");
    expect(text).toContain("2. Lakshmi Devi (FB-ABCDEF) · 3 qtl (300 kg)");
    expect(text).toContain("Maps (approx):");
  });
});

describe("dispatch staleness detection", () => {
  it("flags changed pickup date, location, or maps pin", () => {
    const baseDeal = {
      pickupScheduledOn: "2026-12-12",
      pickupLocation: "Near Panchayat Office",
      pickupLatitude: null,
      pickupLongitude: null,
      pickupMapsUrl: "https://maps.app.goo.gl/old",
    };
    const sent = {
      sentPickupDate: "2026-12-12",
      sentPickupLocation: "Near Panchayat Office",
      sentMapsUrl: "https://maps.app.goo.gl/old",
    };

    expect(computeDispatchStaleness(sent, baseDeal)).toEqual([]);
    expect(
      computeDispatchStaleness(sent, {
        ...baseDeal,
        pickupLocation: "New drying yard behind temple",
        pickupScheduledOn: "2026-12-13",
      }),
    ).toEqual(["pickup_date", "pickup_location"]);
  });
});

describe("pickup slip tokens, URLs, and photo keys", () => {
  it("generates high-entropy URL-safe tokens with deterministic SHA-256 hashes", async () => {
    const token = generateSlipToken();
    expect(isValidSlipTokenFormat(token)).toBe(true);
    expect(isValidSlipTokenFormat("short")).toBe(false);
    expect(isValidSlipTokenFormat("bad token with spaces !!!!!!!!!!!!!!!!!!")).toBe(false);

    const hashA = await hashSlipToken(token);
    const hashB = await hashSlipToken(token);
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
  });

  it("includes the pickup slip link in single and multi-stop WhatsApp messages", () => {
    const slipUrl = buildPickupSlipUrl("https://admin.farmbridge.in/", "a".repeat(43));
    expect(slipUrl).toBe(`https://admin.farmbridge.in/p/${"a".repeat(43)}`);

    const single = buildSingleStopMessage(sampleStop, { slipUrl });
    expect(single).toContain(slipUrl);

    const multi = buildMultiStopMessage([sampleStop, sampleStop], { slipUrl });
    expect(multi).toContain(slipUrl);
  });

  it("computes expiry 72h after pickup date and validates R2 scale photo keys", () => {
    const now = new Date("2026-12-12T06:00:00Z");
    const expiry = computeSlipExpiry(["2026-12-15"], now);
    expect(expiry.getTime()).toBeGreaterThan(Date.parse("2026-12-18T00:00:00Z"));

    const dispatchId = "12345678-1234-4234-8234-1234567890ab";
    const key = buildPickupPhotoKey(dispatchId, "jpg");
    const filename = key.split("/").pop()!;
    expect(parseMediaPickupPhotoParams(dispatchId, filename)).toBe(key);
    expect(parseMediaPickupPhotoParams("../etc", filename)).toBeNull();
    expect(parseMediaPickupPhotoParams(dispatchId, "bad.exe")).toBeNull();
  });

  it("generates valid 4-digit pickup handoff OTPs and checks equality safely", () => {
    for (let i = 0; i < 20; i++) {
      const otp = generateHandoffOtp();
      expect(isValidHandoffOtp(otp)).toBe(true);
      expect(Number(otp)).toBeGreaterThanOrEqual(1000);
      expect(Number(otp)).toBeLessThanOrEqual(9999);
    }
    expect(isValidHandoffOtp("123")).toBe(false);
    expect(isValidHandoffOtp("12345")).toBe(false);
    expect(isValidHandoffOtp("abcd")).toBe(false);
    expect(constantTimeEqual("4829", "4829")).toBe(true);
    expect(constantTimeEqual("4829", "4828")).toBe(false);
  });
});
