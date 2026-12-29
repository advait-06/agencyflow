import { describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, buildUrl, errorMessage, httpStatusOf, messageFromBody } from "./api";
import { jsonResponse } from "@/test/apiMock";

describe("messageFromBody", () => {
  it("uses the server's own detail text", () => {
    expect(messageFromBody(422, { detail: "These items are no longer available: Sunflower Oil (1 L pouch)" })).toBe(
      "These items are no longer available: Sunflower Oil (1 L pouch)",
    );
  });

  it("turns validation arrays into one sentence without Pydantic prefixes", () => {
    const body = { detail: [{ msg: "Value error, Enter a valid 10-digit mobile number", loc: ["body", "mobile"] }] };
    expect(messageFromBody(422, body)).toBe("Enter a valid 10-digit mobile number");
  });

  it("falls back to friendly text by status", () => {
    expect(messageFromBody(404, null)).toBe("We could not find that item.");
    expect(messageFromBody(429, null)).toMatch(/too many/i);
    expect(messageFromBody(503, null)).toMatch(/trouble right now/i);
    expect(messageFromBody(400, null)).toBe("Something went wrong. Please try again.");
  });
});

describe("requests", () => {
  it("builds query strings and skips empty values", () => {
    expect(buildUrl("/api/x", { a: "1", b: undefined, c: "", d: false, e: 0 })).toBe("/api/x?a=1&e=0");
  });

  it("reports a friendly error when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const error = await apiGet("/api/catalog/config").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(errorMessage(error)).toMatch(/cannot reach the store/i);
    expect(httpStatusOf(error)).toBe(0);
    vi.unstubAllGlobals();
  });

  it("exposes the HTTP status of an API failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ detail: "Agency not found" }, 404)));
    const error = await apiGet("/api/catalog/agencies/nope").catch((e: unknown) => e);
    expect(httpStatusOf(error)).toBe(404);
    expect(errorMessage(error)).toBe("Agency not found");
    vi.unstubAllGlobals();
  });
});
