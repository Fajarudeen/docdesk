import { describe, expect, it } from "vitest";
import { passwordMatches, uploadAccess } from "../src/lib/demo.js";

describe("demo mode", () => {
  it("leaves uploads open when demo mode is off, whatever the password", () => {
    expect(uploadAccess(false, "")).toBe("open");
    expect(uploadAccess(false, "secret")).toBe("open");
  });

  it("turns uploads off in demo mode without a password", () => {
    expect(uploadAccess(true, "")).toBe("disabled");
  });

  it("asks for the password in demo mode when one is set", () => {
    expect(uploadAccess(true, "secret")).toBe("password");
  });

  it("accepts only the exact password", () => {
    expect(passwordMatches("secret", "secret")).toBe(true);
    expect(passwordMatches("secre", "secret")).toBe(false);
    expect(passwordMatches("secret!", "secret")).toBe(false);
    expect(passwordMatches("SECRET", "secret")).toBe(false);
  });

  it("never matches an empty password, supplied or configured", () => {
    expect(passwordMatches(undefined, "secret")).toBe(false);
    expect(passwordMatches("", "")).toBe(false);
    expect(passwordMatches("anything", "")).toBe(false);
  });
});
