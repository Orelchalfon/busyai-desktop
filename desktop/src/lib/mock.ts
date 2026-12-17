import type { Backend } from "./ipc";
import type { UiEvent } from "./types";
import { normalizeRequest, validateRequest } from "./validate";

/**
 * A scripted session for the browser (`npm run dev`) and demos: it shows a
 * label, a reply and one confirmation, like a real task would. Nothing is
 * captured or touched.
 */
export function mockBackend(stepMs = 600): Backend {
  const handlers = new Set<(e: UiEvent) => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const waiting = new Map<number, (yes: boolean) => void>();
  let running = false;
  let nextId = 1;

  const emit = (e: UiEvent) => handlers.forEach((h) => h(e));
  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };
  const finish = (ok: boolean, error: string | null = null) => {
    running = false;
    emit({ type: "finished", ok, error });
  };

  return {
    appInfo: async () => ({ version: "0.1.0", platform: "browser", fake: true, shortcut: "Ctrl+Shift+Space" }),
    startTask: async (raw) => {
      const code = validateRequest(raw);
      if (code) throw code;
      if (running) throw "busy";
      running = true;
      const request = normalizeRequest(raw);
      emit({ type: "started", text: request.text, mode: request.mode });
      emit({ type: "line", text: "session s_demo with fake:fixture" });
      later(stepMs, () => emit({ type: "label", label: "Thinking" }));
      later(stepMs * 2, () => {
        emit({ type: "label", label: "Working" });
        emit({ type: "say", text: "I found the reply box and wrote the answer." });
      });
      later(stepMs * 3, () => {
        const id = nextId++;
        emit({ type: "label", label: "Waiting for you" });
        emit({ type: "confirm", id, summary: 'press Send (button "Send")', countdownS: 58 });
        waiting.set(id, (yes) => {
          emit({ type: "line", text: `confirm ${yes}: press Send` });
          emit({ type: "say", text: yes ? "Sent." : "OK, I did not send it." });
          later(stepMs, () => finish(true));
        });
      });
    },
    stopTask: async () => {
      timers.forEach(clearTimeout);
      timers.clear();
      // Open questions just close: the stop ends the task, not a "no".
      waiting.clear();
      if (running) {
        emit({ type: "line", text: "stopped: Esc pressed twice" });
        finish(true);
      }
    },
    answer: async (id, yes) => {
      const resolve = waiting.get(id);
      if (!resolve) return false;
      waiting.delete(id);
      resolve(yes);
      return true;
    },
    onEvent: async (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
}
