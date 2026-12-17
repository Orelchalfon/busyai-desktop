import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "he" | "en";

const he = {
  appName: "BusyAI",
  tagline: "תגיד מה לעשות, והוא עושה את זה בשבילך",
  demoBanner: "מצב הדגמה: שום דבר במחשב הזה לא מצולם ולא נלחץ",
  shortcutHint: "{shortcut} פותח וסוגר את החלון",
  switchLang: "English",
  switchLangLabel: "Switch to English",

  requestLabel: "מה לעשות?",
  requestPlaceholder: "למשל: תענה לדנה במייל שיום שלישי ב-10 מתאים לי",
  modeLabel: "איך לעבוד",
  "mode.dry-run": "הדגמה",
  "mode.dry-run.hint": "מראה מה היה עושה, בלי ללחוץ על כלום",
  "mode.guide": "הדרכה",
  "mode.guide.hint": "מצביע ומסביר איפה ללחוץ. לא נוגע בכלום",
  "mode.background": "ביצוע",
  "mode.background.hint": "פועל בתוך אפליקציה אחת שבחרת. העכבר שלך נשאר במקום",
  appLabel: "אפליקציה",
  appLabelOptional: "אפליקציה (לא חובה)",
  appHint: "שם קובץ ההפעלה, למשל notepad או outlook",
  appHintOptional: "אם תמלא, רק החלונות של האפליקציה הזאת ישותפו",
  start: "התחל",
  stop: "עצור",
  newTask: "משימה חדשה",

  "status.idle": "מוכן",
  "status.running": "עובד",
  "status.waiting": "מחכה לך",
  "status.done": "הסתיים",
  "status.stopped": "נעצר",
  "status.failed": "נכשל",

  activity: "מה קורה",
  activityEmpty: "עוד לא התחלת. כל מה שהסוכן עושה יופיע כאן.",
  youAsked: "ביקשת",
  agentSaid: "הסוכן",
  brainError: "שגיאה מהמודל",
  techLog: "יומן טכני",
  techLogEmpty: "אין עדיין שורות ביומן",

  confirmTitle: "לאשר את הפעולה?",
  confirmBody: "הסוכן רוצה לבצע פעולה שאי אפשר לבטל:",
  confirmApprove: "אשר",
  confirmDeny: "בטל",
  confirmCountdown: "בלי תשובה תוך {seconds} שניות, הפעולה מבוטלת",

  consentTitle: "לפני שמתחילים",
  consentBody:
    "כדי לעבוד, BusyAI שולח את המסך, את הבקשה שלך ואת הטקסט של האפליקציה לגורמים שמופיעים בנוסח המלא. שום דבר לא נשלח לפני שתאשר, והאישור נשמר עד שהרשימה משתנה.",
  consentFull: "הנוסח המלא",
  consentAccept: "מאשר",
  consentDecline: "לא עכשיו",
  questionClosed: "השאלה נסגרה בלי תשובה, ולכן לא אושרה",

  "error.empty_text": "כתוב מה לעשות",
  "error.text_too_long": "הבקשה ארוכה מדי (עד 2,000 תווים)",
  "error.background_needs_app": "במצב ביצוע צריך לבחור אפליקציה",
  "error.bad_app_name": "שם אפליקציה לא תקין. כתוב רק את שם הקובץ, בלי נתיב",
  "error.busy": "משימה אחרת כבר רצה",
  "error.generic": "משהו השתבש",

  "label.Working": "עובד",
  "label.Thinking": "חושב",
  "label.Waiting for you": "מחכה לך",
  "label.Listening": "מקשיב",
  "label.Paused": "בהשהיה",
  "label.Done": "הסתיים",
} as const;

export type MessageKey = keyof typeof he;

const en: Record<MessageKey, string> = {
  appName: "BusyAI",
  tagline: "Say what you need, and it gets done",
  demoBanner: "Demo mode: nothing on this computer is captured or clicked",
  shortcutHint: "{shortcut} shows and hides this window",
  switchLang: "עברית",
  switchLangLabel: "Switch to Hebrew",

  requestLabel: "What should it do?",
  requestPlaceholder: "For example: reply to Dana that Tuesday at 10 works",
  modeLabel: "How it works",
  "mode.dry-run": "Preview",
  "mode.dry-run.hint": "Shows what it would do, without clicking anything",
  "mode.guide": "Guide",
  "mode.guide.hint": "Points and explains where to click. Touches nothing",
  "mode.background": "Do it",
  "mode.background.hint": "Acts inside one app you pick. Your pointer stays put",
  appLabel: "App",
  appLabelOptional: "App (optional)",
  appHint: "The program's file name, e.g. notepad or outlook",
  appHintOptional: "If set, only this app's windows are shared",
  start: "Start",
  stop: "Stop",
  newTask: "New task",

  "status.idle": "Ready",
  "status.running": "Working",
  "status.waiting": "Waiting for you",
  "status.done": "Done",
  "status.stopped": "Stopped",
  "status.failed": "Failed",

  activity: "Activity",
  activityEmpty: "Nothing yet. Everything the agent does shows up here.",
  youAsked: "You asked",
  agentSaid: "Agent",
  brainError: "Model error",
  techLog: "Technical log",
  techLogEmpty: "No log lines yet",

  confirmTitle: "Approve this step?",
  confirmBody: "The agent wants to do something that can't be undone:",
  confirmApprove: "Approve",
  confirmDeny: "Cancel",
  confirmCountdown: "No answer in {seconds} s cancels it",

  consentTitle: "Before we start",
  consentBody:
    "To work, BusyAI sends your screen, your request and the app's text to the recipients named in the full text. Nothing is sent before you accept, and your answer is kept until that list changes.",
  consentFull: "Full text",
  consentAccept: "Accept",
  consentDecline: "Not now",
  questionClosed: "The question closed without an answer, so it was not approved",

  "error.empty_text": "Say what to do",
  "error.text_too_long": "The request is too long (2,000 characters at most)",
  "error.background_needs_app": "Do it mode needs an app",
  "error.bad_app_name": "Invalid app name. Use the file name only, without a path",
  "error.busy": "Another task is already running",
  "error.generic": "Something went wrong",

  "label.Working": "Working",
  "label.Thinking": "Thinking",
  "label.Waiting for you": "Waiting for you",
  "label.Listening": "Listening",
  "label.Paused": "Paused",
  "label.Done": "Done",
};

export const messages: Record<Lang, Record<MessageKey, string>> = { he, en };

const STORAGE_KEY = "busyai.lang";

export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

export function dirOf(lang: Lang): "rtl" | "ltr" {
  return lang === "he" ? "rtl" : "ltr";
}

function initialLang(): Lang {
  const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
  return saved === "en" || saved === "he" ? saved : "he";
}

interface I18n {
  lang: Lang;
  dir: "rtl" | "ltr";
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  /** A message for a key built at run time (a label, an error code), or null. */
  tMaybe: (key: string) => string | null;
  setLang: (lang: Lang) => void;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children, lang: forced }: { children: ReactNode; lang?: Lang }) {
  const [lang, setLangState] = useState<Lang>(() => forced ?? initialLang());

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    localStorage.setItem(STORAGE_KEY, next);
  }, []);

  const value = useMemo<I18n>(() => {
    const dict = messages[lang];
    return {
      lang,
      dir: dirOf(lang),
      t: (key, vars) => format(dict[key], vars),
      tMaybe: (key) => (key in dict ? dict[key as MessageKey] : null),
      setLang,
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
