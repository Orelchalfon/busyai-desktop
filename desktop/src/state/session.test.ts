import { describe, expect, it } from "vitest";
import type { UiEvent } from "../lib/types";
import { MAX_LOG, initialSession, isBusy, sessionReducer, type SessionState } from "./session";

const ev = (state: SessionState, event: UiEvent, now = 1_000) => sessionReducer(state, { kind: "event", event, now });

const started = () => ev(initialSession, { type: "started", text: "reply to Dana", mode: "dry-run" });

describe("sessionReducer", () => {
  it("starts a fresh task with the request first in the feed", () => {
    const dirty = { ...initialSession, error: "busy", log: ["old"] };
    const s = ev(dirty, { type: "started", text: "reply to Dana", mode: "dry-run" });
    expect(s.status).toBe("running");
    expect(s.error).toBeNull();
    expect(s.log).toEqual([]);
    expect(s.feed).toEqual([{ kind: "asked", text: "reply to Dana" }]);
    expect(isBusy(s)).toBe(true);
  });

  it("waits for the user on a confirmation, with an absolute deadline", () => {
    const s = ev(started(), { type: "confirm", id: 7, summary: "press Send", countdownS: 58 }, 10_000);
    expect(s.status).toBe("waiting");
    expect(s.confirm).toEqual({ id: 7, summary: "press Send", deadline: 68_000 });
  });

  it("goes back to running once the user answers", () => {
    const waiting = ev(started(), { type: "confirm", id: 7, summary: "press Send", countdownS: 58 });
    const s = sessionReducer(waiting, { kind: "answered", id: 7 });
    expect(s.confirm).toBeNull();
    expect(s.status).toBe("running");
  });

  it("ignores an answer to another question", () => {
    const waiting = ev(started(), { type: "confirm", id: 7, summary: "x", countdownS: 5 });
    expect(sessionReducer(waiting, { kind: "answered", id: 8 })).toEqual(waiting);
  });

  it("closes a question that timed out and says so in the feed", () => {
    const waiting = ev(started(), { type: "consent", id: 2, question: "Freefall sends your screen..." });
    const s = ev(waiting, { type: "questionClosed", id: 2 });
    expect(s.consent).toBeNull();
    expect(s.feed.at(-1)).toEqual({ kind: "closed" });
    expect(ev(s, { type: "questionClosed", id: 2 })).toBe(s);
  });

  it("tells done, stopped and failed apart", () => {
    expect(ev(started(), { type: "finished", ok: true, error: null }).status).toBe("done");
    const stopping = sessionReducer(started(), { kind: "stopRequested" });
    expect(ev(stopping, { type: "finished", ok: true, error: null }).status).toBe("stopped");
    const failed = ev(started(), { type: "finished", ok: false, error: "cannot reach the brain" });
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("cannot reach the brain");
    expect(isBusy(failed)).toBe(false);
  });

  it("clears open dialogs when the task ends", () => {
    const waiting = ev(started(), { type: "confirm", id: 1, summary: "x", countdownS: 5 });
    const s = ev(waiting, { type: "finished", ok: true, error: null });
    expect(s.confirm).toBeNull();
  });

  it("keeps the log bounded", () => {
    let s = started();
    for (let i = 0; i < MAX_LOG + 25; i++) s = ev(s, { type: "line", text: `line ${i}` });
    expect(s.log).toHaveLength(MAX_LOG);
    expect(s.log.at(-1)).toBe(`line ${MAX_LOG + 24}`);
  });
});
