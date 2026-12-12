import { describe, expect, it } from "vitest";
import { inferScalar } from "./collectionTypesInference";

describe("inferScalar", () => {
  it("infers an unquoted boolean", () => {
    expect(inferScalar("true", "plain")).toEqual({
      type: "boolean",
      value: true,
    });
    expect(inferScalar("FALSE", "plain")).toEqual({
      type: "boolean",
      value: false,
    });
  });

  it("infers an unquoted finite number", () => {
    expect(inferScalar("42", "plain")).toEqual({ type: "number", value: 42 });
    expect(inferScalar("-3.5", "plain")).toEqual({
      type: "number",
      value: -3.5,
    });
  });

  it("infers an unquoted ISO date", () => {
    expect(inferScalar("2026-09-02", "plain")).toEqual({
      type: "date",
      value: "2026-09-02",
    });
  });

  it("rejects a calendrically invalid date shape and falls through to string", () => {
    expect(inferScalar("2026-13-40", "plain")).toEqual({
      type: "string",
      value: "2026-13-40",
    });
  });

  it("infers an unquoted ISO date-time", () => {
    expect(inferScalar("2026-09-02T10:00:00Z", "plain")).toEqual({
      type: "datetime",
      value: "2026-09-02T10:00:00Z",
    });
  });

  it("falls back to string for anything else unquoted", () => {
    expect(inferScalar("just some text", "plain")).toEqual({
      type: "string",
      value: "just some text",
    });
  });

  it('keeps a quoted value a string even when it looks like a number, per spec section 7.2\'s "0012" example', () => {
    expect(inferScalar("0012", "double")).toEqual({
      type: "string",
      value: "0012",
    });
    expect(inferScalar("true", "single")).toEqual({
      type: "string",
      value: "true",
    });
    expect(inferScalar("2026-09-02", "double")).toEqual({
      type: "string",
      value: "2026-09-02",
    });
  });

  it("follows the documented inference order: boolean before number before date", () => {
    expect(inferScalar("1", "plain")).toEqual({ type: "number", value: 1 });
  });
});

describe("inferScalar: numbers and datetimes", () => {
  it("accepts signed integers, decimals and leading-dot decimals only", () => {
    for (const text of ["7", "-7", "+7", "1.5", ".5", "-.5"]) {
      expect(inferScalar(text, "plain").type).toBe("number");
    }
    for (const text of ["1.", ".", "-", "1.2.3", "1e3", "--1", "1 2"]) {
      expect(inferScalar(text, "plain").type).toBe("string");
    }
  });

  it("accepts a datetime with optional seconds, fraction and zone", () => {
    for (const text of [
      "2024-01-02T10:30",
      "2024-01-02T10:30:15",
      "2024-01-02T10:30:15.250",
      "2024-01-02T10:30:15Z",
      "2024-01-02T10:30:15+01:00",
      "2024-01-02T10:30:15-0500",
      "2024-01-02T10:30+01:00",
    ]) {
      expect(inferScalar(text, "plain").type).toBe("datetime");
    }
  });

  it("rejects a datetime with a fraction but no seconds, a bad zone or trailing text", () => {
    for (const text of [
      "2024-01-02T10:30.5",
      "2024-01-02T10:30:15.",
      "2024-01-02T10:30:15+1",
      "2024-01-02T10:30:15Zx",
      "2024-01-02T10:30:15 ",
      "2024-01-02T10",
    ]) {
      expect(inferScalar(text, "plain").type).toBe("string");
    }
  });

  it("answers quickly for very long digit and punctuation runs", () => {
    const started = performance.now();
    expect(inferScalar(`${"1".repeat(100000)}x`, "plain").type).toBe("string");
    expect(
      inferScalar(`2024-01-02T10:30:15.${"9".repeat(100000)}x`, "plain").type,
    ).toBe("string");
    expect(inferScalar(`${".".repeat(100000)}`, "plain").type).toBe("string");
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
