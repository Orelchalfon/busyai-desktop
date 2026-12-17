import { MAX_APP, MAX_TEXT, type StartErrorCode, type TaskRequest } from "./types";

const APP_NAME = /^[A-Za-z0-9._ -]+$/;

/**
 * The same checks as `TaskRequest::to_args` in Rust, so the form can say
 * what is wrong before anything is sent. Rust checks again.
 */
export function validateRequest(req: TaskRequest): StartErrorCode | null {
  const text = req.text.trim();
  if (text.length === 0) return "empty_text";
  // Count characters (code points), not UTF-16 units, like Rust's chars().
  if ([...text].length > MAX_TEXT) return "text_too_long";
  const app = req.privateApp?.trim() ?? "";
  if (app && (app.length > MAX_APP || !APP_NAME.test(app))) return "bad_app_name";
  if (req.mode === "background" && !app) return "background_needs_app";
  return null;
}

/** The request as sent: trimmed, with an empty app name left out. */
export function normalizeRequest(req: TaskRequest): TaskRequest {
  const app = req.privateApp?.trim();
  return { text: req.text.trim(), mode: req.mode, ...(app ? { privateApp: app } : {}) };
}
