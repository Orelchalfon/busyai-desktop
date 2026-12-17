import { useI18n } from "../lib/i18n";
import type { Status } from "../state/session";

const STATUS_STYLE: Record<Status, string> = {
  idle: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  running: "bg-brand-100 text-brand-700 dark:bg-brand-700/30 dark:text-brand-100",
  waiting: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  done: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
  stopped: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  failed: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200",
};

export function Header({ status, label }: { status: Status; label: string | null }) {
  const { t, tMaybe, lang, setLang } = useI18n();
  // While working, the agent's own label says more than "Working".
  const text = status === "running" && label ? (tMaybe(`label.${label}`) ?? label) : t(`status.${status}`);

  return (
    <header className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold tracking-tight">{t("appName")}</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t("tagline")}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          role="status"
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[status]}`}
        >
          {(status === "running" || status === "waiting") && (
            <span className="size-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" />
          )}
          {text}
        </span>
        <button
          type="button"
          onClick={() => setLang(lang === "he" ? "en" : "he")}
          aria-label={t("switchLangLabel")}
          className="rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {t("switchLang")}
        </button>
      </div>
    </header>
  );
}
