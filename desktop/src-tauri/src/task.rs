//! What the UI may ask for, checked before anything is captured.

use freefall_client_core::protocol::{DEFAULT_BRAIN_URL, Mode};
use freefall_client_core::runner::Args;
use serde::Deserialize;

/// The longest request the app sends, in characters.
pub const MAX_TEXT: usize = 2000;
/// The longest Private-mode app name, in characters.
pub const MAX_APP: usize = 64;
/// How long one task may run before the app gives up on it.
pub const TASK_SECONDS: u64 = 180;

/// The modes the app offers. Drive (the agent moves your own pointer and
/// keyboard) is left out on purpose: its input path has not run on a real
/// Windows desktop yet (clients/core/src/runner.rs, TODO(drive)).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiMode {
    DryRun,
    Background,
    Guide,
}

impl From<UiMode> for Mode {
    fn from(m: UiMode) -> Mode {
        match m {
            UiMode::DryRun => Mode::DryRun,
            UiMode::Background => Mode::Background,
            UiMode::Guide => Mode::Guide,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskRequest {
    pub text: String,
    pub mode: UiMode,
    /// The executable name to bind to (Private mode), e.g. `notepad`.
    #[serde(default)]
    pub private_app: Option<String>,
}

/// Why a request was refused. The UI shows each code in its own language.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TaskError {
    EmptyText,
    TextTooLong,
    BackgroundNeedsApp,
    BadAppName,
}

impl TaskError {
    pub fn code(self) -> &'static str {
        match self {
            TaskError::EmptyText => "empty_text",
            TaskError::TextTooLong => "text_too_long",
            TaskError::BackgroundNeedsApp => "background_needs_app",
            TaskError::BadAppName => "bad_app_name",
        }
    }
}

/// An executable name as Windows shows it: letters, digits, `.`, `_`, `-`
/// and spaces, without a path.
fn valid_app(name: &str) -> bool {
    name.chars().count() <= MAX_APP
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' '))
}

impl TaskRequest {
    /// The runner's arguments for this request, talking to `brain`.
    pub fn to_args(&self, brain: &str, fake: bool) -> Result<Args, TaskError> {
        let text = self.text.trim();
        if text.is_empty() {
            return Err(TaskError::EmptyText);
        }
        if text.chars().count() > MAX_TEXT {
            return Err(TaskError::TextTooLong);
        }
        let private = match self.private_app.as_deref().map(str::trim) {
            None | Some("") => None,
            Some(name) if valid_app(name) => Some(name.to_string()),
            Some(_) => return Err(TaskError::BadAppName),
        };
        if self.mode == UiMode::Background && private.is_none() {
            return Err(TaskError::BackgroundNeedsApp);
        }
        Ok(Args {
            brain: brain.to_string(),
            text: Some(text.to_string()),
            mode: self.mode.into(),
            private,
            fake,
            seconds: TASK_SECONDS,
            // The app asks in its own consent dialog; never accept for the user.
            yes: false,
        })
    }
}

/// The brain the app talks to: `BUSYAI_BRAIN_URL`, else Freefall's default.
pub fn brain_url() -> String {
    std::env::var("BUSYAI_BRAIN_URL")
        .ok()
        .filter(|u| !u.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_BRAIN_URL.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(text: &str, mode: UiMode, app: Option<&str>) -> TaskRequest {
        TaskRequest {
            text: text.into(),
            mode,
            private_app: app.map(Into::into),
        }
    }

    #[test]
    fn a_plain_request_becomes_a_dry_run_that_never_accepts_for_the_user() {
        let a = req("  open the calendar ", UiMode::DryRun, None)
            .to_args("ws://127.0.0.1:8765/v1/session", false)
            .unwrap();
        assert_eq!(a.text.as_deref(), Some("open the calendar"));
        assert_eq!(a.mode, Mode::DryRun);
        assert_eq!(a.private, None);
        assert!(!a.yes);
        assert_eq!(a.seconds, TASK_SECONDS);
    }

    #[test]
    fn hebrew_text_is_counted_in_characters_not_bytes() {
        // 1,500 Hebrew letters are 3,000 bytes: still within the limit.
        let text = "ש".repeat(1500);
        assert!(
            req(&text, UiMode::DryRun, None)
                .to_args("ws://x", false)
                .is_ok()
        );
        let long = "ש".repeat(MAX_TEXT + 1);
        assert_eq!(
            req(&long, UiMode::DryRun, None).to_args("ws://x", false),
            Err(TaskError::TextTooLong)
        );
    }

    #[test]
    fn refusals_name_their_reason() {
        let to = |r: TaskRequest| r.to_args("ws://x", false).unwrap_err().code();
        assert_eq!(to(req("   ", UiMode::DryRun, None)), "empty_text");
        assert_eq!(
            to(req("type hi", UiMode::Background, None)),
            "background_needs_app"
        );
        assert_eq!(
            to(req("type hi", UiMode::Background, Some("  "))),
            "background_needs_app"
        );
        assert_eq!(
            to(req("type hi", UiMode::Guide, Some("C:\\x\\a.exe"))),
            "bad_app_name"
        );
        assert_eq!(
            to(req("type hi", UiMode::Guide, Some("a;b"))),
            "bad_app_name"
        );
    }

    #[test]
    fn background_binds_to_the_named_app() {
        let a = req("type hi", UiMode::Background, Some(" notepad "))
            .to_args("ws://x", false)
            .unwrap();
        assert_eq!(a.private.as_deref(), Some("notepad"));
        assert_eq!(a.mode, Mode::Background);
    }

    #[test]
    fn drive_is_not_a_mode_the_ui_can_ask_for() {
        let parsed: Result<TaskRequest, _> = serde_json::from_str(r#"{"text":"x","mode":"drive"}"#);
        assert!(parsed.is_err());
        let ok: TaskRequest =
            serde_json::from_str(r#"{"text":"x","mode":"background","privateApp":"notepad"}"#)
                .unwrap();
        assert_eq!(ok.private_app.as_deref(), Some("notepad"));
    }
}
