//! Questions the session thread asks the UI (consent, confirmations), and
//! the stop button.
//!
//! The session runs on its own thread and blocks while it waits for an
//! answer. Every wait has a deadline, and no answer counts as no: nothing is
//! approved because the user looked away.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{SyncSender, sync_channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use freefall_client_core::safety::{UserEvent, UserEventKind};

/// The open questions, each waiting for one yes or no.
#[derive(Default)]
pub struct Answers {
    next: AtomicU64,
    waiting: Mutex<HashMap<u64, SyncSender<bool>>>,
}

impl Answers {
    /// Ask: `show` puts the question with its id on screen, then this waits
    /// up to `timeout`. None: no answer in time.
    pub fn ask(&self, show: impl FnOnce(u64), timeout: Duration) -> Option<bool> {
        let id = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        let (tx, rx) = sync_channel(1);
        self.lock().insert(id, tx);
        show(id);
        let answer = rx.recv_timeout(timeout).ok();
        self.lock().remove(&id);
        answer
    }

    /// The user's answer to question `id`. False when it is no longer open
    /// (answered, timed out or cancelled).
    pub fn answer(&self, id: u64, yes: bool) -> bool {
        match self.lock().remove(&id) {
            Some(tx) => tx.try_send(yes).is_ok(),
            None => false,
        }
    }

    /// Answer no to every open question (the stop button, app exit).
    pub fn cancel_all(&self) {
        for (_, tx) in self.lock().drain() {
            let _ = tx.try_send(false);
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<u64, SyncSender<bool>>> {
        // A panic while holding the lock leaves a valid map: keep using it.
        self.waiting.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// How long to wait for a confirmation the brain gives `countdown_s` for:
/// a little less, so the "no" reaches the brain before it stops waiting.
pub fn confirm_wait(countdown_s: f64) -> Duration {
    let s = if countdown_s.is_finite() {
        countdown_s
    } else {
        0.0
    };
    Duration::from_secs_f64((s - 2.0).clamp(1.0, 120.0))
}

/// The stop button. The session stops the way it does for Esc pressed
/// twice: the core's kill switch releases held input and ends the task.
#[derive(Clone, Default)]
pub struct StopSignal(Arc<AtomicBool>);

impl StopSignal {
    pub fn press(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    pub fn reset(&self) {
        self.0.store(false, Ordering::SeqCst);
    }

    /// Two Esc presses (untagged, as if from the user) when stop was pressed
    /// since the last call; nothing otherwise. `since` is when the run began.
    pub fn take_events(&self, since: Instant) -> Vec<UserEvent> {
        if !self.0.swap(false, Ordering::SeqCst) {
            return Vec::new();
        }
        let t = since.elapsed().as_secs_f64();
        let esc = |t| UserEvent {
            kind: UserEventKind::KeyDown { escape: true },
            tag: 0,
            t,
        };
        vec![esc(t), esc(t + 0.05)]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use freefall_client_core::safety::{Decision, InputArbiter};
    use std::thread;

    #[test]
    fn the_users_answer_reaches_the_waiting_question() {
        let answers = Arc::new(Answers::default());
        let a = answers.clone();
        let got = answers.ask(
            move |id| {
                thread::spawn(move || {
                    thread::sleep(Duration::from_millis(20));
                    assert!(a.answer(id, true));
                });
            },
            Duration::from_secs(5),
        );
        assert_eq!(got, Some(true));
    }

    #[test]
    fn no_answer_in_time_is_none_and_a_late_answer_is_refused() {
        let answers = Answers::default();
        let mut asked = 0;
        let got = answers.ask(|id| asked = id, Duration::from_millis(30));
        assert_eq!(got, None);
        assert!(!answers.answer(asked, true), "the question has closed");
    }

    #[test]
    fn cancel_all_answers_no() {
        let answers = Arc::new(Answers::default());
        let a = answers.clone();
        let got = answers.ask(
            move |_| {
                thread::spawn(move || {
                    thread::sleep(Duration::from_millis(20));
                    a.cancel_all();
                });
            },
            Duration::from_secs(5),
        );
        assert_eq!(got, Some(false));
    }

    #[test]
    fn unknown_ids_are_refused() {
        assert!(!Answers::default().answer(99, true));
    }

    #[test]
    fn confirm_wait_ends_before_the_brain_stops_waiting() {
        assert_eq!(confirm_wait(60.0), Duration::from_secs(58));
        assert_eq!(confirm_wait(0.5), Duration::from_secs(1));
        assert_eq!(confirm_wait(f64::NAN), Duration::from_secs(1));
        assert_eq!(confirm_wait(1e9), Duration::from_secs(120));
    }

    #[test]
    fn the_stop_button_reads_as_esc_twice_to_the_core() {
        let stop = StopSignal::default();
        let since = Instant::now();
        assert!(stop.take_events(since).is_empty());
        stop.press();
        let events = stop.take_events(since);
        assert_eq!(events.len(), 2);
        let mut arbiter = InputArbiter::new();
        let decisions: Vec<Decision> = events
            .into_iter()
            .map(|e| arbiter.observe(e, true))
            .collect();
        assert_eq!(decisions.last(), Some(&Decision::KillAll));
        assert!(stop.take_events(since).is_empty(), "one press, one stop");
    }
}
