import { describe, expect, it } from "vitest";
import { fromPaise, payablePaise, paymentSummary, toPaise } from "./deal-payments";

describe("deal-payments", () => {
  describe("toPaise & fromPaise", () => {
    it("converts positive decimal strings accurately", () => {
      expect(toPaise("0")).toBe(0n);
      expect(toPaise("0.00")).toBe(0n);
      expect(toPaise("123.45")).toBe(12345n);
      expect(toPaise("100.5")).toBe(10050n);
      expect(toPaise("999999999.99")).toBe(99999999999n);
      expect(toPaise(null)).toBe(0n);
      expect(toPaise(undefined)).toBe(0n);
    });

    it("handles negative strings without corrupting sign", () => {
      expect(toPaise("-0.50")).toBe(-50n);
      expect(toPaise("-12.34")).toBe(-1234n);
      expect(fromPaise(-50n)).toBe("-0.50");
      expect(fromPaise(-1234n)).toBe("-12.34");
    });

    it("formats paise back to two-decimal rupee strings", () => {
      expect(fromPaise(0n)).toBe("0.00");
      expect(fromPaise(5n)).toBe("0.05");
      expect(fromPaise(12345n)).toBe("123.45");
    });
  });

  describe("payablePaise", () => {
    it("multiplies exact weights and prices and rounds half-up to the paisa", () => {
      expect(payablePaise("100.000", "250.00")).toBe(2500000n); // ₹25,000.00
      // 1.005 kg * ₹100.01 = 100.51005 -> rounds half-up to 100.51 (10051 paise)
      expect(payablePaise("1.005", "100.01")).toBe(10051n);
      // 0.005 kg * ₹1.01 = 0.00505 -> 0.505 paise -> rounds half-up to 1 paisa
      expect(payablePaise("0.005", "1.01")).toBe(1n);
      // 0.005 kg * ₹1.00 = 0.00500 -> exactly 0.5 paise -> rounds half-up to 1 paisa
      expect(payablePaise("0.005", "1.00")).toBe(1n);
      // 0.004 kg * ₹1.00 = 0.00400 -> 0.4 paise -> rounds down to 0 paise
      expect(payablePaise("0.004", "1.00")).toBe(0n);
    });
  });

  describe("paymentSummary", () => {
    it("returns not_inspected when acceptedWeightKg is null", () => {
      expect(
        paymentSummary({ acceptedWeightKg: null, offeredPricePerKg: "300.00" }, null),
      ).toEqual({
        payableAmount: null,
        paidAmount: "0.00",
        outstandingAmount: null,
        paymentStatus: "not_inspected",
      });
    });

    it("computes unpaid, part_paid, and paid states accurately", () => {
      const deal = { acceptedWeightKg: "50.000", offeredPricePerKg: "200.00" }; // ₹10,000.00

      expect(paymentSummary(deal, "0.00")).toEqual({
        payableAmount: "10000.00",
        paidAmount: "0.00",
        outstandingAmount: "10000.00",
        paymentStatus: "unpaid",
      });

      expect(paymentSummary(deal, "3500.50")).toEqual({
        payableAmount: "10000.00",
        paidAmount: "3500.50",
        outstandingAmount: "6499.50",
        paymentStatus: "part_paid",
      });

      expect(paymentSummary(deal, "10000.00")).toEqual({
        payableAmount: "10000.00",
        paidAmount: "10000.00",
        outstandingAmount: "0.00",
        paymentStatus: "paid",
      });
    });
  });
});
