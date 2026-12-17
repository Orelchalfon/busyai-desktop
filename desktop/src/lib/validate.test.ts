import { describe, expect, it } from "vitest";
import { MAX_TEXT } from "./types";
import { normalizeRequest, validateRequest } from "./validate";

describe("validateRequest (mirrors task.rs)", () => {
  it("accepts a plain preview request", () => {
    expect(validateRequest({ text: "open the calendar", mode: "dry-run" })).toBeNull();
  });

  it("needs text", () => {
    expect(validateRequest({ text: "   ", mode: "dry-run" })).toBe("empty_text");
  });

  it("counts Hebrew and emoji as characters", () => {
    expect(validateRequest({ text: "ש".repeat(MAX_TEXT), mode: "dry-run" })).toBeNull();
    expect(validateRequest({ text: "😀".repeat(MAX_TEXT), mode: "dry-run" })).toBeNull();
    expect(validateRequest({ text: "ש".repeat(MAX_TEXT + 1), mode: "dry-run" })).toBe("text_too_long");
  });

  it("needs an app to act in", () => {
    expect(validateRequest({ text: "type hi", mode: "background" })).toBe("background_needs_app");
    expect(validateRequest({ text: "type hi", mode: "background", privateApp: " " })).toBe("background_needs_app");
    expect(validateRequest({ text: "type hi", mode: "background", privateApp: "notepad" })).toBeNull();
  });

  it("refuses paths and odd characters in the app name", () => {
    expect(validateRequest({ text: "x", mode: "guide", privateApp: "C:\\Windows\\notepad.exe" })).toBe("bad_app_name");
    expect(validateRequest({ text: "x", mode: "guide", privateApp: "a;b" })).toBe("bad_app_name");
  });

  it("trims and drops an empty app name", () => {
    expect(normalizeRequest({ text: " hi ", mode: "guide", privateApp: "  " })).toEqual({ text: "hi", mode: "guide" });
    expect(normalizeRequest({ text: "hi", mode: "background", privateApp: " outlook " })).toEqual({
      text: "hi",
      mode: "background",
      privateApp: "outlook",
    });
  });
});
