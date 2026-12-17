import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import type { PendingConfirm } from "../state/session";

/** Seconds left until `deadline`, updated a few times a second. */
export function useSecondsLeft(deadline: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function Modal({ titleId, children }: { titleId: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-3 sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-sm space-y-3 rounded-xl bg-white p-4 shadow-xl dark:bg-slate-900"
      >
        {children}
      </div>
    </div>
  );
}

const buttonBase =
  "flex-1 rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * A risky step (send, delete, pay, password). Cancel has the focus, and no
 * answer before the deadline is a no: nothing is approved by waiting.
 */
export function ConfirmDialog({ confirm, onAnswer }: { confirm: PendingConfirm; onAnswer: (yes: boolean) => void }) {
  const { t } = useI18n();
  const titleId = useId();
  const deny = useRef<HTMLButtonElement>(null);
  const seconds = useSecondsLeft(confirm.deadline);

  useEffect(() => deny.current?.focus(), [confirm.id]);

  return (
    <Modal titleId={titleId}>
      <h2 id={titleId} className="text-base font-semibold">
        {t("confirmTitle")}
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("confirmBody")}</p>
      <p dir="auto" className="rounded-md bg-amber-50 px-3 py-2 font-mono text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-100">
        {confirm.summary}
      </p>
      <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="off">
        {t("confirmCountdown", { seconds })}
      </p>
      <div className="flex gap-2" onKeyDown={(e) => e.key === "Escape" && onAnswer(false)}>
        <button
          ref={deny}
          type="button"
          onClick={() => onAnswer(false)}
          className={`${buttonBase} bg-slate-200 text-slate-900 hover:bg-slate-300 focus-visible:outline-slate-500 dark:bg-slate-800 dark:text-slate-100`}
        >
          {t("confirmDeny")}
        </button>
        <button
          type="button"
          onClick={() => onAnswer(true)}
          className={`${buttonBase} bg-brand-600 text-white hover:bg-brand-700 focus-visible:outline-brand-600`}
        >
          {t("confirmApprove")}
        </button>
      </div>
    </Modal>
  );
}

/** Who receives the screen, before the first frame. */
export function ConsentDialog({ question, onAnswer }: { question: string; onAnswer: (yes: boolean) => void }) {
  const { t } = useI18n();
  const titleId = useId();
  const decline = useRef<HTMLButtonElement>(null);

  useEffect(() => decline.current?.focus(), [question]);

  return (
    <Modal titleId={titleId}>
      <h2 id={titleId} className="text-base font-semibold">
        {t("consentTitle")}
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">{t("consentBody")}</p>
      <details open className="text-xs">
        <summary className="cursor-pointer text-slate-500 dark:text-slate-400">{t("consentFull")}</summary>
        <p dir="ltr" className="mt-1 max-h-40 overflow-auto rounded-md bg-slate-100 p-2 text-start text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {question}
        </p>
      </details>
      <div className="flex gap-2">
        <button
          ref={decline}
          type="button"
          onClick={() => onAnswer(false)}
          className={`${buttonBase} bg-slate-200 text-slate-900 hover:bg-slate-300 focus-visible:outline-slate-500 dark:bg-slate-800 dark:text-slate-100`}
        >
          {t("consentDecline")}
        </button>
        <button
          type="button"
          onClick={() => onAnswer(true)}
          className={`${buttonBase} bg-brand-600 text-white hover:bg-brand-700 focus-visible:outline-brand-600`}
        >
          {t("consentAccept")}
        </button>
      </div>
    </Modal>
  );
}
