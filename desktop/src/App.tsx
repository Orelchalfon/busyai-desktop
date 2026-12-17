import { useMemo } from "react";
import { ActivityFeed } from "./components/ActivityFeed";
import { ConfirmDialog, ConsentDialog } from "./components/Dialogs";
import { Header } from "./components/Header";
import { TaskForm } from "./components/TaskForm";
import { useI18n } from "./lib/i18n";
import { createBackend, type Backend } from "./lib/ipc";
import { useSession } from "./state/useSession";

export function App({ backend }: { backend?: Backend }) {
  const { t, dir } = useI18n();
  const api = useMemo(() => backend ?? createBackend(), [backend]);
  const { state, info, busy, start, stop, answer } = useSession(api);

  return (
    <div dir={dir} className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <Header status={state.status} label={state.label} />

      {info?.fake && (
        <p className="rounded-md bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:bg-sky-500/15 dark:text-sky-100">
          {t("demoBanner")}
        </p>
      )}

      <TaskForm busy={busy} error={state.error} onStart={start} onStop={stop} />
      <ActivityFeed feed={state.feed} log={state.log} />

      {info && (
        <p className="text-center text-xs text-slate-400 dark:text-slate-500">
          {t("shortcutHint", { shortcut: info.shortcut })} · v{info.version}
        </p>
      )}

      {state.consent && (
        <ConsentDialog question={state.consent.question} onAnswer={(yes) => answer(state.consent!.id, yes)} />
      )}
      {!state.consent && state.confirm && (
        <ConfirmDialog confirm={state.confirm} onAnswer={(yes) => answer(state.confirm!.id, yes)} />
      )}
    </div>
  );
}
