//! What the UI is told, on the `busyai://event` channel.

use freefall_client_core::protocol::BrainEvent;
use serde::Serialize;

pub const CHANNEL: &str = "busyai://event";

/// One event for the UI. The TypeScript twin is `ui/src/lib/types.ts`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum UiEvent {
    /// A task started.
    #[serde(rename_all = "camelCase")]
    Started { text: String, mode: String },
    /// A line of the run's log (local only, never sent anywhere).
    Line { text: String },
    /// What the agent is doing now ("Working", "Waiting for you", ...).
    Label { label: String },
    /// The agent's short spoken reply.
    Say { text: String },
    /// The brain's view of the task.
    Task { title: String, state: String },
    /// An error the brain reported.
    BrainError { code: String, message: String },
    /// Who would receive the screen, before the first frame. Answer with
    /// `answer(id, yes)`.
    Consent { id: u64, question: String },
    /// A step that needs a yes (send, delete, pay, password). Answer with
    /// `answer(id, yes)` before `countdownS` runs out; no answer is no.
    #[serde(rename_all = "camelCase")]
    Confirm {
        id: u64,
        summary: String,
        countdown_s: f64,
    },
    /// A question that closed without the user's answer (time ran out, stop).
    QuestionClosed { id: u64 },
    /// The task ended. `error` is None for a task that finished or was stopped.
    Finished { ok: bool, error: Option<String> },
}

/// The brain events the UI shows as they arrive. Confirmations go through
/// the confirm handler instead, so they are never shown twice.
pub fn from_brain(event: &BrainEvent) -> Option<UiEvent> {
    match event {
        BrainEvent::Label(l) => Some(UiEvent::Label {
            label: l.label.clone(),
        }),
        BrainEvent::Say(s) => Some(UiEvent::Say {
            text: s.text.clone(),
        }),
        BrainEvent::TaskUpdated(t) => Some(UiEvent::Task {
            title: t.title.clone(),
            state: t.state.clone(),
        }),
        BrainEvent::Error(e) => Some(UiEvent::BrainError {
            code: e.code.clone(),
            message: e.message.clone(),
        }),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn brain(kind: &str, data: serde_json::Value) -> BrainEvent {
        let env = json!({"type": kind, "id": "e1", "session": "s1", "ts": 1.0, "data": data});
        BrainEvent::parse(&env.to_string()).unwrap()
    }

    #[test]
    fn the_ui_sees_labels_replies_tasks_and_errors() {
        assert_eq!(
            from_brain(&brain("say", json!({"text": "Done"}))),
            Some(UiEvent::Say {
                text: "Done".into()
            })
        );
        let e = from_brain(&brain(
            "error",
            json!({"code": "model", "message": "no key"}),
        ))
        .unwrap();
        assert_eq!(
            serde_json::to_value(e).unwrap(),
            json!({"type": "brainError", "code": "model", "message": "no key"})
        );
    }

    #[test]
    fn confirmations_are_left_to_the_confirm_handler() {
        let c = brain(
            "confirm.request",
            json!({"confirm_id": "k", "summary": "send", "countdown_s": 60}),
        );
        assert_eq!(from_brain(&c), None);
    }

    #[test]
    fn the_wire_shape_matches_the_typescript_types() {
        let c = UiEvent::Confirm {
            id: 3,
            summary: "press Send".into(),
            countdown_s: 58.0,
        };
        assert_eq!(
            serde_json::to_value(c).unwrap(),
            json!({"type": "confirm", "id": 3, "summary": "press Send", "countdownS": 58.0})
        );
        let f = UiEvent::Finished {
            ok: false,
            error: Some("x".into()),
        };
        assert_eq!(
            serde_json::to_value(f).unwrap(),
            json!({"type": "finished", "ok": false, "error": "x"})
        );
    }
}
