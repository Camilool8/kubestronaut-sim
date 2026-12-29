import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  getBoot,
  getControlStatus,
  getExam,
  getSession,
  isEnvironmentStarting,
  startControlReset,
  startControlSwitch,
  type BanksResponse,
  type BootStatus,
  type ControlActionResponse,
  type ControlStatus,
  type ExamInfo,
  type SessionSnapshot,
} from "./api";
import { BootProgress } from "./screens/BootProgress";
import { Exams } from "./screens/Exams";
import { Mode } from "./screens/Mode";
import { Preparing } from "./screens/Preparing";
import { Ready } from "./screens/Ready";
import { Exam, ExamGateControls } from "./screens/Exam";
import { McqExam } from "./screens/McqExam";
import { Progress } from "./screens/Progress";
import { Score } from "./screens/Score";
import { DesktopRequired, useDesktopGate, useGateOverridden } from "./components/DesktopRequired";
import { NavBar, type Crumb, type NavItem } from "./components/NavBar";
import { NavMenuItem, NavMenuSection } from "./components/NavMenu";
import { BackgroundJobChip } from "./components/BackgroundJobChip";
import { NewAttemptDialog, newAttemptLosesReview } from "./components/NewAttemptDialog";
import { ControlProgress } from "./components/ControlProgress";
import { LoadingScreen } from "./components/LoadingScreen";
import { ToastLayer } from "./components/Toast";
import { TopProgress } from "./components/TopProgress";
import { ScreenTransition } from "./components/ScreenTransition";
import { ExamTabTitle } from "./components/ExamTabTitle";
import { tabTitle, useDocumentTitle } from "./lib/useDocumentTitle";
import { toastStore } from "./components/toastStore";
import { HostedBooting } from "./screens/HostedBooting";
import { HostedSignIn } from "./screens/HostedSignIn";
import { HostedStart } from "./screens/HostedStart";
import { Review } from "./screens/Review";
import { useHosted } from "./lib/useHosted";
import { isHostedDeployment } from "./lib/deployment";
import type { Me } from "./api";
import { navigate, useRoute } from "./lib/useHashRoute";
import { usePoll } from "./lib/usePoll";
import { useSeatLanding } from "./lib/useSeatLanding";
import { setClockRunning } from "./lib/staleChunk";
import { Dialog } from "./components/Dialog";
import { strings } from "./strings";

const CONTROL_POLL_BUSY_MS = 2_000;
const CONTROL_POLL_IDLE_MS = 15_000;

const BOOT_POLL_MS = 2_000;

const PREPARE_POLL_MS = 1_000;

const PREPARE_POLL_HIDDEN_MS = 5_000;

const SESSION_POLL_MS = 10_000;

const EXAM_RETRY_MS = 3_000;

export interface Hosted {
  me: Me;
  refresh: () => void;
}

export default function App() {
  const { state, refresh } = useHosted();
  const route = useRoute();

  useSeatLanding(state);

  const ownsTitle =
    state.status === "unknown" || (state.status === "hosted" && !state.me.authenticated);
  useDocumentTitle(ownsTitle ? strings.titles.app : null);

  if (state.status === "unknown") {
    return (
      <>
        <TopProgress />
        <LoadingScreen error={state.error} />
      </>
    );
  }
  if (state.status === "local") {
    return <SimApp />;
  }

  const { me } = state;
  if (!me.authenticated) {
    return <HostedSignIn me={me} />;
  }

  if (me.session?.state === "ready") {
    return <SimApp hosted={{ me, refresh }} />;
  }

  return <HostedHome hosted={{ me, refresh }} route={route} />;
}

function HostedHome({ hosted, route }: { hosted: Hosted; route: ReturnType<typeof useRoute> }) {
  const { me, refresh } = hosted;
  const reviewId = route.segments[0] === "history" ? (route.segments[1] ?? null) : null;
  const questionId = reviewId ? (route.segments[2] ?? null) : null;
  const onProgress = route.segments[0] === "progress";

  let screen;
  if (reviewId) {
    screen = <Review attemptId={reviewId} questionId={questionId} />;
  } else if (onProgress) {
    screen = <Progress catalogVersion={0} hosted />;
  } else if (me.session) {
    screen = <HostedBooting session={me.session} onChanged={refresh} />;
  } else {
    screen = <HostedStart me={me} onChanged={refresh} />;
  }

  const nav: NavItem[] = [
    { label: strings.hosted.chipLabel, to: "/", icon: "home", current: !onProgress && !reviewId },
    { label: strings.header.navProgress, to: "/progress", icon: "chart", current: onProgress },
  ];
  const trail: Crumb[] = reviewId
    ? [{ label: strings.header.navProgress, to: "/progress" }, { label: strings.review.crumb }]
    : [{ label: onProgress ? strings.header.crumbProgress : strings.hosted.chipLabel }];

  useDocumentTitle(
    reviewId
      ? tabTitle(strings.titles.review, strings.titles.app)
      : onProgress
        ? tabTitle(strings.titles.progress, strings.titles.app)
        : strings.titles.app,
  );

  return (
    <>
      <TopProgress />
      <NavBar
        trail={trail}
        nav={nav}
        session={{ login: me.user?.login ?? "", session: me.session, onChanged: refresh }}
      />
      <main>
        <ScreenTransition screenKey={reviewId ? `review:${reviewId}` : onProgress ? "progress" : "lobby"}>
          {screen}
        </ScreenTransition>
      </main>
      <ToastLayer />
    </>
  );
}

function SimApp({ hosted }: { hosted?: Hosted } = {}) {
  const [session, setSession] = useState<SessionSnapshot | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number>(() => Date.now());
  const [pollError, setPollError] = useState<string | null>(null);
  const [control, setControl] = useState<ControlStatus | null>(null);

  const [boot, setBoot] = useState<BootStatus | null>(null);
  const [dismissedJobId, setDismissedJobId] = useState<string | null>(null);
  const [backgroundedJobId, setBackgroundedJobId] = useState<string | null>(null);

  const [bankTitles, setBankTitles] = useState<Record<string, string>>({});

  const [catalogVersion, setCatalogVersion] = useState(0);

  const [jobNonce, setJobNonce] = useState(0);
  const wasBusy = useRef(false);

  const seenSession = useRef(false);
  const pollToastId = useRef<number | null>(null);

  const route = useRoute();

  const gateVerdict = useDesktopGate();

  const gateOverride = useGateOverridden();

  const gateBlocked =
    gateVerdict === "blocked" || (gateVerdict === "narrow" && !gateOverride);

  const [exam, setExam] = useState<ExamInfo | null>(null);

  // One fetch per catalog version. The cadence is a retry, not a poll: the
  // loop ends the moment the facilitator answers.
  const examVersion = useRef(-1);
  usePoll(
    async () => {
      setExam(await getExam());
      examVersion.current = catalogVersion;
    },
    () => (examVersion.current === catalogVersion ? null : EXAM_RETRY_MS),
    { restartKey: catalogVersion },
  );
  const isMcq = exam?.examType === "mcq";

  const applySession = useCallback((next: SessionSnapshot) => {
    seenSession.current = true;
    setSession(next);
    setFetchedAt(Date.now());
    setPollError(null);

    if (pollToastId.current !== null) {
      toastStore.dismiss(pollToastId.current);
      pollToastId.current = null;
    }
  }, []);

  const handlePollError = useCallback((err: unknown) => {
    setPollError(String(err));
    if (!seenSession.current) return;

    if (isEnvironmentStarting(err) || wasBusy.current) return;
    pollToastId.current = toastStore.push({
      kind: "warning",
      message: strings.app.cannotReach,
      dedupeKey: "session-poll",
    });
  }, []);

  usePoll(async () => {
    try {
      applySession(await getSession());
    } catch (err) {
      handlePollError(err);
    }
  }, SESSION_POLL_MS);

  const preparing = session?.preparing !== undefined && session.preparing.ready !== true;
  usePoll(
    async () => {
      applySession(await getSession());
    },
    () => (document.hidden ? PREPARE_POLL_HIDDEN_MS : PREPARE_POLL_MS),
    { enabled: preparing, background: true },
  );

  const prepareError = session?.prepareError;
  useEffect(() => {
    if (!prepareError) return;
    toastStore.push({
      kind: "warning",
      message: strings.control.prepareFailed(prepareError),
      dedupeKey: "prepare-error",
    });
  }, [prepareError]);

  usePoll(
    async () => {
      setBoot(await getBoot());
    },
    BOOT_POLL_MS,
    { enabled: boot?.state !== "ready" },
  );

  usePoll(
    async () => {
      const next = await getControlStatus().catch(() => null);
      if (!next) return;
      setControl(next);

      if (wasBusy.current && !next.busy) {
        getSession().then(applySession).catch(() => {});
        setCatalogVersion((v) => v + 1);
      }
      wasBusy.current = next.busy;
    },
    // A failed status read leaves wasBusy where it was, so a busy job keeps
    // its fast cadence across a blip instead of dropping to the idle one.
    () => (wasBusy.current ? CONTROL_POLL_BUSY_MS : CONTROL_POLL_IDLE_MS),
    { restartKey: jobNonce },
  );

  const applyControlResult = useCallback(async (result: ControlActionResponse) => {
    if (result.ok) {
      setDismissedJobId(null);
      setBackgroundedJobId(null);
      setControl({ busy: true, job: result.job });
      wasBusy.current = true;

      setJobNonce((n) => n + 1);
    } else {
      toastStore.push({
        kind: "warning",
        message: strings.control.actionFailed(result.error, isHostedDeployment()),
        dedupeKey: "control-action",
      });
      const current = await getControlStatus().catch(() => null);
      if (current) setControl(current);
    }
  }, []);

  // A prepare is a conductor job we did not start through runControlAction, so
  // nothing has told the control poll to wake up. Left alone it sits out the
  // 15s idle interval before it notices, which is most of the dead air between
  // pressing a mode and seeing what the cluster is doing.
  const handlePreparing = useCallback(() => {
    setDismissedJobId(null);
    setBackgroundedJobId(null);
    wasBusy.current = true;
    setJobNonce((n) => n + 1);
  }, []);

  const handleBanksLoaded = useCallback((banks: BanksResponse) => {
    setBankTitles(Object.fromEntries(banks.banks.map((b) => [b.id, b.title])));
  }, []);

  const runControlAction = useCallback(
    async (start: () => Promise<ControlActionResponse>) => {
      try {
        await applyControlResult(await start());
      } catch (err) {
        toastStore.push({
          kind: "warning",
          message: strings.control.actionFailed(String(err), isHostedDeployment()),
          dedupeKey: "control-action",
        });
      }
    },
    [applyControlResult],
  );

  const handleNewAttempt = useCallback(
    () => runControlAction(startControlReset),
    [runControlAction],
  );
  // The reset that follows a cancelled hands-on attempt. Refused, it is shown
  // here with a retry: the screen that asked for it is gone by then.
  const [rebuildRefused, setRebuildRefused] = useState<string | null>(null);
  const rebuild = useCallback(async () => {
    setRebuildRefused(null);
    try {
      const result = await startControlReset();
      if (result.ok) return await applyControlResult(result);
      // Refused because another tab's reset is already running: that is the
      // rebuild that was wanted.
      const running = await getControlStatus().catch(() => null);
      if (running?.busy && running.job?.op === "reset") {
        await applyControlResult({ ok: true, job: running.job });
      } else {
        setRebuildRefused(result.error);
      }
    } catch (err) {
      setRebuildRefused(err instanceof Error ? err.message : String(err));
    }
  }, [applyControlResult]);

  // Before the exam is painted: a pane of it that misses its chunk must find the
  // clock running, or the page reloads under the attempt.
  useLayoutEffect(() => {
    setClockRunning(session?.state === "running");
    return () => setClockRunning(false);
  }, [session?.state]);

  const [askNewAttempt, setAskNewAttempt] = useState(false);
  // From the menu: clears a stale #/results/<qid> so the reset lands on the
  // exam list rather than a solutions URL.
  const leaveResults = () => {
    setAskNewAttempt(false);
    navigate("/exams");
    handleNewAttempt();
  };

  const handleRetry = useCallback(
    (op: string, bank: string) =>
      runControlAction(() =>
        (op === "switch" || op === "provision") && bank
          ? startControlSwitch(bank)
          : startControlReset(),
      ),
    [runControlAction],
  );

  const candidateJob =
    control?.busy && control.job
      ? control.job
      : control?.lastJob?.error && control.lastJob.id !== dismissedJobId
        ? control.lastJob
        : null;

  // The preparing screen is the seed's own view, and a failed seed reaches the
  // candidate as `prepareError`. Overlaying a modal on top of either would be
  // a second telling of the same thing.
  const overlayJob = candidateJob?.op === "seed" ? null : candidateJob;

  const showOverlay = overlayJob !== null && overlayJob.id !== backgroundedJobId;

  const seedDetail =
    control?.busy && control.job?.op === "seed"
      ? control.job.phases.find((p) => p.state === "running")?.detail
      : undefined;

  const backgroundedJob =
    control?.busy && control.job && control.job.id === backgroundedJobId ? control.job : null;

  const booting =
    boot !== null &&
    boot.state !== "ready" &&
    boot.state !== "idle" &&
    !isMcq &&
    session?.state !== "running" &&
    !showOverlay &&
    !backgroundedJob;

  const modeBankId =
    route.segments[0] === "exams" && route.segments[2] === "mode" ? route.segments[1] : null;

  const onProgress = route.segments[0] === "progress";
  const idle = session?.state === "idle";

  const nav: NavItem[] | undefined = idle
    ? [
        { label: strings.header.navExams, to: "/exams", icon: "grid", current: !onProgress },
        { label: strings.header.navProgress, to: "/progress", icon: "chart", current: onProgress },
      ]
    : undefined;

  // The address names an exam that may not be the one loaded.
  const modeLabel = modeBankId
    ? exam?.name === modeBankId
      ? exam.certification || exam.title
      : bankTitles[modeBankId] || strings.titles.mode
    : "";

  const trail: Crumb[] =
    idle && modeBankId
      ? [
          { label: strings.header.navExams, to: "/exams" },
          { label: modeLabel },
        ]
      : [
          {
            label:
              session?.state === "ended"
                ? strings.header.crumbResults
                : idle && onProgress
                  ? strings.header.crumbProgress
                  : strings.header.crumbLobby,
          },
        ];

  const reviewId =
    hosted && route.segments[0] === "history" && session?.state !== "running"
      ? (route.segments[1] ?? null)
      : null;

  const examLabel =
    (exam?.certification && exam.certification !== "NONE" ? exam.certification : "") ||
    exam?.title ||
    "";

  const pageTitle = reviewId
    ? tabTitle(strings.titles.review, strings.titles.app)
    : booting
      ? tabTitle(strings.titles.booting, strings.titles.app)
      : !session
        ? strings.titles.app
        : session.state === "running"
          ? null
          : session.state === "ended"
            ? tabTitle(strings.titles.results, examLabel || strings.titles.app)
            : session.preparing?.ready
              ? tabTitle(strings.titles.ready, examLabel || strings.titles.app)
              : session.preparing
                ? tabTitle(strings.titles.preparing(examLabel), strings.titles.app)
                : onProgress
                  ? tabTitle(strings.titles.progress, strings.titles.app)
                  : modeBankId
                    ? tabTitle(strings.titles.mode, exam?.name === modeBankId && examLabel ? examLabel : strings.titles.app)
                    : tabTitle(strings.titles.exams, strings.titles.app);
  useDocumentTitle(pageTitle);

  let screen = null;
  if (reviewId) {
    screen = <Review attemptId={reviewId} questionId={route.segments[2] ?? null} />;
  } else if (booting) {
    screen = <BootProgress boot={boot} onRetry={handleNewAttempt} />;
  } else if (!session) {
    screen = (
      <LoadingScreen error={pollError} />
    );
  } else {
    switch (session.state) {
      case "idle":
        screen = session.preparing?.ready ? (
          <Ready
            preparing={session.preparing}
            examLabel={examLabel}
            handsOn={!isMcq}
            onSessionChange={applySession}
            onRebuild={() => void rebuild()}
          />
        ) : session.preparing ? (
          <Preparing preparing={session.preparing} detail={seedDetail} />
        ) : onProgress ? (
          <Progress catalogVersion={catalogVersion} hosted={hosted !== undefined} />
        ) : modeBankId ? (
          <Mode
            key={modeBankId}
            bankId={modeBankId}
            catalogVersion={catalogVersion}
            busy={control?.busy ?? false}
            onBanksLoaded={handleBanksLoaded}
            onControlStart={runControlAction}
            onSessionChange={applySession}
            onPreparing={handlePreparing}
          />
        ) : (
          <Exams
            onControlStart={runControlAction}
            catalogVersion={catalogVersion}
            seatKind={hosted?.me.session?.kind}
            seatBank={hosted?.me.session?.bank}
            onBanksLoaded={handleBanksLoaded}
          />
        );
        break;
      case "running":

        if (isMcq) {
          screen = (
            <McqExam session={session} fetchedAt={fetchedAt} onSessionChange={applySession} />
          );
          break;
        }

        screen = gateBlocked ? (
          <DesktopRequired verdict={gateVerdict}>
            <ExamGateControls
              session={session}
              fetchedAt={fetchedAt}
              onSessionChange={applySession}
            />
          </DesktopRequired>
        ) : (
          <Exam session={session} fetchedAt={fetchedAt} onSessionChange={applySession} />
        );
        break;
      case "ended":
        screen = <Score
            onNewAttempt={handleNewAttempt}
            endReason={session.endReason}
            mode={session.mode}
          />;
        break;
    }
  }

  return (
    <>
      <TopProgress />

      {session && !booting && session.state !== "running" && (
        <NavBar
          trail={trail}
          nav={nav}
          // An ended attempt pins this screen to <Score> only when it is not
          // showing a review route: reviewId (above) wins over "ended", so a
          // hosted seat that finishes an attempt and then browses back into
          // #/history/<id> lands on <Review>, where a live wordmark link
          // still goes somewhere. Lock it only when <Score> is actually the
          // screen, the way an attempt in progress already does.
          home={session.state !== "ended" || reviewId !== null}
          menuExtra={
            session.state === "ended" ? (
              <NavMenuSection label={strings.header.menuNextAttempt}>
                <NavMenuItem
                  icon="grid"
                  label={strings.control.newAttempt}
                  onSelect={() => {
                    if (newAttemptLosesReview(session.mode)) setAskNewAttempt(true);
                    else leaveResults();
                  }}
                />
              </NavMenuSection>
            ) : undefined
          }
          session={
            hosted
              ? {
                  login: hosted.me.user?.login ?? "",
                  session: hosted.me.session,
                  onChanged: hosted.refresh,
                }
              : undefined
          }
        >

          {backgroundedJob && (
            <BackgroundJobChip
              job={backgroundedJob}
              bankTitle={bankTitles[backgroundedJob.bank]}
              onReopen={() => setBackgroundedJobId(null)}
            />
          )}
        </NavBar>
      )}
      <main>

        <ScreenTransition
          screenKey={
            booting
              ? "booting"
              : session?.preparing
                ? session.preparing.ready
                  ? "ready"
                  : "preparing"
                : `${session?.state ?? "loading"}${
                    onProgress ? ":progress" : modeBankId ? ":mode" : ""
                  }`
          }
        >
          {screen}
        </ScreenTransition>
      </main>
      <ToastLayer />
      {askNewAttempt && session?.state === "ended" && (
        <NewAttemptDialog
          mode={session.mode}
          onConfirm={leaveResults}
          onClose={() => setAskNewAttempt(false)}
        />
      )}
      {rebuildRefused !== null && (
        <Dialog title={strings.rebuild.refusedTitle} onClose={() => setRebuildRefused(null)}>
          <p>{strings.rebuild.refusedBody}</p>
          <p className="error-text" role="alert">
            {rebuildRefused}
          </p>
          <div className="confirm-actions">
            <button type="button" className="btn" onClick={() => setRebuildRefused(null)}>
              {strings.rebuild.later}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void rebuild()}>
              {strings.rebuild.retry}
            </button>
          </div>
        </Dialog>
      )}
      {session?.state === "running" && pageTitle === null && (
        <ExamTabTitle session={session} fetchedAt={fetchedAt} label={examLabel} />
      )}
      {showOverlay && overlayJob && (
        <ControlProgress
          job={overlayJob}
          bankTitle={bankTitles[overlayJob.bank]}
          onRetry={() => handleRetry(overlayJob.op, overlayJob.bank)}
          onDismiss={() => setDismissedJobId(overlayJob.id)}
          onBackground={() => setBackgroundedJobId(overlayJob.id)}
        />
      )}
    </>
  );
}
