import { useCallback, useEffect, useId, useRef, useState } from "react";
import { beginSession, getSession, type PreparingAttempt, type SessionSnapshot } from "../api";
import { CancelAttempt } from "../components/CancelAttempt";
import { DesktopRequired, useDesktopGate, useGateOverridden } from "../components/DesktopRequired";
import { ExamIntro, introSeen, markIntroSeen } from "../components/ExamIntro";
import { formatDuration } from "../lib/format";
import { strings } from "../strings";

interface ReadyProps {
  preparing: PreparingAttempt;
  examLabel: string;
  /** A hands-on exam needs a desktop before its clock may start. */
  handsOn?: boolean;
  onSessionChange: (session: SessionSnapshot) => void;
  /** A cancelled hands-on attempt leaves its tasks on the cluster. */
  onRebuild?: () => void;
}

const notified = new Set<string>();

function useReadyNotice(jobId: string, title: string, body: string) {
  useEffect(() => {
    if (!document.hidden || notified.has(jobId)) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    notified.add(jobId);
    try {
      const notice = new Notification(title, { body, tag: `ready-${jobId}` });
      notice.onclick = () => {
        window.focus();
        notice.close();
      };
    } catch {
      notified.delete(jobId);
    }
  }, [jobId, title, body]);
}

export function Ready({ preparing, examLabel, handsOn, onSessionChange, onRebuild }: ReadyProps) {
  const verdict = useDesktopGate();
  const overridden = useGateOverridden();
  const gated = handsOn && (verdict === "blocked" || (verdict === "narrow" && !overridden));
  const titleId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [introOpen, setIntroOpen] = useState(() => !introSeen());
  const focusHeading = useRef(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const untimed = preparing.mode === "training";
  const duration = preparing.durationSeconds ?? 0;
  const modeLabel = preparing.mode ? strings.modes[preparing.mode].label : "";

  useReadyNotice(
    preparing.jobId,
    examLabel ? `${strings.titles.ready} · ${examLabel}` : strings.titles.ready,
    strings.ready.notifyBody(preparing.questionCount),
  );

  useEffect(() => {
    // Behind the desktop gate there is no heading yet; wait for it.
    const heading = headingRef.current;
    if (introOpen || !focusHeading.current || !heading) return;
    focusHeading.current = false;
    heading.focus({ preventScroll: true });
  }, [introOpen, gated]);

  const closeIntro = useCallback(() => {
    markIntroSeen();
    setIntroOpen(false);
  }, []);

  const begin = async () => {
    setStarting(true);
    setError(null);
    try {
      const result = await beginSession();
      if (result.ok) {
        onSessionChange(result.session);
        return;
      }
      setError(strings.ready.beginFailed(result.error));
      onSessionChange(await getSession());
    } catch (err) {
      setError(strings.ready.beginFailed(err instanceof Error ? err.message : String(err)));
    }
    setStarting(false);
  };

  const cancel = (
    <CancelAttempt
      body={handsOn ? strings.cancelAttempt.bodyRebuild : strings.cancelAttempt.bodyReady}
      onRebuild={handsOn ? onRebuild : undefined}
      onSessionChange={onSessionChange}
    />
  );

  if (gated) {
    return (
      <DesktopRequired verdict={verdict} actions={cancel}>
        <p>{strings.ready.gated}</p>
      </DesktopRequired>
    );
  }

  return (
    <div className="boot-screen">
      <div className="boot-panel ready-panel" role="group" aria-labelledby={titleId}>
        <h1 id={titleId} ref={headingRef} tabIndex={-1}>
          {strings.ready.title(preparing.questionCount)}
        </h1>
        <p className="ready-lead">{strings.ready.lead}</p>

        <dl className="ready-facts" aria-label={strings.ready.factsLabel}>
          {examLabel && (
            <div>
              <dt>{strings.ready.factExam}</dt>
              <dd>{examLabel}</dd>
            </div>
          )}
          {modeLabel && (
            <div>
              <dt>{strings.ready.factMode}</dt>
              <dd>{modeLabel}</dd>
            </div>
          )}
          <div>
            <dt>{strings.ready.factClock}</dt>
            <dd>{untimed || duration <= 0 ? strings.mode.untimed : formatDuration(duration)}</dd>
          </div>
          <div>
            <dt>{strings.ready.factTasks}</dt>
            <dd>{preparing.questionCount}</dd>
          </div>
        </dl>

        <p className="control-hint">
          {untimed ? strings.ready.clockNoteUntimed : strings.ready.clockNote}
        </p>

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}

        <div className="ready-actions">
          {cancel}
          <button type="button" className="btn" onClick={() => setIntroOpen(true)}>
            {strings.intro.open}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void begin()}
            disabled={starting}
          >
            {starting
              ? strings.ready.starting
              : untimed
                ? strings.ready.startUntimed
                : strings.ready.start}
          </button>
        </div>
      </div>

      {introOpen && (
        <ExamIntro
          onClose={closeIntro}
          durationSeconds={untimed || duration <= 0 ? undefined : duration}
        />
      )}
    </div>
  );
}
