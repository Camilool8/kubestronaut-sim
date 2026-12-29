import { useId, useState } from "react";
import type { PreparingAttempt, SessionSnapshot } from "../api";
import { CancelAttempt } from "../components/CancelAttempt";
import { PendingBar } from "../components/Pending";
import { formatElapsed } from "../lib/format";
import { useTick } from "../lib/useTick";
import { strings } from "../strings";

interface PreparingProps {
  preparing: PreparingAttempt;

  /**
   * The seed job's running-phase detail, e.g. "question 5 of 17". Arrives from
   * the control poll a moment after the screen does, and is absent until then.
   */
  detail?: string;

  onSessionChange: (session: SessionSnapshot) => void;
}

/** "question 5 of 17" from the seed job; anything else is not a position. */
function parsePosition(detail: string | undefined) {
  const match = /question (\d+) of (\d+)/i.exec(detail ?? "");
  if (!match) return null;
  const n = Number(match[1]);
  const total = Number(match[2]);
  return total > 0 && n <= total ? { n, total } : null;
}

// Android Chrome has the API and throws "Illegal constructor" on use. While
// permission is undecided a notification shows nothing, so trying one is safe.
function offerablePermission(): NotificationPermission | null {
  if (typeof Notification === "undefined") return null;
  if (Notification.permission !== "default") return Notification.permission;
  try {
    new Notification("").close();
    return "default";
  } catch {
    return null;
  }
}

function NotifyMe() {
  const [permission, setPermission] = useState(offerablePermission);
  const [asked, setAsked] = useState(false);

  const ask = async () => {
    try {
      setPermission(await Notification.requestPermission());
    } catch {
      setPermission("denied");
    }
    setAsked(true);
  };

  if (permission === "default") {
    return (
      <p className="preparing-notify">
        <button type="button" className="btn" onClick={() => void ask()}>
          {strings.preparing.notify}
        </button>
      </p>
    );
  }
  if (!asked) return null;
  return (
    <p className="preparing-notify" role="status">
      {permission === "granted" ? strings.preparing.notifyGranted : strings.preparing.notifyDenied}
    </p>
  );
}

/**
 * Shown from the moment `POST /api/session/start` answers 202 until the seed
 * job finishes and the Ready screen takes over.
 *
 * It rides `session.preparing`, which App polls every second, rather than the
 * control-status poll that drives ControlProgress: the control poll sits on a
 * 15s idle interval, and waiting for it left the candidate looking at an
 * unchanged mode screen with the buttons re-enabled. The per-task detail still
 * arrives as `detail` once that poll catches up; this screen only has to
 * prove, immediately, that the click did something.
 *
 * This screen owns the whole of the preparing state, so ControlProgress skips
 * seed jobs. A modal over a screen with nothing else on it, offering to run in
 * the background when there is no foreground to return to, was two views of
 * one wait.
 */
export function Preparing({ preparing, detail, onSessionChange }: PreparingProps) {
  const titleId = useId();
  const now = useTick(true);

  const started = Date.parse(preparing.startedAt);
  const elapsed = Number.isNaN(started) ? null : formatElapsed(now - started);

  const position = parsePosition(detail);

  return (
    <div className="boot-screen">
      <div className="boot-panel" role="group" aria-labelledby={titleId}>
        <h1 id={titleId}>{strings.control.seedTitle}</h1>

        <p className="control-status" role="status" aria-live="polite" aria-atomic="true">
          {strings.preparing.body(preparing.questionCount)}
          {position && (
            <span className="preparing-detail">
              {strings.preparing.position(position.n, position.total)}
            </span>
          )}
        </p>

        {position ? (
          <div
            className="pending-bar"
            role="progressbar"
            aria-label={strings.preparing.progressLabel}
            aria-valuemin={0}
            aria-valuemax={position.total}
            aria-valuenow={position.n}
          >
            <div
              className="pending-bar-value"
              style={{ transform: `scaleX(${position.n / position.total})` }}
            />
          </div>
        ) : (
          <PendingBar />
        )}

        <p className="control-hint">
          {strings.control.hintSeed}
          {elapsed && (
            <span className="control-elapsed" aria-hidden="true">
              {strings.preparing.elapsed(elapsed)}
            </span>
          )}
        </p>

        <NotifyMe />

        <div className="ready-actions">
          <CancelAttempt
            body={strings.cancelAttempt.bodyPreparing}
            onSessionChange={onSessionChange}
          />
        </div>
      </div>
    </div>
  );
}
