import { useCallback, useEffect, useReducer, useState } from "react";
import { errorText, type Backend } from "../lib/ipc";
import type { AppInfo, TaskRequest } from "../lib/types";
import { normalizeRequest, validateRequest } from "../lib/validate";
import { initialSession, isBusy, sessionReducer } from "./session";

export function useSession(backend: Backend) {
  const [state, dispatch] = useReducer(sessionReducer, initialSession);
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    backend
      .onEvent((event) => dispatch({ kind: "event", event, now: Date.now() }))
      .then((unlisten) => {
        if (cancelled) unlisten();
        else stop = unlisten;
      });
    backend.appInfo().then(setInfo, () => setInfo(null));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [backend]);

  const start = useCallback(
    async (request: TaskRequest): Promise<boolean> => {
      const code = validateRequest(request);
      if (code) {
        dispatch({ kind: "startFailed", error: code });
        return false;
      }
      try {
        await backend.startTask(normalizeRequest(request));
        return true;
      } catch (e) {
        dispatch({ kind: "startFailed", error: errorText(e) });
        return false;
      }
    },
    [backend],
  );

  const stop = useCallback(async () => {
    dispatch({ kind: "stopRequested" });
    await backend.stopTask().catch(() => undefined);
  }, [backend]);

  const answer = useCallback(
    async (id: number, yes: boolean) => {
      dispatch({ kind: "answered", id });
      await backend.answer(id, yes).catch(() => false);
    },
    [backend],
  );

  const reset = useCallback(() => dispatch({ kind: "reset" }), []);

  return { state, info, busy: isBusy(state), start, stop, answer, reset };
}
