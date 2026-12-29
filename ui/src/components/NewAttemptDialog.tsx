import { Dialog } from "./Dialog";
import { isHostedDeployment } from "../lib/deployment";
import { strings } from "../strings";
import type { SessionMode } from "../api";

// Locally only a summary row of an attempt is kept, and Training is not kept
// anywhere. A hosted deployment stores every recorded attempt's results.
export function newAttemptLosesReview(mode: SessionMode | undefined): boolean {
  return !isHostedDeployment() || mode === "training";
}

export function NewAttemptDialog({
  mode,
  onConfirm,
  onClose,
}: {
  mode: SessionMode | undefined;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={strings.control.newAttemptTitle} onClose={onClose}>
      <p>
        {mode === "training"
          ? strings.control.newAttemptLosesTraining
          : strings.control.newAttemptLosesReview}
      </p>
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onClose}>
          {strings.lobby.cancel}
        </button>
        <button type="button" className="btn btn-primary" onClick={onConfirm}>
          {strings.control.newAttemptConfirm}
        </button>
      </div>
    </Dialog>
  );
}
