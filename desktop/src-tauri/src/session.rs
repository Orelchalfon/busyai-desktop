//! One task at a time, on its own thread, through the Freefall client core.
//!
//! Windows: the real backends (Windows.Graphics.Capture, UI Automation, the
//! input hooks) and the bundled brain, kept running between tasks.
//! Elsewhere, or with `BUSYAI_FAKE=1`: the core's fake backends, which
//! capture and touch nothing on this machine.

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use freefall_client_core::consent::{self, Gate};
use freefall_client_core::protocol::ConfirmRequest;
use freefall_client_core::runner::{self, Args, FAKE_TARGET, RunHooks, UiHooks};
use freefall_client_core::{fakes, owner};
use freefall_windows::brain::{self, Ensured};

use crate::bridge::{Answers, StopSignal, confirm_wait};
use crate::events::{UiEvent, from_brain};
use crate::task::{self, TaskRequest};

/// How the session reaches the UI.
pub type Emit = Arc<dyn Fn(UiEvent) + Send + Sync>;

/// How long the consent question stays open.
const CONSENT_WAIT: Duration = Duration::from_secs(120);

/// The brain the app started, kept for the next task while it runs.
#[derive(Default)]
struct BrainSlot(Option<Ensured>);

pub struct Worker {
    answers: Arc<Answers>,
    stop: StopSignal,
    running: Arc<AtomicBool>,
    brain: Arc<Mutex<BrainSlot>>,
    python: Option<PathBuf>,
    fake: bool,
}

impl Worker {
    /// `python`: the bundled brain's Python (None: use a brain that already
    /// runs). `fake`: the fake backends, never this computer's screen.
    pub fn new(python: Option<PathBuf>, fake: bool) -> Self {
        Worker {
            answers: Arc::default(),
            stop: StopSignal::default(),
            running: Arc::default(),
            brain: Arc::default(),
            python,
            fake,
        }
    }

    pub fn fake(&self) -> bool {
        self.fake
    }

    /// Start `req`. Err is a code the UI shows in its language: a
    /// [`task::TaskError`] code, or `busy` while a task runs.
    pub fn start(&self, req: TaskRequest, emit: Emit) -> Result<(), String> {
        let a = req
            .to_args(&task::brain_url(), self.fake)
            .map_err(|e| e.code().to_string())?;
        if self
            .running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("busy".into());
        }
        self.stop.reset();
        let ctx = RunCtx {
            answers: self.answers.clone(),
            stop: self.stop.clone(),
            brain: self.brain.clone(),
            python: self.python.clone(),
            emit,
        };
        let running = self.running.clone();
        let spawned = thread::Builder::new()
            .name("busyai-session".into())
            .spawn(move || {
                (ctx.emit)(UiEvent::Started {
                    text: a.text.clone().unwrap_or_default(),
                    mode: a.mode.as_str().to_string(),
                });
                let result =
                    catch_unwind(AssertUnwindSafe(|| run(&a, &ctx))).unwrap_or_else(|_| {
                        Err("internal error: the session stopped unexpectedly".into())
                    });
                ctx.answers.cancel_all();
                (ctx.emit)(UiEvent::Finished {
                    ok: result.is_ok(),
                    error: result.err(),
                });
                running.store(false, Ordering::SeqCst);
            });
        if let Err(e) = spawned {
            self.running.store(false, Ordering::SeqCst);
            return Err(format!("cannot start the session: {e}"));
        }
        Ok(())
    }

    /// The stop button: the task ends as for Esc twice, and every open
    /// question is answered no.
    pub fn stop(&self) {
        self.stop.press();
        self.answers.cancel_all();
    }

    pub fn answer(&self, id: u64, yes: bool) -> bool {
        self.answers.answer(id, yes)
    }

    /// App exit: stop the task and the brain the app started.
    pub fn shutdown(&self) {
        self.stop();
        let mut slot = self.brain.lock().unwrap_or_else(|e| e.into_inner());
        slot.0 = None;
    }
}

struct RunCtx {
    answers: Arc<Answers>,
    stop: StopSignal,
    brain: Arc<Mutex<BrainSlot>>,
    python: Option<PathBuf>,
    emit: Emit,
}

impl RunCtx {
    #[cfg_attr(not(windows), allow(dead_code))]
    /// The brain's URL and owner token: the brain started for an earlier
    /// task while it still runs, otherwise a fresh one (or one that already
    /// listens, unverified).
    fn brain_for(&self, url: &str) -> Result<(String, Option<String>), String> {
        let mut slot = self.brain.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(Ensured {
            started: Some(started),
            url,
            owner_token,
        }) = slot.0.as_mut()
        {
            match started.exited() {
                None => return Ok((url.clone(), owner_token.clone())),
                Some(why) => (self.emit)(UiEvent::Line { text: why }),
            }
        }
        let ensured = brain::ensure_python(
            url,
            self.python.as_deref(),
            brain::START_WAIT,
            owner::from_env(url),
        )?;
        if let Some(started) = &ensured.started {
            for note in started.notes() {
                (self.emit)(UiEvent::Line {
                    text: format!("brain: {note}"),
                });
            }
        }
        let found = (ensured.url.clone(), ensured.owner_token.clone());
        slot.0 = ensured.started.is_some().then_some(ensured);
        Ok(found)
    }

    /// Confirmations in the UI's dialog, and the brain's events as they come.
    fn ui_hooks(&self) -> UiHooks {
        let (answers, emit) = (self.answers.clone(), self.emit.clone());
        let confirm = Box::new(move |r: &ConfirmRequest| {
            let wait = confirm_wait(r.countdown_s);
            let mut shown = 0;
            let answer = answers.ask(
                |id| {
                    shown = id;
                    emit(UiEvent::Confirm {
                        id,
                        summary: r.summary.clone(),
                        countdown_s: wait.as_secs_f64(),
                    });
                },
                wait,
            );
            if answer.is_none() {
                emit(UiEvent::QuestionClosed { id: shown });
            }
            answer == Some(true)
        });
        let emit = self.emit.clone();
        let observer = Box::new(move |e: &_| {
            if let Some(ui) = from_brain(e) {
                emit(ui);
            }
        });
        UiHooks {
            confirm: Some(confirm),
            observer: Some(observer),
        }
    }

    /// The consent question in the UI, before the first frame. Accepted
    /// recipients are kept in `~/.freefall/client-consent.json`, as Freefall does.
    #[cfg_attr(not(windows), allow(dead_code))]
    fn consent(&self, sharing: String) -> Gate {
        let (answers, emit) = (self.answers.clone(), self.emit.clone());
        let ask = Box::new(move |question: &str| {
            let mut shown = 0;
            let answer = answers.ask(
                |id| {
                    shown = id;
                    emit(UiEvent::Consent {
                        id,
                        question: question.to_string(),
                    });
                },
                CONSENT_WAIT,
            );
            match answer {
                Some(true) => Some("y".to_string()),
                Some(false) => Some("n".to_string()),
                None => {
                    emit(UiEvent::QuestionClosed { id: shown });
                    None
                }
            }
        });
        Gate::new(consent::default_path(), false, ask).sharing(sharing)
    }

    fn output(&self) -> impl FnMut(String) + use<> {
        let emit = self.emit.clone();
        move |text| emit(UiEvent::Line { text })
    }
}

/// What is shared and how to stop, logged once the user said yes.
#[cfg_attr(not(windows), allow(dead_code))]
fn disclosure(a: &Args) -> String {
    let what = match &a.private {
        Some(name) => format!("only the windows of {name} (Private mode)"),
        None => "your full screen (display 1)".into(),
    };
    format!(
        "Sharing {what} with the brain at {} until this task ends. Windows draws a yellow border \
         around what is shared. Press Stop, or Esc twice, to end it.",
        a.brain
    )
}

fn run(a: &Args, ctx: &RunCtx) -> Result<(), String> {
    if a.fake {
        run_fake(a, ctx)
    } else {
        run_real(a, ctx)
    }
}

/// The fake backends: a fixture frame and a recorder, nothing on this
/// machine is captured or touched. Like `freefall-windows --fake`, no
/// consent step: no screen of this computer is sent.
fn run_fake(a: &Args, ctx: &RunCtx) -> Result<(), String> {
    let backends = fakes::backends(a.private.as_ref().map(|_| FAKE_TARGET)).0;
    let stop = ctx.stop.clone();
    let since = Instant::now();
    let hooks = RunHooks {
        user_events: Box::new(move || stop.take_events(since)),
        ..RunHooks::fake()
    };
    let output = ctx.output();
    runner::run_with_ui(
        freefall_windows::CLIENT_NAME,
        a,
        backends,
        hooks,
        ctx.ui_hooks(),
        output,
    )
    .map_err(freefall_windows::explain)
}

#[cfg(windows)]
fn run_real(a: &Args, ctx: &RunCtx) -> Result<(), String> {
    use freefall_client_core::protocol::Mode;
    use freefall_windows::win;

    let (url, owner_token) = ctx.brain_for(&a.brain)?;
    let a = &Args {
        brain: url,
        ..a.clone()
    };
    win::init()?;
    let target = a.private.as_deref().map(win::find_target).transpose()?;
    let backends = win::backends(target, a.mode == Mode::Background)?;
    let monitor = win::monitor::Monitor::start()?;
    let stop = ctx.stop.clone();
    let since = Instant::now();
    let hooks = RunHooks {
        // Unused without Private mode (full screen binds nothing).
        target: target.unwrap_or(FAKE_TARGET),
        // The user's own Esc twice and takeover, plus the Stop button.
        user_events: Box::new(move || {
            let mut events = monitor.drain();
            events.extend(stop.take_events(since));
            events
        }),
        consent: Some(ctx.consent(disclosure(a))),
        owner_token,
    };
    let output = ctx.output();
    runner::run_with_ui(
        freefall_windows::CLIENT_NAME,
        a,
        backends,
        hooks,
        ctx.ui_hooks(),
        output,
    )
}

#[cfg(not(windows))]
fn run_real(_: &Args, _: &RunCtx) -> Result<(), String> {
    Err("the real backends run on Windows only; this build uses the fake ones".into())
}

/// The bundled brain's Python: `BUSYAI_BRAIN_PYTHON`, else
/// `<resources>\brain\python\python.exe` when the installer put it there.
pub fn brain_python(resources: Option<PathBuf>) -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("BUSYAI_BRAIN_PYTHON").map(PathBuf::from) {
        return Some(p);
    }
    let p = resources?.join("brain").join("python").join("python.exe");
    p.is_file().then_some(p)
}

/// The fake backends: always off Windows, and on Windows with `BUSYAI_FAKE=1`.
pub fn use_fakes() -> bool {
    !cfg!(windows) || std::env::var("BUSYAI_FAKE").is_ok_and(|v| v == "1")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::task::UiMode;
    use std::sync::mpsc;

    fn recorder() -> (Emit, mpsc::Receiver<UiEvent>) {
        let (tx, rx) = mpsc::channel();
        let tx = Mutex::new(tx);
        (Arc::new(move |e| tx.lock().unwrap().send(e).unwrap()), rx)
    }

    fn until_finished(rx: &mpsc::Receiver<UiEvent>) -> Vec<UiEvent> {
        let mut seen = Vec::new();
        loop {
            let e = rx
                .recv_timeout(Duration::from_secs(20))
                .expect("the task never finished");
            let done = matches!(e, UiEvent::Finished { .. });
            seen.push(e);
            if done {
                return seen;
            }
        }
    }

    #[test]
    fn a_refused_request_never_starts_a_task() {
        let w = Worker::new(None, true);
        let (emit, rx) = recorder();
        let r = w.start(
            TaskRequest {
                text: " ".into(),
                mode: UiMode::DryRun,
                private_app: None,
            },
            emit,
        );
        assert_eq!(r, Err("empty_text".into()));
        assert!(rx.try_recv().is_err());
    }

    #[test]
    fn a_task_reports_start_and_end_even_without_a_brain() {
        // SAFETY: no other test in this binary reads BUSYAI_BRAIN_URL concurrently.
        unsafe { std::env::set_var("BUSYAI_BRAIN_URL", "ws://127.0.0.1:9/v1/session") };
        let w = Worker::new(None, true);
        let (emit, rx) = recorder();
        let req = TaskRequest {
            text: "show me a dry run".into(),
            mode: UiMode::DryRun,
            private_app: None,
        };
        w.start(req.clone(), emit.clone()).unwrap();
        let events = until_finished(&rx);
        assert!(matches!(events.first(), Some(UiEvent::Started { .. })));
        match events.last() {
            Some(UiEvent::Finished {
                ok: false,
                error: Some(e),
            }) => {
                assert!(e.contains("cannot reach the brain"), "{e}")
            }
            other => panic!("{other:?}"),
        }
        // The worker is free again.
        w.start(req, emit).unwrap();
        until_finished(&rx);
    }

    /// A whole task against the real brain with Freefall's scripted fake
    /// model: `python clients/scripts/fake_brain.py --data-dir DIR` prints
    /// `PORT n`; run with BUSYAI_TEST_BRAIN=ws://127.0.0.1:n/v1/session.
    #[test]
    #[ignore = "needs a running fake brain (BUSYAI_TEST_BRAIN)"]
    fn a_dry_run_completes_against_the_fake_brain() {
        let url = std::env::var("BUSYAI_TEST_BRAIN").expect("BUSYAI_TEST_BRAIN");
        // SAFETY: run alone (--ignored --exact); nothing else reads it meanwhile.
        unsafe { std::env::set_var("BUSYAI_BRAIN_URL", url) };
        let w = Worker::new(None, true);
        let (emit, rx) = recorder();
        let req = TaskRequest {
            text: "scroll down".into(),
            mode: UiMode::DryRun,
            private_app: None,
        };
        w.start(req, emit).unwrap();
        let events = until_finished(&rx);
        for e in &events {
            eprintln!("{e:?}");
        }
        assert!(matches!(
            events.last(),
            Some(UiEvent::Finished {
                ok: true,
                error: None
            })
        ));
        assert!(
            events.iter().any(|e| matches!(e, UiEvent::Label { .. })),
            "labels arrive live"
        );
    }

    #[test]
    fn the_disclosure_names_what_is_shared_and_how_to_stop() {
        let mut a = runner::parse_args(&[]).unwrap();
        assert!(disclosure(&a).contains("full screen"));
        a.private = Some("notepad".into());
        let d = disclosure(&a);
        assert!(d.contains("only the windows of notepad"));
        assert!(d.contains("Stop"));
    }

    #[test]
    fn the_bundled_python_is_found_only_when_installed() {
        let dir = std::env::temp_dir().join(format!("busyai-test-{}", std::process::id()));
        assert_eq!(brain_python(Some(dir.clone())), None);
        let py = dir.join("brain").join("python");
        std::fs::create_dir_all(&py).unwrap();
        std::fs::write(py.join("python.exe"), b"").unwrap();
        assert_eq!(brain_python(Some(dir.clone())), Some(py.join("python.exe")));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
