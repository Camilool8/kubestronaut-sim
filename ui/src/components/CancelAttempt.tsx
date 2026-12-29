import { useState } from "react";
import { cancelSession, getSession, type SessionSnapshot } from "../api";
import { navigate } from "../lib/useHashRoute";
import { strings } from "../strings";
import { Dialog } from "./Dialog";
import { ErrorDetails } from "./ErrorDetails";

interface CancelAttemptProps {
  /** What happens to the work already under way, which differs per screen. */
  body: string;
  onSessionChange: (session: SessionSnapshot) => void;
}

export function CancelAttempt({ body, onSessionChange }: CancelAttemptProps) {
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
      await cancelSession();
      const session = await getSession();
      if (session.bank) navigate(`/exams/${session.bank}/mode`);
      onSessionChange(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
