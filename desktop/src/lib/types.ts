// The TypeScript twin of src-tauri/src/events.rs and task.rs.

/** Drive (the agent moves your own pointer) is not offered yet. */
export type Mode = "dry-run" | "guide" | "background";

export const MODES: readonly Mode[] = ["dry-run", "guide", "background"];

export interface TaskRequest {
  text: string;
  mode: Mode;
  /** The executable to bind to (Private mode), e.g. `notepad`. */
  privateApp?: string;
}

export type UiEvent =
  | { type: "started"; text: string; mode: string }
  | { type: "line"; text: string }
  | { type: "label"; label: string }
  | { type: "say"; text: string }
  | { type: "task"; title: string; state: string }
  | { type: "brainError"; code: string; message: string }
  | { type: "consent"; id: number; question: string }
  | { type: "confirm"; id: number; summary: string; countdownS: number }
  | { type: "questionClosed"; id: number }
  | { type: "finished"; ok: boolean; error: string | null };

export interface AppInfo {
  version: string;
  platform: string;
  /** True when nothing on this computer is captured or touched. */
  fake: boolean;
  shortcut: string;
}

/** Error codes start_task returns; anything else is shown as it is. */
export type StartErrorCode =
  | "empty_text"
  | "text_too_long"
  | "background_needs_app"
  | "bad_app_name"
  | "busy";

export const MAX_TEXT = 2000;
export const MAX_APP = 64;
