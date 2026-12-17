import { useEffect, useRef } from "react";
import { useI18n } from "../lib/i18n";
import type { FeedItem } from "../state/session";

export function ActivityFeed({ feed, log }: { feed: FeedItem[]; log: string[] }) {
  const { t } = useI18n();
  const end = useRef<HTMLLIElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [feed.length]);

  return (
    <section aria-labelledby="activity-title" className="flex min-h-56 flex-1 flex-col gap-2">
      <h2 id="activity-title" className="text-sm font-medium">
        {t("activity")}
      </h2>
      <ol className="min-h-24 flex-1 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-sm dark:border-slate-800 dark:bg-slate-900" aria-live="polite">
        {feed.length === 0 && <li className="text-slate-500 dark:text-slate-400">{t("activityEmpty")}</li>}
        {feed.map((item, i) => (
          <li key={i}>
            <FeedRow item={item} />
          </li>
        ))}
        <li ref={end} aria-hidden="true" />
      </ol>
      <details className="text-xs">
        <summary className="cursor-pointer text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
          {t("techLog")} ({log.length})
        </summary>
        <pre dir="ltr" className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-slate-900 p-2 text-start font-mono text-[11px] leading-relaxed text-slate-100">
          {log.length ? log.join("\n") : t("techLogEmpty")}
        </pre>
      </details>
    </section>
  );
}

function FeedRow({ item }: { item: FeedItem }) {
  const { t } = useI18n();
  switch (item.kind) {
    case "asked":
      return (
        <p>
          <span className="font-medium text-slate-500 dark:text-slate-400">{t("youAsked")}: </span>
          <bdi>{item.text}</bdi>
        </p>
      );
    case "say":
      return (
        <p className="rounded-md bg-brand-50 px-2 py-1.5 dark:bg-brand-700/20">
          <span className="font-medium text-brand-700 dark:text-brand-100">{t("agentSaid")}: </span>
          <bdi>{item.text}</bdi>
        </p>
      );
    case "task":
      return (
        <p className="text-slate-600 dark:text-slate-300">
          <bdi>{item.title}</bdi> · <bdi className="font-mono text-xs">{item.state}</bdi>
        </p>
      );
    case "brainError":
      return (
        <p className="text-rose-700 dark:text-rose-300">
          {t("brainError")}: <bdi>{item.message}</bdi>
        </p>
      );
    case "closed":
      return <p className="text-amber-700 dark:text-amber-300">{t("questionClosed")}</p>;
  }
}
