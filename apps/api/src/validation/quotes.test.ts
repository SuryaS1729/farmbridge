import { describe, expect, it } from "vitest";
import {
  kilogramPriceToQuintalPrice,
  normalizeKilogramPrice,
  publishDailyPriceSchema,
  quantityToKilograms,
  quintalPriceToKilogramPrice,
  submitOfferSchema,
} from "./quotes";

describe("quotes validation & conversions", () => {
  it("rejects zero prices in publishDailyPriceSchema", () => {
    expect(publishDailyPriceSchema.safeParse({ priceUnit: "kg", basePrice: "0" }).success).toBe(false);
    expect(publishDailyPriceSchema.safeParse({ priceUnit: "kg", basePrice: "0.0000" }).success).toBe(false);
    expect(publishDailyPriceSchema.safeParse({ priceUnit: "quintal", basePrice: "0.00" }).success).toBe(false);
    expect(publishDailyPriceSchema.safeParse({ priceUnit: "quintal", basePrice: "25000.50" }).success).toBe(true);
    expect(publishDailyPriceSchema.safeParse({ priceUnit: "kg", basePrice: "250.005" }).success).toBe(true);
  });

  it("rejects zero offeredPricePerKg in submitOfferSchema", () => {
    const result = submitOfferSchema.safeParse({
      quantityUnit: "quintal",
      quantity: "5",
      offeredPricePerKg: "0.00",
      moisturePercent: 7.2,
      beanCountPer100g: 110,
      readyOn: "2026-12-10",
    });
    expect(result.success).toBe(false);
  });

  it("converts kg and quintal prices without precision loss", () => {
    expect(quintalPriceToKilogramPrice("25000.50")).toBe("250.0050");
    expect(kilogramPriceToQuintalPrice("250.0050")).toBe("25000.50");
    expect(normalizeKilogramPrice("250.5")).toBe("250.5000");
  });

  it("converts quantities to exact 3-decimal kilograms", () => {
    expect(quantityToKilograms("12.5", "quintal")).toBe("1250.000");
    expect(quantityToKilograms("12.55", "quintal")).toBe("1255.000");
    expect(quantityToKilograms("12.5", "kg")).toBe("12.500");
    expect(quantityToKilograms("0.125", "kg")).toBe("0.125");
  });
});
