import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  endSession,
  getExam,
  practiceGrade,
  putFocus,
  type ExamQuestionInfo,
  type Results,
  type SessionSnapshot,
} from "../api";
import { useAsync } from "../lib/useAsync";
import { useExamClock } from "../lib/useExamClock";
import { useHostedDeployment } from "../lib/deployment";
import { TimerBar } from "../components/TimerBar";
import { TimerReadout } from "../components/TimerReadout";
import { QuestionPanel } from "../components/QuestionPanel";
import { Dialog } from "../components/Dialog";
import { NavMenuItem } from "../components/NavMenu";
import { KeyboardSettings } from "../components/KeyboardSettings";
import { ShortcutHelp } from "../components/ShortcutHelp";
import { SubmitReview, type SubmitReviewGroup } from "../components/SubmitReview";
import { ClipboardPanel } from "../components/ClipboardPanel";
import { CheckList } from "../components/CheckList";
import { ErrorBoundary, PaneFallback } from "../components/ErrorBoundary";
import { Icon } from "../components/Icon";
import { ErrorDetails } from "../components/ErrorDetails";
import { clipboardSync } from "../lib/clipboardSync";
import { ExamIntro, introSeen, markIntroSeen } from "../components/ExamIntro";
import { PanelResizer } from "../components/PanelResizer";
import { TaskPanelToggle, useTaskPanelCollapsed } from "../components/TaskPanelToggle";
import { PendingBar } from "../components/Pending";
import { toastStore } from "../components/toastStore";
import { marksStore } from "../components/marksStore";
import { isTypingTarget } from "../lib/typing";
import { singleKeyShortcuts } from "../lib/singleKeyShortcuts";
import { NARROW_QUERY, useMediaQuery } from "../lib/useMediaQuery";
import { strings } from "../strings";

const loadDesktopViewport = () =>
  import("../components/DesktopViewport").then((m) => ({ default: m.DesktopViewport }));

let DesktopViewport = lazy(loadDesktopViewport);

const EXAM_TOAST_KEYS = ["desktop", "practice-grade", "clipboard-blocked", "copy-value", "copy-block"];

// QuestionPanel is memoized, and a session poll re-renders Exam every 10
// seconds with a fresh `fetchedAt`. One shared empty array keeps the
// questions prop referentially stable while the exam is still loading, so
// the poll cannot invalidate the memo through it.
const NO_QUESTIONS: ExamQuestionInfo[] = [];

interface ExamProps {
  session: SessionSnapshot;
  fetchedAt: number;
  onSessionChange: (session: SessionSnapshot) => void;
}

export function ExamGateControls({ session, fetchedAt, onSessionChange }: ExamProps) {
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const closeConfirm = useCallback(() => setConfirmOpen(false), []);

  const { remaining, elapsed, untimed } = useExamClock(session, fetchedAt);

  const end = async () => {
    setEnding(true);
    setEndError(null);
    try {
      const result = await endSession();
      if (result.ok) {
        setConfirmOpen(false);
        onSessionChange(result.session);
      } else {
        setEndError(strings.exam.endFailed(result.error));
      }
    } catch (err) {
      setEndError(strings.exam.endFailed(String(err)));
    } finally {
      setEnding(false);
    }
  };

  return (
    <div className="gate-session">
      <p className="gate-session-timer">
        <span className="timer" role="timer">
          <TimerReadout untimed={untimed} remaining={remaining} elapsed={elapsed} />
        </span>
      </p>
      <p>{untimed ? strings.mobile.sessionRunningUntimed : strings.mobile.sessionRunning}</p>
      {endError && !confirmOpen && (
        <p className="error-text" role="alert">
          {endError}
        </p>
      )}
      <button className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
        {strings.exam.endAttempt(session.mode)}
      </button>
      {confirmOpen && (
        <SubmitConfirm
          session={session}
          fetchedAt={fetchedAt}
          ending={ending}
          error={endError}
          onCancel={closeConfirm}
          onConfirm={() => void end()}
        />
      )}
    </div>
  );
}

interface SubmitConfirmProps {
  session: SessionSnapshot;
  fetchedAt: number;
  groups?: SubmitReviewGroup[];
  onJump?: (id: string) => void;
  ending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

function SubmitConfirm({
  session,
  fetchedAt,
  groups = [],
  onJump = () => {},
  ending,
  error,
  onCancel,
  onConfirm,
}: SubmitConfirmProps) {
  return (
    <Dialog title={strings.exam.confirmTitle(session.mode)} onClose={onCancel}>
      <p>{strings.exam.confirmBody(session.mode)}</p>

      <SubmitReview session={session} fetchedAt={fetchedAt} groups={groups} onJump={onJump} />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <button className="btn" onClick={onCancel} disabled={ending}>
          {strings.exam.cancel}
        </button>
        <button className="btn btn-danger" onClick={onConfirm} disabled={ending}>
          {ending ? strings.exam.ending : strings.exam.endAttempt(session.mode)}
        </button>
      </div>
    </Dialog>
  );
}

export function Exam({ session, fetchedAt, onSessionChange }: ExamProps) {
  const [pickedId, setPickedId] = useState(() => marksStore.placeIn(session.startedAt));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [clipboardOpen, setClipboardOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [practice, setPractice] = useState<Results | null>(null);

  const scoreNow = async () => {
    setScoring(true);
    try {
      const res = await practiceGrade();
      if (res.ok) {
        setPractice(res.results);
      } else {
        toastStore.push({
          kind: "warning",
          message: strings.practice.failed(res.error),
          dedupeKey: "practice-grade",
        });
      }
    } catch (err) {
      toastStore.push({
        kind: "warning",
        message: strings.practice.failed(String(err)),
        dedupeKey: "practice-grade",
      });
    } finally {
      setScoring(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?") return;
      if (!singleKeyShortcuts.enabled) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest(".desktop-pane")) return;
      if (isTypingTarget(target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      setHelpOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    clipboardSync.start();
    return () => clipboardSync.stop();
  }, []);

  useEffect(
    () => () => {
      for (const key of EXAM_TOAST_KEYS) toastStore.dismissKey(key);
    },
    [],
  );

  const [introOpen, setIntroOpen] = useState(() => !introSeen());
  const closeIntro = useCallback(() => {
    markIntroSeen();
    setIntroOpen(false);
  }, []);

  useEffect(() => {
    marksStore.setScope(session.startedAt);
  }, [session.startedAt]);

  const hosted = useHostedDeployment();
  const examState = useAsync((signal) => getExam(signal), []);
  const exam = examState.data;
  const questions = exam?.questions ?? NO_QUESTIONS;

  const selectedId = (questions.find((q) => q.id === pickedId) ?? questions[0])?.id ?? null;
  const selectedIndex = questions.findIndex((q) => q.id === selectedId);

  const narrow = useMediaQuery(NARROW_QUERY);
  const [tasksCollapsed, setTasksCollapsed] = useTaskPanelCollapsed();
  const collapsed = narrow && tasksCollapsed;

  useEffect(() => {
    if (!collapsed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "g" && event.key !== "G") return;
      if (!singleKeyShortcuts.enabled) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest(".desktop-pane")) return;
      if (isTypingTarget(target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      setTasksCollapsed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapsed, setTasksCollapsed]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    void putFocus(selectedId, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [selectedId]);

  const reviewItem = (q: ExamQuestionInfo, i: number) => ({
    id: q.id,
    label: String(i + 1),
    jumpLabel: strings.exam.reviewJumpTask(i + 1),
  });
  const reviewMarked = confirmOpen
    ? questions.flatMap((q, i) => (marksStore.isMarked(q.id) ? [reviewItem(q, i)] : []))
    : [];
  const reviewUnseen = confirmOpen
    ? questions.flatMap((q, i) => (marksStore.isViewed(q.id) ? [] : [reviewItem(q, i)]))
    : [];

  const closeConfirm = useCallback(() => setConfirmOpen(false), []);
  const focusTaskTitle = useRef(false);
  const jumpToTask = useCallback(
    (id: string) => {
      setConfirmOpen(false);
      setTasksCollapsed(false);
      focusTaskTitle.current = true;
      setPickedId(id);
    },
    [setTasksCollapsed],
  );

  useEffect(() => {
    if (!focusTaskTitle.current) return;
    focusTaskTitle.current = false;
    document.querySelector<HTMLElement>(".task-title")?.focus();
  }, [selectedId, confirmOpen]);

  const handleConfirmEnd = async () => {
    setEnding(true);
    setEndError(null);
    try {
      const result = await endSession();
      if (result.ok) {
        setConfirmOpen(false);
        onSessionChange(result.session);
      } else {
        setEndError(result.error);
      }
    } catch (err) {
      setEndError(String(err));
    } finally {
      setEnding(false);
    }
  };

  const hosts = useMemo(() => {
    const seen = new Set<string>();
    for (const q of exam?.questions ?? []) if (q.instance) seen.add(q.instance);
    return [...seen].sort().join(", ");
  }, [exam]);

  // An inline element would be a new object on every render, which would
  // defeat QuestionPanel's memo on every session poll. `reload` is stable.
  const examError = examState.error;
  const examStatus = examState.status;
  const reloadExam = examState.reload;
  const questionsEmptyState = useMemo(
    () =>
      examStatus === "error" ? (
        <div className="pane-error" role="alert">
          <p className="error-text">
            {strings.exam.questionsFailed(hosted)}
            {!hosted && <> <code>{strings.app.composeStatus}</code></>}
          </p>
          <ErrorDetails detail={examError} />
          <button className="btn" onClick={reloadExam}>
            {strings.questionPanel.retry}
          </button>
        </div>
      ) : (
        <p className="question-empty-note">{strings.exam.loadingQuestions}</p>
      ),
    [examStatus, examError, reloadExam, hosted],
  );

  const [desktopMounts, setDesktopMounts] = useState(0);
  const retryDesktop = useCallback(() => {
    DesktopViewport = lazy(loadDesktopViewport);
    setDesktopMounts((n) => n + 1);
  }, []);

  return (
    <div className="exam-layout">
      <h1 className="sr-only">{exam?.title ?? strings.exam.fallbackTitle}</h1>
      <TimerBar
        session={session}
        fetchedAt={fetchedAt}
        title={exam?.title ?? strings.exam.fallbackTitle}
        onEndClick={() => setConfirmOpen(true)}

        barExtras={
          <>
            {exam && (
              <span className="exam-env">
                {strings.exam.environment(exam.kubernetesVersion, hosts)}
              </span>
            )}
            {exam && exam.questions.length > 0 && <ExamProgress questions={exam.questions} />}
            <button
              className="info-button"
              onClick={() => setClipboardOpen((v) => !v)}
              aria-expanded={clipboardOpen}
              aria-label={strings.clipboard.open}
              title={strings.clipboard.open}
            >
              <Icon name="copy" />
            </button>

            <button
              className="info-button"
              onClick={() => setKeyboardOpen((v) => !v)}
              aria-expanded={keyboardOpen}
              aria-label={strings.keyboard.settingsLabel}
              title={strings.keyboard.settingsLabel}
            >
              <Icon name="keyboard" />
            </button>
          </>
        }
        extras={
          session.mode === "training" ? (
            <NavMenuItem
              icon="check"
              label={scoring ? strings.practice.scoring : strings.practice.scoreNow}
              onSelect={() => void scoreNow()}
            />
          ) : undefined
        }
      />
      {narrow && (
        <TaskPanelToggle
          panelId="question-panel"
          collapsed={collapsed}
          onToggle={() => setTasksCollapsed(!collapsed)}
          position={selectedIndex + 1}
          total={questions.length}
        />
      )}
      <div className="exam-body" data-tasks={collapsed ? "collapsed" : undefined}>
        <QuestionPanel
          questions={questions}
          mode={session.mode}
          selectedId={selectedId}
          onSelect={setPickedId}
          emptyState={questionsEmptyState}
        />
        <PanelResizer panelId="question-panel" />

        <section className="desktop-pane" aria-label={strings.exam.desktopTitle}>
          {session.state === "running" && (
            <ErrorBoundary
              key={desktopMounts}
              fallback={() => (
                <PaneFallback title={strings.paneError.desktopTitle} onRetry={retryDesktop} />
              )}
            >
              <Suspense
                fallback={
                  <div className="desktop-viewport">
                    <div className="desktop-status" role="status">
                      <p>{strings.desktop.connecting}</p>
                      <div className="desktop-status-bar">
                        <PendingBar />
                      </div>
                    </div>
                  </div>
                }
              >
                <DesktopViewport session={session} fetchedAt={fetchedAt} />
              </Suspense>
            </ErrorBoundary>
          )}
        </section>
      </div>

      {confirmOpen && (
        <SubmitConfirm
          session={session}
          fetchedAt={fetchedAt}
          groups={[
            {
              key: "marked",
              heading: strings.exam.reviewMarked(reviewMarked.length),
              items: reviewMarked,
            },
            {
              key: "unseen",
              heading: strings.exam.reviewUnseen(reviewUnseen.length),
              items: reviewUnseen,
            },
          ]}
          onJump={jumpToTask}
          ending={ending}
          error={endError}
          onCancel={closeConfirm}
          onConfirm={() => void handleConfirmEnd()}
        />
      )}

      {clipboardOpen && <ClipboardPanel onClose={() => setClipboardOpen(false)} />}
      {keyboardOpen && (
        <KeyboardSettings
          onClose={() => setKeyboardOpen(false)}
          onShowHelp={() => {
            setKeyboardOpen(false);
            setHelpOpen(true);
          }}
        />
      )}
      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
      {practice && (
        <Dialog title={strings.practice.title} onClose={() => setPractice(null)} wide>
          <p className="score-headline">
            {practice.earned} / {practice.total} ({practice.percent}%)
          </p>

          <p className="control-hint">{strings.practice.note}</p>
          {practice.questions.map((q) => (
            <details key={q.id} className="score-question">
              <summary>
                {strings.practice.questionScore(q.id, q.earned, q.total)}
              </summary>
              <CheckList checks={q.checks} />
            </details>
          ))}
          <div className="control-actions">
            <button className="btn" onClick={() => setPractice(null)}>
              {strings.practice.close}
            </button>
          </div>
        </Dialog>
      )}
      {introOpen && (
        <ExamIntro
          onClose={closeIntro}
          durationSeconds={exam?.durationSeconds}
        />
      )}
    </div>
  );
}

function ExamProgress({ questions }: { questions: ExamQuestionInfo[] }) {
  useSyncExternalStore(marksStore.subscribe, marksStore.getVersion);

  const total = questions.length;
  const opened = questions.filter((q) => marksStore.isViewed(q.id)).length;
  const flagged = questions.filter((q) => marksStore.isMarked(q.id)).length;

  const fraction = total > 0 ? opened / total : 0;

  return (
    <div className="exam-progress">
      <span className="exam-progress-text">{strings.exam.progress(opened, total, flagged)}</span>
      <div className="exam-progress-track" aria-hidden="true">

        <div className="exam-progress-bar" style={{ transform: `scaleX(${fraction})` }} />
      </div>
    </div>
  );
}
