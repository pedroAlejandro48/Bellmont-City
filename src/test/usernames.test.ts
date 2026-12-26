import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { USERNAME_DAYS, USERNAME_RULE, usernameSchema, usernameWait } from "@/lib/usernames";

describe("unique username normalization", () => {
  it("uses the same canonical username for case variants", () => {
    expect(usernameSchema.parse(" Pedro_123 ")).toBe("pedro_123");
    expect(usernameSchema.parse("PEDRO_123")).toBe(usernameSchema.parse("pedro_123"));
  });
  it("rejects characters that cannot be stored as usernames", () => {
    expect(usernameSchema.safeParse("player@example.com").success).toBe(false);
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("a".repeat(25)).success).toBe(false);
  });
});

describe("changing a username once every 14 days", () => {
  const at = 1.8e12, day = 864e5;
  it("is free until the first change, then waits", () => {
    expect(usernameWait(null, at)).toBeNull();
    expect(usernameWait(undefined, at)).toBeNull();
    expect(usernameWait(at, at)).toBe("You can't change your username for the next 14 days.");
    expect(usernameWait(at + 5000, at)).toContain("14 days"); // (a clock a little off)
    expect(usernameWait(at, at + 1.5 * day)).toContain("13 days");
    expect(usernameWait(at, at + 13.2 * day)).toContain("24 hours");
    expect(usernameWait(at, at + 14 * day)).toBeNull();
  });
  it("is the same number in the rules and the text", () => {
    expect(readFileSync("firestore.rules", "utf8")).toContain(`duration.value(${USERNAME_DAYS}, 'd')`);
    expect(USERNAME_RULE).toContain(`${USERNAME_DAYS} days`);
  });
});
