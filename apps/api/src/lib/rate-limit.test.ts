import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, resetRateLimits } from "./rate-limit";

describe("rate-limit", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("allows requests within window and blocks once exceeded", () => {
    const t0 = 1_000_000;
    expect(checkRateLimit("reveal:1.2.3.4", 2, 60_000, t0)).toEqual({ allowed: true, remaining: 1 });
    expect(checkRateLimit("reveal:1.2.3.4", 2, 60_000, t0 + 1_000)).toEqual({ allowed: true, remaining: 0 });

    const blocked = checkRateLimit("reveal:1.2.3.4", 2, 60_000, t0 + 2_000);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.retryAfterSeconds).toBe(58);
    }

    // After the window slides past t0, another request is allowed
    expect(checkRateLimit("reveal:1.2.3.4", 2, 60_000, t0 + 60_001)).toEqual({
      allowed: true,
      remaining: 0,
    });
  });
});
