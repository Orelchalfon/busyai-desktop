import { useId, useState, type FormEvent } from "react";
import { useI18n, type MessageKey } from "../lib/i18n";
import { MAX_TEXT, MODES, type Mode, type TaskRequest } from "../lib/types";

interface Props {
  busy: boolean;
  error: string | null;
  onStart: (request: TaskRequest) => Promise<boolean>;
  onStop: () => void;
}

export function TaskForm({ busy, error, onStart, onStop }: Props) {
  const { t, tMaybe } = useI18n();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("dry-run");
  const [app, setApp] = useState("");
  const ids = { text: useId(), app: useId(), appHint: useId(), error: useId() };
  const needsApp = mode === "background";
  const errorMessage = error ? (tMaybe(`error.${error}`) ?? error) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    await onStart({ text, mode, privateApp: app });
  }

  return (
    <form onSubmit={submit} className="space-y-3" aria-describedby={errorMessage ? ids.error : undefined}>
      <div className="space-y-1">
        <label htmlFor={ids.text} className="text-sm font-medium">
          {t("requestLabel")}
        </label>
        <textarea
          id={ids.text}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl+Enter starts, as in a chat box.
            if (e.key === "Enter" && e.ctrlKey) e.currentTarget.form?.requestSubmit();
          }}
          dir="auto"
          rows={3}
          maxLength={MAX_TEXT}
          disabled={busy}
          placeholder={t("requestPlaceholder")}
          className="w-full resize-none rounded-lg border border-slate-300 bg-white p-2.5 text-sm shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-2 focus:outline-brand-500/30 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
        />
      </div>

      <fieldset className="space-y-1.5" disabled={busy}>
        <legend className="mb-1 text-sm font-medium">{t("modeLabel")}</legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
          {MODES.map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded-md px-2 py-1.5 text-center text-sm transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500 ${
                mode === m
                  ? "bg-white font-medium shadow-sm dark:bg-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              <input
                type="radio"
                name="mode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="sr-only"
              />
              {t(`mode.${m}` as MessageKey)}
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t(`mode.${mode}.hint` as MessageKey)}</p>
      </fieldset>

      <div className="space-y-1">
        <label htmlFor={ids.app} className="text-sm font-medium">
          {needsApp ? t("appLabel") : t("appLabelOptional")}
        </label>
        <input
          id={ids.app}
          value={app}
          onChange={(e) => setApp(e.target.value)}
          dir="ltr"
          disabled={busy}
          aria-required={needsApp}
          aria-describedby={ids.appHint}
          placeholder="notepad"
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-sm focus:border-brand-500 focus:outline-2 focus:outline-brand-500/30 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
        />
        <p id={ids.appHint} className="text-xs text-slate-500 dark:text-slate-400">
          {needsApp ? t("appHint") : t("appHintOptional")}
        </p>
      </div>

      {errorMessage && (
        <p id={ids.error} role="alert" dir="auto" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
          {errorMessage}
        </p>
      )}

      {busy ? (
        <button
          type="button"
          onClick={onStop}
          className="w-full rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
        >
          {t("stop")}
        </button>
      ) : (
        <button
          type="submit"
          className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {t("start")}
        </button>
      )}
    </form>
  );
}
