import { useState } from "react";
import { cancelSession, getSession, type SessionSnapshot } from "../api";
import { navigate } from "../lib/useHashRoute";
import { strings } from "../strings";
import { Dialog } from "./Dialog";
import { ErrorDetails } from "./ErrorDetails";

interface CancelAttemptProps {
  /** What happens to the work already under way, which differs per screen. */
  body: string;
  /** Asks for a new environment, where the cancelled one cannot be reused. */
  onRebuild?: () => void;
  onSessionChange: (session: SessionSnapshot) => void;
}

export function CancelAttempt({ body, onRebuild, onSessionChange }: CancelAttemptProps) {
  const [open, setOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setError(null);
  };

  const cancel = async () => {
    setCancelling(true);
    setError(null);
    try {
      // This screen may be stale: an attempt another tab has started or ended
      // is shown, not deleted.
      const current = await getSession();
      if (current.state !== "idle") {
        close();
        setCancelling(false);
        onSessionChange(current);
        return;
      }
      await cancelSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setCancelling(false);
      return;
    }
    // Straight after, and owned by the caller: this screen may be gone before
    // the answer arrives.
    onRebuild?.();
    try {
      const session = await getSession();
      if (session.bank) navigate(`/exams/${session.bank}/mode`);
      onSessionChange(session);
    } catch {
      // Cancelled all the same; the session poll catches up.
      close();
      setCancelling(false);
    }
  };

  return (
    <>
      <button type="button" className="btn btn-quiet" onClick={() => setOpen(true)}>
        {strings.cancelAttempt.button}
      </button>
      {open && (
        <Dialog title={strings.cancelAttempt.title} onClose={close}>
          <p>{body}</p>
          {error && (
            <>
              <p className="error-text" role="alert">
                {strings.cancelAttempt.failed}
              </p>
              <ErrorDetails detail={error} />
            </>
          )}
          <div className="confirm-actions">
            <button type="button" className="btn" onClick={close} disabled={cancelling}>
              {strings.cancelAttempt.keep}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void cancel()}
              disabled={cancelling}
            >
              {cancelling ? strings.cancelAttempt.cancelling : strings.cancelAttempt.confirm}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
