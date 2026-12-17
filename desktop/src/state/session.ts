import type { UiEvent } from "../lib/types";

export type Status = "idle" | "running" | "waiting" | "done" | "stopped" | "failed";

export type FeedItem =
  | { kind: "asked"; text: string }
  | { kind: "say"; text: string }
  | { kind: "task"; title: string; state: string }
  | { kind: "brainError"; code: string; message: string }
  | { kind: "closed" };

export interface PendingConfirm {
  id: number;
  summary: string;
  /** When the dialog stops waiting (ms since epoch). */
  deadline: number;
}

export interface SessionState {
  status: Status;
  label: string | null;
  feed: FeedItem[];
  log: string[];
  confirm: PendingConfirm | null;
  consent: { id: number; question: string } | null;
  /** A start error code or the session's own error text. */
  error: string | null;
  stopRequested: boolean;
}

export type Action =
  | { kind: "event"; event: UiEvent; now: number }
  | { kind: "startFailed"; error: string }
  | { kind: "stopRequested" }
  | { kind: "answered"; id: number }
  | { kind: "reset" };

export const MAX_LOG = 500;
export const MAX_FEED = 200;

export const initialSession: SessionState = {
  status: "idle",
  label: null,
  feed: [],
  log: [],
  confirm: null,
  consent: null,
  error: null,
  stopRequested: false,
};

const keepLast = <T>(items: T[], max: number): T[] => (items.length > max ? items.slice(-max) : items);

function addFeed(state: SessionState, item: FeedItem): SessionState {
  return { ...state, feed: keepLast([...state.feed, item], MAX_FEED) };
}

export function isBusy(state: SessionState): boolean {
  return state.status === "running" || state.status === "waiting";
}

function onEvent(state: SessionState, event: UiEvent, now: number): SessionState {
  switch (event.type) {
    case "started":
      return {
        ...initialSession,
        status: "running",
        feed: [{ kind: "asked", text: event.text }],
      };
    case "line":
      return { ...state, log: keepLast([...state.log, event.text], MAX_LOG) };
    case "label":
      return { ...state, label: event.label };
    case "say":
      return addFeed(state, { kind: "say", text: event.text });
    case "task":
      return addFeed(state, { kind: "task", title: event.title, state: event.state });
    case "brainError":
      return addFeed(state, { kind: "brainError", code: event.code, message: event.message });
    case "consent":
      return { ...state, status: "waiting", consent: { id: event.id, question: event.question } };
    case "confirm":
      return {
        ...state,
        status: "waiting",
        confirm: { id: event.id, summary: event.summary, deadline: now + event.countdownS * 1000 },
      };
    case "questionClosed": {
      const confirm = state.confirm?.id === event.id ? null : state.confirm;
      const consent = state.consent?.id === event.id ? null : state.consent;
      if (confirm === state.confirm && consent === state.consent) return state;
      return addFeed({ ...state, confirm, consent, status: "running" }, { kind: "closed" });
    }
    case "finished": {
      const status: Status = event.ok ? (state.stopRequested ? "stopped" : "done") : "failed";
      return { ...state, status, confirm: null, consent: null, label: null, error: event.error };
    }
  }
}

export function sessionReducer(state: SessionState, action: Action): SessionState {
  switch (action.kind) {
    case "event":
      return onEvent(state, action.event, action.now);
    case "startFailed":
      return { ...state, error: action.error };
    case "stopRequested":
      return { ...state, stopRequested: true, confirm: null, consent: null };
    case "answered": {
      const confirm = state.confirm?.id === action.id ? null : state.confirm;
      const consent = state.consent?.id === action.id ? null : state.consent;
      const waiting = confirm !== null || consent !== null;
      return { ...state, confirm, consent, status: isBusy(state) && !waiting ? "running" : state.status };
    }
    case "reset":
      return initialSession;
  }
}
