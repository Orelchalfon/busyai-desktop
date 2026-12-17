import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AppInfo, TaskRequest, UiEvent } from "./types";
import { mockBackend } from "./mock";

export const EVENT_CHANNEL = "busyai://event";

export interface Backend {
  appInfo(): Promise<AppInfo>;
  /** Rejects with an error code (see StartErrorCode) or a message. */
  startTask(request: TaskRequest): Promise<void>;
  stopTask(): Promise<void>;
  /** False when the question had already closed. */
  answer(id: number, yes: boolean): Promise<boolean>;
  /** Returns the function that stops listening. */
  onEvent(handler: (event: UiEvent) => void): Promise<() => void>;
}

const tauriBackend: Backend = {
  appInfo: () => invoke<AppInfo>("app_info"),
  startTask: (request) => invoke<void>("start_task", { request }),
  stopTask: () => invoke<void>("stop_task"),
  answer: (id, yes) => invoke<boolean>("answer", { id, yes }),
  onEvent: (handler) => listen<UiEvent>(EVENT_CHANNEL, (e) => handler(e.payload)),
};

export function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** The real app inside Tauri; a scripted demo in a plain browser. */
export function createBackend(): Backend {
  return inTauri() ? tauriBackend : mockBackend();
}

/** Tauri rejects with the Rust Err string; anything else becomes a message. */
export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
